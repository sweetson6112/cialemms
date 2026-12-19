import { Router } from 'express';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  departments,
  employees,
  financialYears,
  hospitalEmpanelments,
  hospitals,
  medicalExaminations,
} from '../../db/schema.ts';
import { createNotification, logAudit, sanitizeDbError } from '../../lib/audit.ts';
import { canReadConfidentialMedical, denyHospitalStaff, requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';

export const mastersRouter = Router();

// --- EMPLOYEES ---
const employeeSchema = z.object({
  employeeId: z.string().min(1).max(40),
  name: z.string().min(2).max(160),
  designation: z.string().min(1).max(120),
  departmentId: z.number().int().positive(),
  sectionUnit: z.string().max(120).optional().nullable(),
  dateOfBirth: z.string().max(20).optional().nullable(),
  dateOfJoining: z.string().max(20).optional().nullable(),
  gender: z.enum(['Male', 'Female', 'Other']).default('Male'),
  mobile: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  address: z.string().max(400).optional().nullable(),
  category: z.string().max(60).default('Regular'),
  status: z.enum(['Active', 'Retired', 'Transferred', 'Resigned']).default('Active'),
  idNumber: z.string().max(60).optional().nullable(),
  remarks: z.string().max(500).optional().nullable(),
});

mastersRouter.get('/employees', requireAuth, denyHospitalStaff, async (req: AuthRequest, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const departmentId = Number(req.query.departmentId);

    const conditions = [];
    if (req.appUser?.roleCode === 'department_user') {
      if (!req.appUser.departmentId) {
        res.json({ employees: [] });
        return;
      }
      conditions.push(eq(employees.departmentId, req.appUser.departmentId));
    } else if (Number.isInteger(departmentId) && departmentId > 0) {
      conditions.push(eq(employees.departmentId, departmentId));
    }

    if (status) {
      conditions.push(eq(employees.status, status));
    }
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(employees.employeeId, pattern),
          ilike(employees.name, pattern),
          ilike(employees.designation, pattern),
          ilike(departments.name, pattern),
        ),
      );
    }

    const rows = await db
      .select({
        id: employees.id,
        employeeId: employees.employeeId,
        name: employees.name,
        designation: employees.designation,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        departmentCode: departments.code,
        sectionUnit: employees.sectionUnit,
        dateOfBirth: employees.dateOfBirth,
        dateOfJoining: employees.dateOfJoining,
        gender: employees.gender,
        mobile: employees.mobile,
        email: employees.email,
        address: employees.address,
        category: employees.category,
        status: employees.status,
        idNumber: employees.idNumber,
        remarks: employees.remarks,
        createdAt: employees.createdAt,
        updatedAt: employees.updatedAt,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(employees.name);

    res.json({ employees: rows });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch employees.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.get('/employees/:id/history', requireAuth, denyHospitalStaff, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid employee ID.' });
    return;
  }
  try {
    const [emp] = await db
      .select({
        id: employees.id,
        employeeId: employees.employeeId,
        name: employees.name,
        designation: employees.designation,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        status: employees.status,
        category: employees.category,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.id, id))
      .limit(1);

    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    if (req.appUser?.roleCode === 'department_user' && req.appUser.departmentId !== emp.departmentId) {
      res.status(403).json({ error: 'Access denied: Employee belongs to another department.' });
      return;
    }

    const canSeeMedical = canReadConfidentialMedical(req.appUser);
    const history = await db
      .select({
        id: medicalExaminations.id,
        serialNo: medicalExaminations.serialNo,
        financialYearLabel: financialYears.label,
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
        clinicalRemarks: medicalExaminations.clinicalRemarks,
        adminRemarks: medicalExaminations.adminRemarks,
      })
      .from(medicalExaminations)
      .innerJoin(financialYears, eq(medicalExaminations.financialYearId, financialYears.id))
      .innerJoin(hospitals, eq(medicalExaminations.hospitalId, hospitals.id))
      .where(eq(medicalExaminations.employeeDbId, id))
      .orderBy(desc(medicalExaminations.requestDate));

    res.json({
      employee: emp,
      history: history.map((h) => ({
        ...h,
        clinicalRemarks: canSeeMedical ? h.clinicalRemarks : '[Restricted — Medical Section Only]',
      })),
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch employee examination history.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.post('/employees', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const parsed = employeeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required employee fields.', details: parsed.error.flatten() });
    return;
  }
  try {
    const [created] = await db
      .insert(employees)
      .values({
        ...parsed.data,
        employeeId: parsed.data.employeeId.trim(),
        name: parsed.data.name.trim(),
        email: parsed.data.email ? parsed.data.email.trim() : null,
      })
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'employees',
      entityId: created.id,
      summary: `Added employee ${created.name} (Emp. No.: ${created.employeeId}).`,
      newValues: created,
    });
    res.status(201).json({ employee: created });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to create employee.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.put('/employees/:id', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = employeeSchema.partial().safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid employee update payload.' });
    return;
  }
  try {
    const [existing] = await db.select().from(employees).where(eq(employees.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const [updated] = await db
      .update(employees)
      .set({
        ...parsed.data,
        email: parsed.data.email === '' ? null : parsed.data.email,
        updatedAt: new Date(),
      })
      .where(eq(employees.id, id))
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'UPDATE',
      entityType: 'employees',
      entityId: id,
      summary: `Updated employee ${updated.name} (Emp. No.: ${updated.employeeId}).`,
      oldValues: existing,
      newValues: updated,
    });
    res.json({ employee: updated });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to update employee.');
    res.status(e.status).json({ error: e.message });
  }
});

// Bulk Excel Import
mastersRouter.post('/employees/import', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0 || rows.length > 500) {
    res.status(400).json({ error: 'Supply between 1 and 500 employee rows to import.' });
    return;
  }
  try {
    const deptRows = await db.select().from(departments);
    const findDeptId = (nameOrCode: string) => {
      const n = String(nameOrCode ?? '').trim().toLowerCase();
      return (
        deptRows.find((d) => d.name.toLowerCase() === n || d.code.toLowerCase() === n)?.id ??
        deptRows[0]?.id
      );
    };

    let inserted = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const r of rows) {
      const empId = String(r.employeeId ?? r['Employee ID'] ?? '').trim();
      const name = String(r.name ?? r['Employee Name'] ?? '').trim();
      const designation = String(r.designation ?? r['Designation'] ?? 'Staff').trim();
      const deptVal = String(r.department ?? r['Department'] ?? '');
      const departmentId = findDeptId(deptVal);

      if (!empId || !name || !departmentId) {
        skipped++;
        errors.push(`Row skipped (missing ID or Name): ${name || empId || 'blank'}`);
        continue;
      }

      const existing = await db.select({ id: employees.id }).from(employees).where(eq(employees.employeeId, empId)).limit(1);
      if (existing[0]) {
        skipped++;
        errors.push(`Duplicate Employee ID skipped: ${empId}`);
        continue;
      }

      await db.insert(employees).values({
        employeeId: empId,
        name,
        designation,
        departmentId,
        sectionUnit: r.sectionUnit || r['Section'] || null,
        dateOfBirth: r.dateOfBirth || r['Date of Birth'] || null,
        dateOfJoining: r.dateOfJoining || r['Date of Joining'] || null,
        gender: ['Male', 'Female', 'Other'].includes(r.gender || r['Gender']) ? (r.gender || r['Gender']) : 'Male',
        mobile: r.mobile || r['Mobile'] ? String(r.mobile || r['Mobile']) : null,
        email: r.email || r['Email'] || null,
        address: r.address || r['Address'] || null,
        category: r.category || r['Category'] || 'Regular',
        status: ['Active', 'Retired', 'Transferred', 'Resigned'].includes(r.status || r['Status']) ? (r.status || r['Status']) : 'Active',
      });
      inserted++;
    }

    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'employees',
      summary: `Bulk imported ${inserted} employees (${skipped} skipped/duplicates).`,
    });

    res.json({ inserted, skipped, errors });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to import employees.');
    res.status(e.status).json({ error: e.message });
  }
});

