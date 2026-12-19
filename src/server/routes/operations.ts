import { Router } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  appSettings,
  departments,
  documentAccessLogs,
  employees,
  examinationSchedules,
  financialYears,
  hospitalAllocations,
  hospitalEmpanelments,
  hospitals,
  medicalExaminationRequests,
  medicalExaminations,
  medicalReportFiles,
  medicalReports,
} from '../../db/schema.ts';
import { createNotification, logAudit, sanitizeDbError } from '../../lib/audit.ts';
import { canReadConfidentialMedical, denyHospitalStaff, requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';

export const operationsRouter = Router();

async function assertYearEditable(financialYearId: number, roleCode?: string): Promise<string | null> {
  const [fy] = await db.select().from(financialYears).where(eq(financialYears.id, financialYearId)).limit(1);
  if (!fy) return 'Financial year not found.';
  if (fy.status === 'Closed' && roleCode !== 'super_admin') {
    return `Financial year ${fy.label} is closed. Records cannot be modified.`;
  }
  return null;
}

// --- EXAMINATION REQUESTS ---
const requestSchema = z.object({
  financialYearId: z.number().int().positive(),
  employeeDbId: z.number().int().positive(),
  requestDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  preferredHospitalId: z.number().int().positive().nullable().optional(),
  examType: z.string().min(2).max(200),
  purpose: z.string().min(2).max(300),
  priority: z.enum(['Routine', 'Urgent', 'Pre-Employment', 'Executive']).default('Routine'),
  specialInstructions: z.string().max(500).optional().nullable(),
  status: z
    .enum([
      'New Request',
      'Under Verification',
      'Approved',
      'Awaiting Hospital Allocation',
      'Scheduled',
      'Rescheduled',
      'Cancelled',
    ])
    .default('New Request'),
  remarks: z.string().max(500).optional().nullable(),
});

operationsRouter.get('/requests', requireAuth, denyHospitalStaff, async (req: AuthRequest, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(medicalExaminationRequests.financialYearId, fyId));
    if (status) conditions.push(eq(medicalExaminationRequests.status, status));
    if (req.appUser?.roleCode === 'department_user') {
      if (!req.appUser.departmentId) {
        res.json({ requests: [] });
        return;
      }
      conditions.push(eq(employees.departmentId, req.appUser.departmentId));
    }
    if (search) {
      const p = `%${search}%`;
      conditions.push(
        or(
          ilike(medicalExaminationRequests.requestNumber, p),
          ilike(employees.employeeId, p),
          ilike(employees.name, p),
          ilike(departments.name, p),
        ),
      );
    }

    const rows = await db
      .select({
        id: medicalExaminationRequests.id,
        requestNumber: medicalExaminationRequests.requestNumber,
        requestDate: medicalExaminationRequests.requestDate,
        financialYearId: medicalExaminationRequests.financialYearId,
        financialYearLabel: financialYears.label,
        employeeDbId: medicalExaminationRequests.employeeDbId,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        designation: employees.designation,
        departmentName: departments.name,
        requestedDate: medicalExaminationRequests.requestedDate,
        preferredHospitalId: medicalExaminationRequests.preferredHospitalId,
        preferredHospitalName: hospitals.name,
        examType: medicalExaminationRequests.examType,
        purpose: medicalExaminationRequests.purpose,
        priority: medicalExaminationRequests.priority,
        specialInstructions: medicalExaminationRequests.specialInstructions,
        status: medicalExaminationRequests.status,
        remarks: medicalExaminationRequests.remarks,
        createdAt: medicalExaminationRequests.createdAt,
      })
      .from(medicalExaminationRequests)
      .innerJoin(employees, eq(medicalExaminationRequests.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(financialYears, eq(medicalExaminationRequests.financialYearId, financialYears.id))
      .leftJoin(hospitals, eq(medicalExaminationRequests.preferredHospitalId, hospitals.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(medicalExaminationRequests.requestDate), desc(medicalExaminationRequests.id));

    // Flag which requests already have active allocations
    const activeAllocs = await db
      .select({
        requestId: hospitalAllocations.requestId,
        allocationRef: hospitalAllocations.allocationRef,
      })
      .from(hospitalAllocations)
      .where(eq(hospitalAllocations.isActive, true));
    const allocMap = new Map(activeAllocs.map((a) => [a.requestId, a.allocationRef]));

    res.json({
      requests: rows.map((r) => ({
        ...r,
        hasActiveAllocation: allocMap.has(r.id),
        activeAllocationRef: allocMap.get(r.id) ?? null,
      })),
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch medical examination requests.');
    res.status(e.status).json({ error: e.message });
  }
});

operationsRouter.post(
  '/requests',
  requireAuth,
  requireRoles('super_admin', 'hr_admin', 'department_user'),
  async (req: AuthRequest, res) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required request details.', details: parsed.error.flatten() });
      return;
    }
    try {
      const yearErr = await assertYearEditable(parsed.data.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      const [emp] = await db.select().from(employees).where(eq(employees.id, parsed.data.employeeDbId)).limit(1);
      if (!emp) {
        res.status(404).json({ error: 'Selected employee not found.' });
        return;
      }
      if (req.appUser?.roleCode === 'department_user' && req.appUser.departmentId !== emp.departmentId) {
        res.status(403).json({ error: 'Department users can only submit requests for their own department.' });
        return;
      }

      const [fy] = await db.select().from(financialYears).where(eq(financialYears.id, parsed.data.financialYearId)).limit(1);
      const yrPrefix = fy!.label.slice(0, 4);
      const countRow = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(medicalExaminationRequests)
        .where(eq(medicalExaminationRequests.financialYearId, fy!.id));
      const nextNum = `REQ-${yrPrefix}-${String((countRow[0]?.count ?? 0) + 101).padStart(4, '0')}`;

      const [created] = await db
        .insert(medicalExaminationRequests)
        .values({
          requestNumber: nextNum,
          requestDate: parsed.data.requestDate,
          financialYearId: parsed.data.financialYearId,
          employeeDbId: parsed.data.employeeDbId,
          requestedDate: parsed.data.requestedDate,
          preferredHospitalId: parsed.data.preferredHospitalId ?? null,
          examType: parsed.data.examType.trim(),
          purpose: parsed.data.purpose.trim(),
          priority: parsed.data.priority,
          specialInstructions: parsed.data.specialInstructions ?? null,
          status: req.appUser?.roleCode === 'department_user' ? 'New Request' : parsed.data.status,
          remarks: parsed.data.remarks ?? null,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      await createNotification({
        financialYearId: fy!.id,
        type: 'new_request',
        title: `New Request Received — ${created.requestNumber}`,
        message: `${emp.name} (Emp. No.: ${emp.employeeId}) requested ${created.examType} for ${created.requestedDate}.`,
        severity: created.priority === 'Urgent' ? 'warning' : 'info',
        entityType: 'medical_examination_requests',
        entityId: created.id,
      });

      await logAudit({
        user: req.appUser,
        action: 'CREATE',
        entityType: 'medical_examination_requests',
        entityId: created.id,
        summary: `Created request ${created.requestNumber} for ${emp.name} (Emp. No.: ${emp.employeeId}).`,
      });

      res.status(201).json({ request: created });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to create medical examination request.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

operationsRouter.put(
  '/requests/:id',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const parsed = requestSchema.partial().safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid request update payload.' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(medicalExaminationRequests)
        .where(eq(medicalExaminationRequests.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const yearErr = await assertYearEditable(existing.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      const [updated] = await db
        .update(medicalExaminationRequests)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(medicalExaminationRequests.id, id))
        .returning();

      await logAudit({
        user: req.appUser,
        action: 'STATUS_CHANGE',
        entityType: 'medical_examination_requests',
        entityId: id,
        summary: `Updated request ${updated.requestNumber} status to ${updated.status}.`,
      });

      res.json({ request: updated });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to update request.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// --- HOSPITAL ALLOCATIONS & SCHEDULING ---
const allocateSchema = z.object({
  financialYearId: z.number().int().positive(),
  requestId: z.number().int().positive(),
  hospitalId: z.number().int().positive(),
  confirmedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  examTime: z.string().max(30).default('09:00 AM'),
  appointmentRef: z.string().max(80).optional().nullable(),
  confirmationStatus: z.enum(['Pending Confirmation', 'Confirmed']).default('Confirmed'),
  signatoryName: z.string().max(120).optional().nullable(),
  signatoryDesignation: z.string().max(160).optional().nullable(),
  modeOfSubmission: z.string().max(200).optional().nullable(),
  remarks: z.string().max(500).optional().nullable(),
});

operationsRouter.get('/allocations', requireAuth, denyHospitalStaff, async (req: AuthRequest, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const hospitalId = Number(req.query.hospitalId);
    const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    const conditions = [];
    if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(hospitalAllocations.financialYearId, fyId));
    if (Number.isInteger(hospitalId) && hospitalId > 0) conditions.push(eq(hospitalAllocations.hospitalId, hospitalId));
    if (dateFilter) conditions.push(eq(hospitalAllocations.confirmedDate, dateFilter));

    const rows = await db
      .select({
        id: hospitalAllocations.id,
        allocationRef: hospitalAllocations.allocationRef,
        financialYearId: hospitalAllocations.financialYearId,
        financialYearLabel: financialYears.label,
        requestId: hospitalAllocations.requestId,
        requestNumber: medicalExaminationRequests.requestNumber,
        examType: medicalExaminationRequests.examType,
        purpose: medicalExaminationRequests.purpose,
        employeeDbId: hospitalAllocations.employeeDbId,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        designation: employees.designation,
        departmentName: departments.name,
        hospitalId: hospitalAllocations.hospitalId,
        hospitalName: hospitals.name,
        hospitalAddress: hospitals.address,
        hospitalDistrict: hospitals.district,
        hospitalState: hospitals.state,
        requestedDate: hospitalAllocations.requestedDate,
        confirmedDate: hospitalAllocations.confirmedDate,
        examTime: hospitalAllocations.examTime,
        appointmentRef: hospitalAllocations.appointmentRef,
        allocationDate: hospitalAllocations.allocationDate,
        confirmationStatus: hospitalAllocations.confirmationStatus,
        examStatus: hospitalAllocations.examStatus,
        isActive: hospitalAllocations.isActive,
        cancellationReason: hospitalAllocations.cancellationReason,
        referralDate: hospitalAllocations.referralDate,
        signatoryName: hospitalAllocations.signatoryName,
        signatoryDesignation: hospitalAllocations.signatoryDesignation,
        modeOfSubmission: hospitalAllocations.modeOfSubmission,
        remarks: hospitalAllocations.remarks,
        createdAt: hospitalAllocations.createdAt,
      })
      .from(hospitalAllocations)
      .innerJoin(medicalExaminationRequests, eq(hospitalAllocations.requestId, medicalExaminationRequests.id))
      .innerJoin(employees, eq(hospitalAllocations.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(hospitals, eq(hospitalAllocations.hospitalId, hospitals.id))
      .innerJoin(financialYears, eq(hospitalAllocations.financialYearId, financialYears.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(hospitalAllocations.confirmedDate), desc(hospitalAllocations.id));

    res.json({ allocations: rows });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch hospital allocations.');
    res.status(e.status).json({ error: e.message });
  }
});

operationsRouter.get('/allocations/:id/referral', requireAuth, denyHospitalStaff, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid allocation ID.' });
    return;
  }
  try {
    const [row] = await db
      .select({
        id: hospitalAllocations.id,
        allocationRef: hospitalAllocations.allocationRef,
        referralDate: hospitalAllocations.referralDate,
        allocationDate: hospitalAllocations.allocationDate,
        confirmedDate: hospitalAllocations.confirmedDate,
        requestedDate: hospitalAllocations.requestedDate,
        examTime: hospitalAllocations.examTime,
        modeOfSubmission: hospitalAllocations.modeOfSubmission,
        signatoryName: hospitalAllocations.signatoryName,
        signatoryDesignation: hospitalAllocations.signatoryDesignation,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        designation: employees.designation,
        departmentName: departments.name,
        hospitalName: hospitals.name,
        hospitalAddress: hospitals.address,
        hospitalDistrict: hospitals.district,
        hospitalState: hospitals.state,
        examType: medicalExaminationRequests.examType,
        purpose: medicalExaminationRequests.purpose,
        financialYearLabel: financialYears.label,
      })
      .from(hospitalAllocations)
      .innerJoin(employees, eq(hospitalAllocations.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(hospitals, eq(hospitalAllocations.hospitalId, hospitals.id))
      .innerJoin(medicalExaminationRequests, eq(hospitalAllocations.requestId, medicalExaminationRequests.id))
      .innerJoin(financialYears, eq(hospitalAllocations.financialYearId, financialYears.id))
      .where(eq(hospitalAllocations.id, id))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Allocation not found.' });
      return;
    }

    const settingRows = await db.select().from(appSettings);
    const settings: Record<string, string> = {};
    for (const s of settingRows) settings[s.key] = s.value;

    res.json({ referral: row, organization: settings });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load referral letter details.');
    res.status(e.status).json({ error: e.message });
  }
});

// Capacity & conflict check helper
operationsRouter.get('/allocations/check-capacity', requireAuth, denyHospitalStaff, async (req, res) => {
  const fyId = Number(req.query.financialYearId);
  const hospitalId = Number(req.query.hospitalId);
  const date = typeof req.query.date === 'string' ? req.query.date : '';
  if (!Number.isInteger(fyId) || !Number.isInteger(hospitalId) || !date) {
    res.status(400).json({ error: 'financialYearId, hospitalId, and date are required.' });
    return;
  }
  try {
    const [empn] = await db
      .select({ dailyCapacity: hospitalEmpanelments.dailyCapacity, approvalStatus: hospitalEmpanelments.approvalStatus })
      .from(hospitalEmpanelments)
      .where(
        and(
          eq(hospitalEmpanelments.financialYearId, fyId),
          eq(hospitalEmpanelments.hospitalId, hospitalId),
        ),
      )
      .limit(1);

    const bookedRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(hospitalAllocations)
      .where(
        and(
          eq(hospitalAllocations.hospitalId, hospitalId),
          eq(hospitalAllocations.confirmedDate, date),
          eq(hospitalAllocations.isActive, true),
        ),
      );

    const capacity = empn?.dailyCapacity ?? 10;
    const booked = bookedRows[0]?.count ?? 0;
    res.json({
      approved: empn?.approvalStatus === 'Approved',
      capacity,
      booked,
      conflict: booked >= capacity,
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to check hospital capacity.');
    res.status(e.status).json({ error: e.message });
  }
});

operationsRouter.post(
  '/allocations',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const parsed = allocateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required allocation fields.', details: parsed.error.flatten() });
      return;
    }
    try {
      const yearErr = await assertYearEditable(parsed.data.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      // BUSINESS RULE: Only approved hospitals for the selected financial year can be allocated
      const [empn] = await db
        .select()
        .from(hospitalEmpanelments)
        .where(
          and(
            eq(hospitalEmpanelments.financialYearId, parsed.data.financialYearId),
            eq(hospitalEmpanelments.hospitalId, parsed.data.hospitalId),
            eq(hospitalEmpanelments.approvalStatus, 'Approved'),
          ),
        )
        .limit(1);
      if (!empn) {
        res.status(400).json({
          error: 'This hospital is NOT approved/empanelled for the selected financial year. Please approve empanelment first.',
        });
        return;
      }

      const [reqRow] = await db
        .select()
        .from(medicalExaminationRequests)
        .where(eq(medicalExaminationRequests.id, parsed.data.requestId))
        .limit(1);
      if (!reqRow) {
        res.status(404).json({ error: 'Medical examination request not found.' });
        return;
      }

      const [fy] = await db.select().from(financialYears).where(eq(financialYears.id, parsed.data.financialYearId)).limit(1);
      const yrPrefix = fy!.label.slice(0, 4);

      const countRow = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(hospitalAllocations)
        .where(eq(hospitalAllocations.financialYearId, fy!.id));
      const seqNum = (countRow[0]?.count ?? 0) + 101;
      const allocationRef = `CIAL/HR/MED/${yrPrefix}/${seqNum}A`;

      const settingsRows = await db.select().from(appSettings);
      const sigName = parsed.data.signatoryName || settingsRows.find((s) => s.key === 'referral_signatory_name')?.value || 'Lija William';
      const sigDesig =
        parsed.data.signatoryDesignation ||
        settingsRows.find((s) => s.key === 'referral_signatory_designation')?.value ||
        'Superintendent – HR & Admin Department';

      const todayStr = new Date().toISOString().slice(0, 10);

      const [created] = await db
        .insert(hospitalAllocations)
        .values({
          allocationRef,
          financialYearId: parsed.data.financialYearId,
          requestId: reqRow.id,
          employeeDbId: reqRow.employeeDbId,
          hospitalId: parsed.data.hospitalId,
          empanelmentId: empn.id,
          requestedDate: reqRow.requestedDate,
          confirmedDate: parsed.data.confirmedDate,
          examTime: parsed.data.examTime,
          appointmentRef: parsed.data.appointmentRef ?? null,
          allocationDate: todayStr,
          confirmationStatus: parsed.data.confirmationStatus,
          examStatus: parsed.data.confirmationStatus === 'Confirmed' ? 'Hospital Confirmed' : 'Scheduled',
          isActive: true,
          referralDate: todayStr,
          signatoryName: sigName,
          signatoryDesignation: sigDesig,
          modeOfSubmission: parsed.data.modeOfSubmission || 'Hand-delivered by the employee upon reporting',
          remarks: parsed.data.remarks ?? null,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      // Update request status
      await db
        .update(medicalExaminationRequests)
        .set({ status: 'Scheduled', updatedAt: new Date() })
        .where(eq(medicalExaminationRequests.id, reqRow.id));

      // Record schedule history
      await db.insert(examinationSchedules).values({
        allocationId: created.id,
        requestId: reqRow.id,
        financialYearId: fy!.id,
        employeeDbId: reqRow.employeeDbId,
        hospitalId: parsed.data.hospitalId,
        scheduledDate: parsed.data.confirmedDate,
        scheduledTime: parsed.data.examTime,
        previousDate: null,
        actionType: parsed.data.confirmationStatus === 'Confirmed' ? 'Confirmed' : 'Scheduled',
        reason: 'Hospital allocation created',
        changedByUserId: req.appUser?.id ?? null,
      });

      // Upsert or create corresponding Medical Examination Register record
      const [existingExam] = await db
        .select()
        .from(medicalExaminations)
        .where(eq(medicalExaminations.requestId, reqRow.id))
        .limit(1);
      if (existingExam) {
        await db
          .update(medicalExaminations)
          .set({
            allocationId: created.id,
            hospitalId: parsed.data.hospitalId,
            allocatedDate: parsed.data.confirmedDate,
            completionStatus: parsed.data.confirmationStatus === 'Confirmed' ? 'Hospital Confirmed' : 'Scheduled',
            updatedAt: new Date(),
          })
          .where(eq(medicalExaminations.id, existingExam.id));
      } else {
        const examCount = await db
          .select({ maxS: sql<number>`coalesce(max(${medicalExaminations.serialNo}), 0)::int` })
          .from(medicalExaminations)
          .where(eq(medicalExaminations.financialYearId, fy!.id));
        await db.insert(medicalExaminations).values({
          serialNo: (examCount[0]?.maxS ?? 0) + 1,
          financialYearId: fy!.id,
          requestId: reqRow.id,
          allocationId: created.id,
          employeeDbId: reqRow.employeeDbId,
          hospitalId: parsed.data.hospitalId,
          requestDate: reqRow.requestDate,
          requestedDate: reqRow.requestedDate,
          allocatedDate: parsed.data.confirmedDate,
          examType: reqRow.examType,
          completionStatus: parsed.data.confirmationStatus === 'Confirmed' ? 'Hospital Confirmed' : 'Scheduled',
          reportStatus: 'Not Due',
        });
      }

      await createNotification({
        financialYearId: fy!.id,
        type: 'allocation_confirmed',
        title: `Hospital Allocated — ${allocationRef}`,
        message: `Scheduled examination on ${parsed.data.confirmedDate} (${parsed.data.examTime}). Referral letter ready.`,
        severity: 'info',
        entityType: 'hospital_allocations',
        entityId: created.id,
      });

      await logAudit({
        user: req.appUser,
        action: 'ALLOCATE',
        entityType: 'hospital_allocations',
        entityId: allocationRef,
        summary: `Allocated request ${reqRow.requestNumber} under ref ${allocationRef} for ${parsed.data.confirmedDate}.`,
        newValues: created,
      });

      res.status(201).json({ allocation: created });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to allocate hospital.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// Reschedule allocation preserving previous date history!
operationsRouter.post(
  '/allocations/:id/reschedule',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      newDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      newTime: z.string().max(30).default('09:00 AM'),
      reason: z.string().min(3).max(400),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'New date and reason are required to reschedule.' });
      return;
    }
    try {
      const [alloc] = await db.select().from(hospitalAllocations).where(eq(hospitalAllocations.id, id)).limit(1);
      if (!alloc) {
        res.status(404).json({ error: 'Allocation not found.' });
        return;
      }
      const yearErr = await assertYearEditable(alloc.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      const previousDate = alloc.confirmedDate ?? alloc.requestedDate;
      const [updated] = await db
        .update(hospitalAllocations)
        .set({
          confirmedDate: parsed.data.newDate,
          examTime: parsed.data.newTime,
          confirmationStatus: 'Rescheduled',
          examStatus: 'Scheduled',
          updatedAt: new Date(),
        })
        .where(eq(hospitalAllocations.id, id))
        .returning();

      await db.insert(examinationSchedules).values({
        allocationId: id,
        requestId: alloc.requestId,
        financialYearId: alloc.financialYearId,
        employeeDbId: alloc.employeeDbId,
        hospitalId: alloc.hospitalId,
        scheduledDate: parsed.data.newDate,
        scheduledTime: parsed.data.newTime,
        previousDate,
        actionType: 'Rescheduled',
        reason: parsed.data.reason.trim(),
        changedByUserId: req.appUser?.id ?? null,
      });

      await db
        .update(medicalExaminationRequests)
        .set({ status: 'Rescheduled', updatedAt: new Date() })
        .where(eq(medicalExaminationRequests.id, alloc.requestId));

      await db
        .update(medicalExaminations)
        .set({ allocatedDate: parsed.data.newDate, completionStatus: 'Scheduled', updatedAt: new Date() })
        .where(eq(medicalExaminations.allocationId, id));

      await createNotification({
        financialYearId: alloc.financialYearId,
        type: 'rescheduled',
        title: `Appointment Rescheduled — ${alloc.allocationRef}`,
        message: `Moved from ${previousDate} to ${parsed.data.newDate}. Reason: ${parsed.data.reason}`,
        severity: 'warning',
        entityType: 'hospital_allocations',
        entityId: id,
      });

      await logAudit({
        user: req.appUser,
        action: 'RESCHEDULE',
        entityType: 'hospital_allocations',
        entityId: alloc.allocationRef,
        summary: `Rescheduled ${alloc.allocationRef} from ${previousDate} to ${parsed.data.newDate}. Reason: ${parsed.data.reason}`,
      });

      res.json({ allocation: updated });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to reschedule allocation.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// Cancel allocation preserving historical record
operationsRouter.post(
  '/allocations/:id/cancel',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const schema = z.object({ reason: z.string().min(3).max(400) });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'A cancellation reason is required.' });
      return;
    }
    try {
      const [alloc] = await db.select().from(hospitalAllocations).where(eq(hospitalAllocations.id, id)).limit(1);
      if (!alloc) {
        res.status(404).json({ error: 'Allocation not found.' });
        return;
      }
      const yearErr = await assertYearEditable(alloc.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      const [updated] = await db
        .update(hospitalAllocations)
        .set({
          confirmationStatus: 'Cancelled',
          examStatus: 'Cancelled',
          isActive: false,
          cancellationReason: parsed.data.reason.trim(),
          updatedAt: new Date(),
        })
        .where(eq(hospitalAllocations.id, id))
        .returning();

      await db.insert(examinationSchedules).values({
        allocationId: id,
        requestId: alloc.requestId,
        financialYearId: alloc.financialYearId,
        employeeDbId: alloc.employeeDbId,
        hospitalId: alloc.hospitalId,
        scheduledDate: alloc.confirmedDate ?? alloc.requestedDate,
        scheduledTime: alloc.examTime,
        previousDate: alloc.confirmedDate,
        actionType: 'Cancelled',
        reason: parsed.data.reason.trim(),
        changedByUserId: req.appUser?.id ?? null,
      });

      await db
        .update(medicalExaminationRequests)
        .set({ status: 'Cancelled', updatedAt: new Date() })
        .where(eq(medicalExaminationRequests.id, alloc.requestId));

      await db
        .update(medicalExaminations)
        .set({ completionStatus: 'Cancelled', adminRemarks: parsed.data.reason.trim(), updatedAt: new Date() })
        .where(eq(medicalExaminations.allocationId, id));

      await createNotification({
        financialYearId: alloc.financialYearId,
        type: 'cancelled',
        title: `Appointment Cancelled — ${alloc.allocationRef}`,
        message: `Reason: ${parsed.data.reason}`,
        severity: 'warning',
        entityType: 'hospital_allocations',
        entityId: id,
      });

      await logAudit({
        user: req.appUser,
        action: 'CANCEL',
        entityType: 'hospital_allocations',
        entityId: alloc.allocationRef,
        summary: `Cancelled ${alloc.allocationRef}. Reason: ${parsed.data.reason}`,
      });

      res.json({ allocation: updated });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to cancel allocation.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// Schedule history endpoint
operationsRouter.get('/schedules', requireAuth, denyHospitalStaff, async (req, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const allocationId = Number(req.query.allocationId);
    const conditions = [];
    if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(examinationSchedules.financialYearId, fyId));
    if (Number.isInteger(allocationId) && allocationId > 0) conditions.push(eq(examinationSchedules.allocationId, allocationId));

    const rows = await db
      .select({
        id: examinationSchedules.id,
        allocationId: examinationSchedules.allocationId,
        allocationRef: hospitalAllocations.allocationRef,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        hospitalName: hospitals.name,
        scheduledDate: examinationSchedules.scheduledDate,
        scheduledTime: examinationSchedules.scheduledTime,
        previousDate: examinationSchedules.previousDate,
        actionType: examinationSchedules.actionType,
        reason: examinationSchedules.reason,
        createdAt: examinationSchedules.createdAt,
      })
      .from(examinationSchedules)
      .innerJoin(hospitalAllocations, eq(examinationSchedules.allocationId, hospitalAllocations.id))
      .innerJoin(employees, eq(examinationSchedules.employeeDbId, employees.id))
      .innerJoin(hospitals, eq(examinationSchedules.hospitalId, hospitals.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(examinationSchedules.createdAt));

    res.json({ schedules: rows });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch schedule history.');
    res.status(e.status).json({ error: e.message });
  }
});

// --- MEDICAL EXAMINATION REGISTER ---
operationsRouter.get('/examinations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const hospitalId = Number(req.query.hospitalId);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(medicalExaminations.financialYearId, fyId));
    if (status) conditions.push(eq(medicalExaminations.completionStatus, status));
    if (Number.isInteger(hospitalId) && hospitalId > 0) conditions.push(eq(medicalExaminations.hospitalId, hospitalId));
    if (req.appUser?.roleCode === 'hospital_staff') {
      if (!req.appUser.hospitalId) {
        res.json({ examinations: [], canViewConfidential: false });
        return;
      }
      conditions.push(eq(medicalExaminations.hospitalId, req.appUser.hospitalId));
    }
    if (req.appUser?.roleCode === 'department_user') {
      if (!req.appUser.departmentId) {
        res.json({ examinations: [] });
        return;
      }
      conditions.push(eq(employees.departmentId, req.appUser.departmentId));
    }
    if (search) {
      const p = `%${search}%`;
      conditions.push(
        or(ilike(employees.employeeId, p), ilike(employees.name, p), ilike(hospitals.name, p), ilike(departments.name, p)),
      );
    }

    const canSeeMedical = canReadConfidentialMedical(req.appUser);
    const rows = await db
      .select({
        id: medicalExaminations.id,
        serialNo: medicalExaminations.serialNo,
        financialYearId: medicalExaminations.financialYearId,
        financialYearLabel: financialYears.label,
        requestId: medicalExaminations.requestId,
        requestNumber: medicalExaminationRequests.requestNumber,
        allocationId: medicalExaminations.allocationId,
        allocationRef: hospitalAllocations.allocationRef,
        employeeDbId: medicalExaminations.employeeDbId,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        designation: employees.designation,
        departmentName: departments.name,
        hospitalId: medicalExaminations.hospitalId,
        hospitalName: hospitals.name,
        requestDate: medicalExaminations.requestDate,
        requestedDate: medicalExaminations.requestedDate,
        allocatedDate: medicalExaminations.allocatedDate,
        actualExamDate: medicalExaminations.actualExamDate,
        examType: medicalExaminations.examType,
        completionStatus: medicalExaminations.completionStatus,
        reportSubmissionDate: medicalExaminations.reportSubmissionDate,
        reportRefNumber: medicalExaminations.reportRefNumber,
        reportStatus: medicalExaminations.reportStatus,
        followUpRequired: medicalExaminations.followUpRequired,
        clinicalRemarks: medicalExaminations.clinicalRemarks,
        adminRemarks: medicalExaminations.adminRemarks,
      })
      .from(medicalExaminations)
      .innerJoin(financialYears, eq(medicalExaminations.financialYearId, financialYears.id))
      .innerJoin(medicalExaminationRequests, eq(medicalExaminations.requestId, medicalExaminationRequests.id))
      .leftJoin(hospitalAllocations, eq(medicalExaminations.allocationId, hospitalAllocations.id))
      .innerJoin(employees, eq(medicalExaminations.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(hospitals, eq(medicalExaminations.hospitalId, hospitals.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(medicalExaminations.serialNo));

    res.json({
      canViewConfidential: canSeeMedical,
      examinations: rows.map((r) => ({
        ...r,
        clinicalRemarks: canSeeMedical ? r.clinicalRemarks : null,
      })),
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch medical examinations.');
    res.status(e.status).json({ error: e.message });
  }
});

operationsRouter.put(
  '/examinations/:id',
  requireAuth,
  requireRoles('super_admin', 'hr_admin', 'medical_officer'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      actualExamDate: z.string().nullable().optional(),
      completionStatus: z
        .enum([
          'Not Scheduled',
          'Scheduled',
          'Hospital Confirmed',
          'Examination Completed',
          'Report Awaited',
          'Report Received',
          'Follow-up Required',
          'Cancelled',
          'Overdue',
        ])
        .optional(),
      reportSubmissionDate: z.string().nullable().optional(),
      reportRefNumber: z.string().max(100).nullable().optional(),
      reportStatus: z.enum(['Not Due', 'Awaited', 'Received', 'Follow-up Required']).optional(),
      followUpRequired: z.boolean().optional(),
      clinicalRemarks: z.string().max(1000).nullable().optional(),
      adminRemarks: z.string().max(500).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid examination update payload.' });
      return;
    }
    try {
      const [existing] = await db.select().from(medicalExaminations).where(eq(medicalExaminations.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Examination record not found.' });
        return;
      }
      const yearErr = await assertYearEditable(existing.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      const updateFields: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
      // Confidentiality: HR Admin cannot overwrite clinical remarks
      if (!canReadConfidentialMedical(req.appUser)) {
        delete updateFields.clinicalRemarks;
      }

      const [updated] = await db
        .update(medicalExaminations)
        .set(updateFields)
        .where(eq(medicalExaminations.id, id))
        .returning();

      if (updated.allocationId && parsed.data.completionStatus) {
        await db
          .update(hospitalAllocations)
          .set({ examStatus: parsed.data.completionStatus, updatedAt: new Date() })
          .where(eq(hospitalAllocations.id, updated.allocationId));
      }

      await logAudit({
        user: req.appUser,
        action: 'UPDATE',
        entityType: 'medical_examinations',
        entityId: id,
        summary: `Updated examination S.No. ${updated.serialNo} status to ${updated.completionStatus} / Report: ${updated.reportStatus}.`,
      });

      res.json({ examination: updated });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to update examination record.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// --- HOSPITAL STAFF PORTAL (Strictly scoped to assigned hospitalId) ---
operationsRouter.get(
  '/hospital-portal/examinations',
  requireAuth,
  requireRoles('super_admin', 'hr_admin', 'medical_officer', 'hospital_staff'),
  async (req: AuthRequest, res) => {
    try {
      const fyId = Number(req.query.financialYearId);
      const isHospitalStaff = req.appUser?.roleCode === 'hospital_staff';
      const queryHospitalId = Number(req.query.hospitalId);

      let scopedHospitalId: number | null = null;
      if (isHospitalStaff) {
        if (!req.appUser?.hospitalId) {
          res.json({
            examinations: [],
            hospitalName: null,
            warning: 'Your Hospital Staff account is not yet linked to an empaneled hospital. Please contact the CIAL Super Administrator.',
          });
          return;
        }
        scopedHospitalId = req.appUser.hospitalId;
      } else if (Number.isInteger(queryHospitalId) && queryHospitalId > 0) {
        scopedHospitalId = queryHospitalId;
      }

      const conditions = [];
      if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(medicalExaminations.financialYearId, fyId));
      if (scopedHospitalId) conditions.push(eq(medicalExaminations.hospitalId, scopedHospitalId));

      const rows = await db
        .select({
          id: medicalExaminations.id,
          serialNo: medicalExaminations.serialNo,
          financialYearId: medicalExaminations.financialYearId,
          financialYearLabel: financialYears.label,
          requestNumber: medicalExaminationRequests.requestNumber,
          allocationRef: hospitalAllocations.allocationRef,
          examTime: hospitalAllocations.examTime,
          employeeId: employees.employeeId,
          employeeName: employees.name,
          designation: employees.designation,
          departmentName: departments.name,
          hospitalId: medicalExaminations.hospitalId,
          hospitalName: hospitals.name,
          requestedDate: medicalExaminations.requestedDate,
          allocatedDate: medicalExaminations.allocatedDate,
          actualExamDate: medicalExaminations.actualExamDate,
          examType: medicalExaminations.examType,
          completionStatus: medicalExaminations.completionStatus,
          reportStatus: medicalExaminations.reportStatus,
          reportSubmissionDate: medicalExaminations.reportSubmissionDate,
          reportRefNumber: medicalExaminations.reportRefNumber,
          followUpRequired: medicalExaminations.followUpRequired,
          hospitalAcknowledgedAt: medicalExaminations.hospitalAcknowledgedAt,
          hospitalAcknowledgedBy: medicalExaminations.hospitalAcknowledgedBy,
          hospitalAcknowledgementNote: medicalExaminations.hospitalAcknowledgementNote,
        })
        .from(medicalExaminations)
        .innerJoin(financialYears, eq(medicalExaminations.financialYearId, financialYears.id))
        .innerJoin(medicalExaminationRequests, eq(medicalExaminations.requestId, medicalExaminationRequests.id))
        .leftJoin(hospitalAllocations, eq(medicalExaminations.allocationId, hospitalAllocations.id))
        .innerJoin(employees, eq(medicalExaminations.employeeDbId, employees.id))
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .innerJoin(hospitals, eq(medicalExaminations.hospitalId, hospitals.id))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(medicalExaminations.allocatedDate), desc(medicalExaminations.serialNo));

      const reportRows = await db
        .select({
          id: medicalReports.id,
          examinationId: medicalReports.examinationId,
          fileName: medicalReports.fileName,
          reportRefNumber: medicalReports.reportRefNumber,
          receiptDate: medicalReports.receiptDate,
          fitnessStatus: medicalReports.fitnessStatus,
        })
        .from(medicalReports)
        .where(scopedHospitalId ? eq(medicalReports.hospitalId, scopedHospitalId) : undefined)
        .orderBy(desc(medicalReports.id));

      const latestReportByExam = new Map<number, (typeof reportRows)[number]>();
      for (const rep of reportRows) {
        if (!latestReportByExam.has(rep.examinationId)) {
          latestReportByExam.set(rep.examinationId, rep);
        }
      }

      res.json({
        hospitalId: scopedHospitalId,
        hospitalName: isHospitalStaff ? req.appUser?.hospitalName ?? null : null,
        examinations: rows.map((r) => {
          const rep = latestReportByExam.get(r.id);
          return {
            ...r,
            latestReportId: rep?.id ?? null,
            latestReportFileName: rep?.fileName ?? null,
            latestReportRef: rep?.reportRefNumber ?? null,
            latestReportDate: rep?.receiptDate ?? null,
            latestFitnessStatus: rep?.fitnessStatus ?? null,
          };
        }),
      });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to load hospital portal examinations.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

operationsRouter.post(
  '/hospital-portal/examinations/:id/acknowledge',
  requireAuth,
  requireRoles('super_admin', 'hr_admin', 'medical_officer', 'hospital_staff'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      actualExamDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      followUpRequired: z.boolean().optional().default(false),
      note: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      res.status(400).json({ error: 'Please provide a valid visit/examination date.' });
      return;
    }

    try {
      const [exam] = await db
        .select({
          id: medicalExaminations.id,
          serialNo: medicalExaminations.serialNo,
          financialYearId: medicalExaminations.financialYearId,
          allocationId: medicalExaminations.allocationId,
          hospitalId: medicalExaminations.hospitalId,
          employeeDbId: medicalExaminations.employeeDbId,
          completionStatus: medicalExaminations.completionStatus,
          reportStatus: medicalExaminations.reportStatus,
        })
        .from(medicalExaminations)
        .where(eq(medicalExaminations.id, id))
        .limit(1);

      if (!exam) {
        res.status(404).json({ error: 'Examination record not found.' });
        return;
      }

      if (req.appUser?.roleCode === 'hospital_staff') {
        if (!req.appUser.hospitalId || exam.hospitalId !== req.appUser.hospitalId) {
          res.status(403).json({ error: 'Access denied: You can only acknowledge visits for your assigned hospital.' });
          return;
        }
      }

      const yearErr = await assertYearEditable(exam.financialYearId, req.appUser?.roleCode);
      if (yearErr) {
        res.status(403).json({ error: yearErr });
        return;
      }

      const [emp] = await db.select({ name: employees.name, employeeId: employees.employeeId }).from(employees).where(eq(employees.id, exam.employeeDbId)).limit(1);
      const [hosp] = await db.select({ name: hospitals.name }).from(hospitals).where(eq(hospitals.id, exam.hospitalId)).limit(1);

      const ackBy = `${req.appUser?.fullName || 'Hospital Coordinator'} (${req.appUser?.email || 'unknown'})`;
      const keepReportDone = exam.reportStatus === 'Received' || exam.completionStatus === 'Report Received';
      const nextCompletionStatus = parsed.data.followUpRequired
        ? 'Follow-up Required'
        : keepReportDone
          ? 'Report Received'
          : 'Examination Completed';
      const nextReportStatus = parsed.data.followUpRequired
        ? 'Follow-up Required'
        : keepReportDone
          ? 'Received'
          : 'Awaited';

      const [updated] = await db
        .update(medicalExaminations)
        .set({
          actualExamDate: parsed.data.actualExamDate,
          completionStatus: nextCompletionStatus,
          reportStatus: nextReportStatus,
          followUpRequired: parsed.data.followUpRequired || false,
          hospitalAcknowledgedAt: new Date(),
          hospitalAcknowledgedBy: ackBy,
          hospitalAcknowledgementNote: parsed.data.note || null,
          updatedAt: new Date(),
        })
        .where(eq(medicalExaminations.id, id))
        .returning();

      if (exam.allocationId) {
        await db
          .update(hospitalAllocations)
          .set({ examStatus: nextCompletionStatus, updatedAt: new Date() })
          .where(eq(hospitalAllocations.id, exam.allocationId));
      }

      await createNotification({
        financialYearId: exam.financialYearId,
        type: 'visit_acknowledged',
        title: `Hospital Visit Acknowledged — ${emp?.name ?? 'Employee'}`,
        message: `${hosp?.name ?? 'Hospital'} marked ${emp?.name ?? 'employee'} (Emp. No.: ${emp?.employeeId ?? '-'}) as visited/examined on ${parsed.data.actualExamDate}.${parsed.data.note ? ` Note: ${parsed.data.note}` : ''}`,
        severity: parsed.data.followUpRequired ? 'warning' : 'info',
        entityType: 'medical_examinations',
        entityId: exam.id,
      });

      await logAudit({
        user: req.appUser,
        action: 'STATUS_CHANGE',
        entityType: 'medical_examinations',
        entityId: exam.id,
        summary: `Hospital acknowledged visit/exam for ${emp?.name ?? 'Employee'} at ${hosp?.name ?? 'Hospital'} on ${parsed.data.actualExamDate}.`,
      });

      res.json({ examination: updated });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to acknowledge employee visit.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// --- CONFIDENTIAL MEDICAL REPORT MANAGEMENT ---
operationsRouter.get('/medical-reports', requireAuth, requireRoles('super_admin', 'medical_officer', 'hr_admin'), async (req: AuthRequest, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const canSeeMedical = canReadConfidentialMedical(req.appUser);

    const rows = await db
      .select({
        id: medicalReports.id,
        financialYearId: medicalReports.financialYearId,
        financialYearLabel: financialYears.label,
        examinationId: medicalReports.examinationId,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        departmentName: departments.name,
        hospitalName: hospitals.name,
        reportRefNumber: medicalReports.reportRefNumber,
        receiptDate: medicalReports.receiptDate,
        fileName: medicalReports.fileName,
        mimeType: medicalReports.mimeType,
        fileSize: medicalReports.fileSize,
        fitnessStatus: medicalReports.fitnessStatus,
        summaryNote: medicalReports.summaryNote,
        createdAt: medicalReports.createdAt,
      })
      .from(medicalReports)
      .innerJoin(financialYears, eq(medicalReports.financialYearId, financialYears.id))
      .innerJoin(employees, eq(medicalReports.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(hospitals, eq(medicalReports.hospitalId, hospitals.id))
      .where(Number.isInteger(fyId) && fyId > 0 ? eq(medicalReports.financialYearId, fyId) : undefined)
      .orderBy(desc(medicalReports.receiptDate), desc(medicalReports.id));

    res.json({
      canAccessFiles: canSeeMedical,
      reports: rows.map((r) => ({
        ...r,
        fitnessStatus: canSeeMedical ? r.fitnessStatus : 'Confidential',
        summaryNote: canSeeMedical ? r.summaryNote : null,
      })),
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch medical reports.');
    res.status(e.status).json({ error: e.message });
  }
});

operationsRouter.post('/medical-reports', requireAuth, requireRoles('super_admin', 'medical_officer', 'hospital_staff'), async (req: AuthRequest, res) => {
  const schema = z.object({
    examinationId: z.number().int().positive(),
    reportRefNumber: z.string().min(2).max(100),
    receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    fileName: z.string().min(1).max(200),
    mimeType: z.string().default('application/pdf'),
    fileData: z.string().min(10).max(14_000_000),
    fitnessStatus: z
      .enum(['Fit', 'Fit with Remarks', 'Temporarily Unfit', 'Review Required', 'Pending Review'])
      .default('Pending Review'),
    summaryNote: z.string().max(1000).optional().nullable(),
    followUpRequired: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all report metadata and attach a valid PDF file.' });
    return;
  }
  try {
    const [exam] = await db
      .select()
      .from(medicalExaminations)
      .where(eq(medicalExaminations.id, parsed.data.examinationId))
      .limit(1);
    if (!exam) {
      res.status(404).json({ error: 'Examination record not found.' });
      return;
    }
    if (req.appUser?.roleCode === 'hospital_staff') {
      if (!req.appUser.hospitalId || exam.hospitalId !== req.appUser.hospitalId) {
        res.status(403).json({ error: 'Access denied: You can only attach reports for employees referred to your assigned hospital.' });
        return;
      }
    }
    const yearErr = await assertYearEditable(exam.financialYearId, req.appUser?.roleCode);
    if (yearErr) {
      res.status(403).json({ error: yearErr });
      return;
    }

    // Validate PDF magic bytes
    const rawBuf = Buffer.from(parsed.data.fileData, 'base64');
    if (rawBuf.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'File size exceeds 10 MB limit.' });
      return;
    }
    const magic = rawBuf.subarray(0, 5).toString('ascii');
    if (magic !== '%PDF-') {
      res.status(400).json({ error: 'Only authentic PDF documents (%PDF-) are accepted for confidential medical reports.' });
      return;
    }

    const safeName = parsed.data.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');

    const [created] = await db
      .insert(medicalReports)
      .values({
        financialYearId: exam.financialYearId,
        examinationId: exam.id,
        requestId: exam.requestId,
        employeeDbId: exam.employeeDbId,
        hospitalId: exam.hospitalId,
        reportRefNumber: parsed.data.reportRefNumber.trim(),
        receiptDate: parsed.data.receiptDate,
        fileName: safeName,
        mimeType: 'application/pdf',
        fileSize: rawBuf.length,
        fitnessStatus: parsed.data.fitnessStatus,
        summaryNote: parsed.data.summaryNote ?? null,
        uploadedByUserId: req.appUser?.id ?? null,
      })
      .returning();

    await db.insert(medicalReportFiles).values({
      reportId: created.id,
      fileData: parsed.data.fileData,
    });

    await db.insert(documentAccessLogs).values({
      reportId: created.id,
      userId: req.appUser?.id ?? null,
      userEmail: req.appUser?.email ?? 'unknown',
      action: 'UPLOAD',
      ipAddress: req.ip ?? null,
    });

    const newStatus = parsed.data.followUpRequired ? 'Follow-up Required' : 'Report Received';
    await db
      .update(medicalExaminations)
      .set({
        reportSubmissionDate: parsed.data.receiptDate,
        reportRefNumber: parsed.data.reportRefNumber.trim(),
        reportStatus: parsed.data.followUpRequired ? 'Follow-up Required' : 'Received',
        completionStatus: newStatus,
        followUpRequired: Boolean(parsed.data.followUpRequired),
        clinicalRemarks: parsed.data.summaryNote ?? exam.clinicalRemarks,
        updatedAt: new Date(),
      })
      .where(eq(medicalExaminations.id, exam.id));

    const [empInfo] = await db.select({ name: employees.name, employeeId: employees.employeeId }).from(employees).where(eq(employees.id, exam.employeeDbId)).limit(1);
    const [hospInfo] = await db.select({ name: hospitals.name }).from(hospitals).where(eq(hospitals.id, exam.hospitalId)).limit(1);

    await createNotification({
      financialYearId: exam.financialYearId,
      type: 'report_uploaded',
      title: `Medical Report Attached — ${empInfo?.name ?? 'Employee'}`,
      message: `${req.appUser?.roleCode === 'hospital_staff' ? `${hospInfo?.name ?? 'Hospital'} uploaded` : 'Uploaded'} report ${created.reportRefNumber} (${safeName}) for ${empInfo?.name ?? 'employee'} (Emp. No.: ${empInfo?.employeeId ?? '-'}).`,
      severity: parsed.data.followUpRequired ? 'warning' : 'info',
      entityType: 'medical_reports',
      entityId: created.id,
    });

    await logAudit({
      user: req.appUser,
      action: 'UPLOAD',
      entityType: 'medical_reports',
      entityId: created.id,
      summary: `Uploaded confidential medical report ${created.reportRefNumber} (${safeName}).`,
    });

    res.status(201).json({ report: created });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to upload medical report.');
    res.status(e.status).json({ error: e.message });
  }
});

operationsRouter.get(
  '/medical-reports/:id/download',
  requireAuth,
  requireRoles('super_admin', 'medical_officer', 'hospital_staff'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }
    try {
      const [rep] = await db.select().from(medicalReports).where(eq(medicalReports.id, id)).limit(1);
      if (!rep) {
        res.status(404).json({ error: 'Medical report not found.' });
        return;
      }
      if (req.appUser?.roleCode === 'hospital_staff') {
        if (!req.appUser.hospitalId || rep.hospitalId !== req.appUser.hospitalId) {
          res.status(403).json({ error: 'Access denied: You can only view reports belonging to your assigned hospital.' });
          return;
        }
      }
      const [fileRow] = await db
        .select()
        .from(medicalReportFiles)
        .where(eq(medicalReportFiles.reportId, id))
        .limit(1);
      if (!fileRow) {
        res.status(404).json({ error: 'Report file payload not found.' });
        return;
      }

      const actionType = req.query.mode === 'inline' ? 'VIEW' : 'DOWNLOAD';
      await db.insert(documentAccessLogs).values({
        reportId: rep.id,
        userId: req.appUser?.id ?? null,
        userEmail: req.appUser?.email ?? 'unknown',
        action: actionType,
        ipAddress: req.ip ?? null,
      });

      const buf = Buffer.from(fileRow.fileData, 'base64');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Disposition',
        `${actionType === 'VIEW' ? 'inline' : 'attachment'}; filename="${rep.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
      );
      res.send(buf);
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to download medical report.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

operationsRouter.get(
  '/medical-reports/:id/access-logs',
  requireAuth,
  requireRoles('super_admin', 'medical_officer'),
  async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid report ID.' });
      return;
    }
    try {
      const rows = await db
        .select()
        .from(documentAccessLogs)
        .where(eq(documentAccessLogs.reportId, id))
        .orderBy(desc(documentAccessLogs.createdAt));
      res.json({ logs: rows });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to fetch access logs.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// --- ANALYTICS ---
operationsRouter.get('/analytics', requireAuth, denyHospitalStaff, async (req: AuthRequest, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const deptId = Number(req.query.departmentId);
    const hospId = Number(req.query.hospitalId);
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';

    const conditions = [];
    if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(medicalExaminations.financialYearId, fyId));
    if (Number.isInteger(deptId) && deptId > 0) conditions.push(eq(employees.departmentId, deptId));
    if (Number.isInteger(hospId) && hospId > 0) conditions.push(eq(medicalExaminations.hospitalId, hospId));
    if (status) conditions.push(eq(medicalExaminations.completionStatus, status));

    const rowsRaw = await db
      .select({
        id: medicalExaminations.id,
        serialNo: medicalExaminations.serialNo,
        financialYearLabel: financialYears.label,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        designation: employees.designation,
        departmentName: departments.name,
        hospitalName: hospitals.name,
        requestDate: medicalExaminations.requestDate,
        requestedDate: medicalExaminations.requestedDate,
        allocatedDate: medicalExaminations.allocatedDate,
        actualExamDate: medicalExaminations.actualExamDate,
        examType: medicalExaminations.examType,
        completionStatus: medicalExaminations.completionStatus,
        reportStatus: medicalExaminations.reportStatus,
        reportSubmissionDate: medicalExaminations.reportSubmissionDate,
        reportRefNumber: medicalExaminations.reportRefNumber,
        followUpRequired: medicalExaminations.followUpRequired,
      })
      .from(medicalExaminations)
      .innerJoin(financialYears, eq(medicalExaminations.financialYearId, financialYears.id))
      .innerJoin(employees, eq(medicalExaminations.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(hospitals, eq(medicalExaminations.hospitalId, hospitals.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(medicalExaminations.requestedDate));

    const filtered = rowsRaw.filter((r) => {
      const refDate = r.allocatedDate ?? r.requestedDate;
      if (dateFrom && refDate < dateFrom) return false;
      if (dateTo && refDate > dateTo) return false;
      return true;
    });

    res.json({ rows: filtered });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load analytics.');
    res.status(e.status).json({ error: e.message });
  }
});