// --- HOSPITALS ---
const hospitalSchema = z.object({
  name: z.string().min(2).max(200),
  address: z.string().min(4).max(400),
  district: z.string().min(2).max(100),
  state: z.string().min(2).max(100),
  contactPerson: z.string().max(120).optional().nullable(),
  contactNumber: z.string().max(40).optional().nullable(),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  registrationDetails: z.string().max(150).optional().nullable(),
  specialties: z.string().max(500).optional().nullable(),
  category: z.string().max(100).default('Multi-Specialty'),
  bankDetails: z.string().max(300).optional().nullable(),
  remarks: z.string().max(500).optional().nullable(),
  status: z.enum(['Active', 'Inactive']).default('Active'),
});

mastersRouter.get('/hospitals', requireAuth, denyHospitalStaff, async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const conditions = [];
    if (status) conditions.push(eq(hospitals.status, status));
    if (search) {
      const p = `%${search}%`;
      conditions.push(or(ilike(hospitals.name, p), ilike(hospitals.hospitalCode, p), ilike(hospitals.district, p)));
    }
    const rows = await db
      .select()
      .from(hospitals)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(hospitals.hospitalCode);

    const examCounts = await db
      .select({
        hospitalId: medicalExaminations.hospitalId,
        count: sql<number>`count(*)::int`,
      })
      .from(medicalExaminations)
      .groupBy(medicalExaminations.hospitalId);

    const empnRows = await db
      .select({
        hospitalId: hospitalEmpanelments.hospitalId,
        financialYearLabel: financialYears.label,
        approvalStatus: hospitalEmpanelments.approvalStatus,
        validUpTo: hospitalEmpanelments.validUpTo,
      })
      .from(hospitalEmpanelments)
      .innerJoin(financialYears, eq(hospitalEmpanelments.financialYearId, financialYears.id));

    res.json({
      hospitals: rows.map((h) => ({
        ...h,
        totalExaminations: examCounts.find((c) => c.hospitalId === h.id)?.count ?? 0,
        empanelmentHistory: empnRows.filter((e) => e.hospitalId === h.id),
      })),
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch hospitals.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.post('/hospitals', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const parsed = hospitalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required hospital fields.', details: parsed.error.flatten() });
    return;
  }
  try {
    const countRow = await db.select({ count: sql<number>`count(*)::int` }).from(hospitals);
    const nextCode = `HSP-${String((countRow[0]?.count ?? 0) + 1).padStart(3, '0')}`;
    const [created] = await db
      .insert(hospitals)
      .values({
        hospitalCode: nextCode,
        ...parsed.data,
        email: parsed.data.email ? parsed.data.email.trim() : null,
      })
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'hospitals',
      entityId: created.id,
      summary: `Registered hospital ${created.name} (${created.hospitalCode}).`,
      newValues: created,
    });
    res.status(201).json({ hospital: created });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to create hospital.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.put('/hospitals/:id', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = hospitalSchema.partial().safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid hospital update payload.' });
    return;
  }
  try {
    const [existing] = await db.select().from(hospitals).where(eq(hospitals.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Hospital not found.' });
      return;
    }
    const [updated] = await db
      .update(hospitals)
      .set({
        ...parsed.data,
        email: parsed.data.email === '' ? null : parsed.data.email,
        updatedAt: new Date(),
      })
      .where(eq(hospitals.id, id))
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'UPDATE',
      entityType: 'hospitals',
      entityId: id,
      summary: `Updated hospital ${updated.name} (${updated.hospitalCode}).`,
      oldValues: existing,
      newValues: updated,
    });
    res.json({ hospital: updated });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to update hospital.');
    res.status(e.status).json({ error: e.message });
  }
});

// --- YEAR-WISE HOSPITAL EMPANELMENTS ---
const empanelmentSchema = z.object({
  financialYearId: z.number().int().positive(),
  hospitalId: z.number().int().positive(),
  refNumber: z.string().min(2).max(100),
  approvalDate: z.string().max(20).optional().nullable(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validUpTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  approvedPackage: z.string().min(2).max(300),
  approvedRates: z.union([z.number(), z.string()]).optional().nullable(),
  authorizedContact: z.string().max(150).optional().nullable(),
  dailyCapacity: z.number().int().min(1).max(200).default(10),
  approvalStatus: z.enum(['Pending', 'Approved', 'Rejected', 'Expired']).default('Pending'),
  documentName: z.string().max(200).optional().nullable(),
  documentMime: z.string().max(100).optional().nullable(),
  documentData: z.string().max(12_000_000).optional().nullable(),
  remarks: z.string().max(500).optional().nullable(),
});

mastersRouter.get('/empanelments', requireAuth, denyHospitalStaff, async (req, res) => {
  try {
    const fyId = Number(req.query.financialYearId);
    const approvedOnly = req.query.approvedOnly === 'true';

    const conditions = [];
    if (Number.isInteger(fyId) && fyId > 0) conditions.push(eq(hospitalEmpanelments.financialYearId, fyId));
    if (approvedOnly) conditions.push(eq(hospitalEmpanelments.approvalStatus, 'Approved'));

    const rows = await db
      .select({
        id: hospitalEmpanelments.id,
        financialYearId: hospitalEmpanelments.financialYearId,
        financialYearLabel: financialYears.label,
        hospitalId: hospitalEmpanelments.hospitalId,
        hospitalCode: hospitals.hospitalCode,
        hospitalName: hospitals.name,
        hospitalAddress: hospitals.address,
        hospitalDistrict: hospitals.district,
        hospitalState: hospitals.state,
        hospitalStatus: hospitals.status,
        refNumber: hospitalEmpanelments.refNumber,
        approvalDate: hospitalEmpanelments.approvalDate,
        effectiveFrom: hospitalEmpanelments.effectiveFrom,
        validUpTo: hospitalEmpanelments.validUpTo,
        approvedPackage: hospitalEmpanelments.approvedPackage,
        approvedRates: hospitalEmpanelments.approvedRates,
        authorizedContact: hospitalEmpanelments.authorizedContact,
        dailyCapacity: hospitalEmpanelments.dailyCapacity,
        approvalStatus: hospitalEmpanelments.approvalStatus,
        documentName: hospitalEmpanelments.documentName,
        remarks: hospitalEmpanelments.remarks,
        createdAt: hospitalEmpanelments.createdAt,
      })
      .from(hospitalEmpanelments)
      .innerJoin(hospitals, eq(hospitalEmpanelments.hospitalId, hospitals.id))
      .innerJoin(financialYears, eq(hospitalEmpanelments.financialYearId, financialYears.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(financialYears.startDate), hospitals.name);

    const todayStr = new Date().toISOString().slice(0, 10);
    const enriched = rows.map((r) => {
      const daysLeft = Math.ceil((new Date(r.validUpTo).getTime() - new Date(todayStr).getTime()) / (1000 * 60 * 60 * 24));
      return { ...r, daysToExpiry: daysLeft, nearingExpiry: r.approvalStatus === 'Approved' && daysLeft >= 0 && daysLeft <= 45 };
    });

    res.json({ empanelments: enriched });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch hospital empanelments.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.post('/empanelments', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const parsed = empanelmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required empanelment details.', details: parsed.error.flatten() });
    return;
  }
  try {
    const [fy] = await db.select().from(financialYears).where(eq(financialYears.id, parsed.data.financialYearId)).limit(1);
    if (!fy) {
      res.status(404).json({ error: 'Financial year not found.' });
      return;
    }
    if (fy.status === 'Closed') {
      res.status(403).json({ error: `Financial year ${fy.label} is closed. Modifications are not permitted.` });
      return;
    }
    if (parsed.data.effectiveFrom >= parsed.data.validUpTo) {
      res.status(400).json({ error: 'Valid Up To date must be after Effective From date.' });
      return;
    }
    if (parsed.data.documentData && !isValidUploadBase64(parsed.data.documentData, parsed.data.documentMime)) {
      res.status(400).json({ error: 'Only valid PDF documents are accepted for empanelment uploads.' });
      return;
    }

    const rateVal = parsed.data.approvedRates !== null && parsed.data.approvedRates !== undefined && parsed.data.approvedRates !== ''
      ? String(Number(parsed.data.approvedRates))
      : null;

    const [created] = await db
      .insert(hospitalEmpanelments)
      .values({
        financialYearId: parsed.data.financialYearId,
        hospitalId: parsed.data.hospitalId,
        refNumber: parsed.data.refNumber.trim(),
        approvalDate: parsed.data.approvalDate || null,
        effectiveFrom: parsed.data.effectiveFrom,
        validUpTo: parsed.data.validUpTo,
        approvedPackage: parsed.data.approvedPackage.trim(),
        approvedRates: rateVal,
        authorizedContact: parsed.data.authorizedContact || null,
        dailyCapacity: parsed.data.dailyCapacity,
        approvalStatus: parsed.data.approvalStatus,
        documentName: parsed.data.documentName || null,
        documentMime: parsed.data.documentMime || null,
        documentData: parsed.data.documentData || null,
        remarks: parsed.data.remarks || null,
      })
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'hospital_empanelments',
      entityId: created.id,
      summary: `Created empanelment ${created.refNumber} for FY ${fy.label} (${created.approvalStatus}).`,
    });

    if (created.approvalStatus === 'Approved') {
      await createNotification({
        financialYearId: fy.id,
        type: 'empanelment_approved',
        title: `Hospital Empanelment Approved (${fy.label})`,
        message: `Ref ${created.refNumber} is now approved for employee allocations.`,
        severity: 'info',
        entityType: 'hospital_empanelments',
        entityId: created.id,
      });
    }

    res.status(201).json({ empanelment: { ...created, documentData: undefined } });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to create empanelment.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.put('/empanelments/:id', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = empanelmentSchema.partial().safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid empanelment update payload.' });
    return;
  }
  try {
    const [existing] = await db.select().from(hospitalEmpanelments).where(eq(hospitalEmpanelments.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Empanelment record not found.' });
      return;
    }
    const [fy] = await db.select().from(financialYears).where(eq(financialYears.id, existing.financialYearId)).limit(1);
    if (fy?.status === 'Closed' && req.appUser?.roleCode !== 'super_admin') {
      res.status(403).json({ error: `Financial year ${fy.label} is closed. Modifications are not permitted.` });
      return;
    }
    if (parsed.data.documentData && !isValidUploadBase64(parsed.data.documentData, parsed.data.documentMime)) {
      res.status(400).json({ error: 'Only valid PDF documents are accepted.' });
      return;
    }

    const rateVal =
      parsed.data.approvedRates === undefined
        ? existing.approvedRates
        : parsed.data.approvedRates === null || parsed.data.approvedRates === ''
          ? null
          : String(Number(parsed.data.approvedRates));

    const [updated] = await db
      .update(hospitalEmpanelments)
      .set({
        ...parsed.data,
        approvedRates: rateVal,
        updatedAt: new Date(),
      })
      .where(eq(hospitalEmpanelments.id, id))
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'UPDATE',
      entityType: 'hospital_empanelments',
      entityId: id,
      summary: `Updated empanelment ${updated.refNumber} status to ${updated.approvalStatus}.`,
    });

    res.json({ empanelment: { ...updated, documentData: undefined } });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to update empanelment.');
    res.status(e.status).json({ error: e.message });
  }
});

mastersRouter.get('/empanelments/:id/document', requireAuth, denyHospitalStaff, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }
  try {
    const [row] = await db
      .select({
        documentName: hospitalEmpanelments.documentName,
        documentMime: hospitalEmpanelments.documentMime,
        documentData: hospitalEmpanelments.documentData,
      })
      .from(hospitalEmpanelments)
      .where(eq(hospitalEmpanelments.id, id))
      .limit(1);
    if (!row || !row.documentData) {
      res.status(404).json({ error: 'No empanelment document attached.' });
      return;
    }
    const buf = Buffer.from(row.documentData, 'base64');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${(row.documentName || 'empanelment.pdf').replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.send(buf);
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to download document.');
    res.status(e.status).json({ error: e.message });
  }
});

function isValidUploadBase64(b64: string, mime?: string | null): boolean {
  if (mime && mime !== 'application/pdf') return false;
  try {
    const header = Buffer.from(b64.slice(0, 16), 'base64').toString('ascii');
    return header.startsWith('%PDF-');
  } catch {
    return false;
  }
}
