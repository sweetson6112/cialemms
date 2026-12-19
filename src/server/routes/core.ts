import { Router } from 'express';
import { and, desc, eq, gte, lte, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  appSettings,
  auditLogs,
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
  notificationRecipients,
  notifications,
  roles,
  users,
} from '../../db/schema.ts';
import { seedDatabase } from '../../db/seedData.ts';
import { logAudit, sanitizeDbError } from '../../lib/audit.ts';
import { denyHospitalStaff, requireAuth, requireRoles, type AuthRequest } from '../../middleware/auth.ts';

export const coreRouter = Router();

// Public health check (no DB probe)
coreRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'CIAL EMMS' });
});

// Current authenticated user profile, role, permissions & settings
coreRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const settingsRows = await db.select().from(appSettings);
    const settings: Record<string, string> = {};
    for (const row of settingsRows) settings[row.key] = row.value;

    const fyRows = await db.select().from(financialYears).orderBy(desc(financialYears.startDate));
    const deptRows = await db.select().from(departments).orderBy(departments.name);

    res.json({
      user: req.appUser,
      settings,
      financialYears: fyRows,
      departments: deptRows,
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load profile.');
    res.status(e.status).json({ error: e.message });
  }
});

// Dashboard KPIs & Charts
coreRouter.get('/dashboard', requireAuth, denyHospitalStaff, async (req: AuthRequest, res) => {
  try {
    const fyIdParam = Number(req.query.financialYearId);
    const allFys = await db.select().from(financialYears).orderBy(financialYears.startDate);
    const selectedFy =
      allFys.find((f) => f.id === fyIdParam) ??
      allFys.find((f) => f.isDefault) ??
      allFys[allFys.length - 1];

    if (!selectedFy) {
      res.json({
        kpis: {},
        monthlySchedule: [],
        hospitalAllocation: [],
        completionSplit: [],
        yearWiseTrend: [],
        expiringEmpanelments: [],
        upcomingExams: [],
        financialYear: null,
      });
      return;
    }

    const isDeptUser = req.appUser?.roleCode === 'department_user' && req.appUser.departmentId;
    const deptFilterId = isDeptUser ? req.appUser!.departmentId! : null;

    // Employee counts
    const empRows = deptFilterId
      ? await db.select().from(employees).where(eq(employees.departmentId, deptFilterId))
      : await db.select().from(employees);

    const totalEmployees = empRows.length;
    const activeEmployees = empRows.filter((e) => e.status === 'Active').length;
    const empIdSet = new Set(empRows.map((e) => e.id));

    // Empanelments for selected FY
    const fyEmpnRows = await db
      .select({
        id: hospitalEmpanelments.id,
        hospitalId: hospitalEmpanelments.hospitalId,
        hospitalName: hospitals.name,
        refNumber: hospitalEmpanelments.refNumber,
        validUpTo: hospitalEmpanelments.validUpTo,
        approvalStatus: hospitalEmpanelments.approvalStatus,
        approvedRates: hospitalEmpanelments.approvedRates,
        dailyCapacity: hospitalEmpanelments.dailyCapacity,
      })
      .from(hospitalEmpanelments)
      .innerJoin(hospitals, eq(hospitalEmpanelments.hospitalId, hospitals.id))
      .where(eq(hospitalEmpanelments.financialYearId, selectedFy.id));

    const approvedEmpanelments = fyEmpanelmentsCount(fyEmpnRows);
    const pendingEmpanelments = fyEmpnRows.filter((r) => r.approvalStatus === 'Pending').length;

    // Expiry alerts (within 45 days from today)
    const settingRows = await db.select().from(appSettings).where(eq(appSettings.key, 'empanelment_expiry_alert_days'));
    const alertDays = Number(settingRows[0]?.value ?? 45);
    const todayStr = new Date().toISOString().slice(0, 10);
    const alertEndDate = new Date();
    alertEndDate.setDate(alertEndDate.getDate() + alertDays);
    const alertEndStr = alertEndDate.toISOString().slice(0, 10);

    const expiringEmpanelments = fyEmpnRows
      .filter((r) => r.approvalStatus === 'Approved' && r.validUpTo >= todayStr && r.validUpTo <= alertEndStr)
      .sort((a, b) => a.validUpTo.localeCompare(b.validUpTo));

    // Requests for selected FY
    const reqRowsRaw = await db
      .select()
      .from(medicalExaminationRequests)
      .where(eq(medicalExaminationRequests.financialYearId, selectedFy.id));
    const reqRows = deptFilterId ? reqRowsRaw.filter((r) => empIdSet.has(r.employeeDbId)) : reqRowsRaw;

    // Examinations for selected FY
    const examRowsRaw = await db
      .select({
        id: medicalExaminations.id,
        employeeDbId: medicalExaminations.employeeDbId,
        employeeId: employees.employeeId,
        employeeName: employees.name,
        departmentName: departments.name,
        hospitalId: medicalExaminations.hospitalId,
        hospitalName: hospitals.name,
        requestedDate: medicalExaminations.requestedDate,
        allocatedDate: medicalExaminations.allocatedDate,
        actualExamDate: medicalExaminations.actualExamDate,
        examType: medicalExaminations.examType,
        completionStatus: medicalExaminations.completionStatus,
        reportStatus: medicalExaminations.reportStatus,
        followUpRequired: medicalExaminations.followUpRequired,
      })
      .from(medicalExaminations)
      .innerJoin(employees, eq(medicalExaminations.employeeDbId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(hospitals, eq(medicalExaminations.hospitalId, hospitals.id))
      .where(eq(medicalExaminations.financialYearId, selectedFy.id));

    const examRows = deptFilterId ? examRowsRaw.filter((r) => empIdSet.has(r.employeeDbId)) : examRowsRaw;

    // Allocations for selected FY
    const allocRowsRaw = await db
      .select({
        id: hospitalAllocations.id,
        employeeDbId: hospitalAllocations.employeeDbId,
        hospitalId: hospitalAllocations.hospitalId,
        hospitalName: hospitals.name,
        confirmedDate: hospitalAllocations.confirmedDate,
        confirmationStatus: hospitalAllocations.confirmationStatus,
        examStatus: hospitalAllocations.examStatus,
        isActive: hospitalAllocations.isActive,
      })
      .from(hospitalAllocations)
      .innerJoin(hospitals, eq(hospitalAllocations.hospitalId, hospitals.id))
      .where(and(eq(hospitalAllocations.financialYearId, selectedFy.id), eq(hospitalAllocations.isActive, true)));

    const allocRows = deptFilterId ? allocRowsRaw.filter((r) => empIdSet.has(r.employeeDbId)) : allocRowsRaw;

    const scheduledCount = examRows.filter((e) =>
      ['Scheduled', 'Hospital Confirmed'].includes(e.completionStatus),
    ).length;
    const completedCount = examRows.filter((e) =>
      ['Examination Completed', 'Report Awaited', 'Report Received', 'Follow-up Required'].includes(e.completionStatus),
    ).length;
    const pendingCount = examRows.filter((e) =>
      ['Not Scheduled', 'Scheduled', 'Hospital Confirmed'].includes(e.completionStatus),
    ).length;
    const overdueCount = examRows.filter((e) => e.completionStatus === 'Overdue').length;
    const cancelledCount = examRows.filter((e) => e.completionStatus === 'Cancelled').length;
    const reportsReceived = examRows.filter((e) => e.reportStatus === 'Received' || e.completionStatus === 'Report Received').length;
    const reportsAwaited = examRows.filter((e) => e.reportStatus === 'Awaited' || e.completionStatus === 'Report Awaited').length;
    const followUpCount = examRows.filter((e) => e.followUpRequired || e.completionStatus === 'Follow-up Required').length;

    // Monthly examination schedule (Apr - Mar matching FY)
    const months = [
      { key: '04', label: 'Apr' }, { key: '05', label: 'May' }, { key: '06', label: 'Jun' },
      { key: '07', label: 'Jul' }, { key: '08', label: 'Aug' }, { key: '09', label: 'Sep' },
      { key: '10', label: 'Oct' }, { key: '11', label: 'Nov' }, { key: '12', label: 'Dec' },
      { key: '01', label: 'Jan' }, { key: '02', label: 'Feb' }, { key: '03', label: 'Mar' },
    ];
    const monthlySchedule = months.map((m) => {
      const mExams = examRows.filter((e) => {
        const d = e.allocatedDate ?? e.requestedDate;
        return d && d.slice(5, 7) === m.key && e.completionStatus !== 'Cancelled';
      });
      return {
        month: m.label,
        scheduled: mExams.length,
        completed: mExams.filter((e) =>
          ['Examination Completed', 'Report Awaited', 'Report Received', 'Follow-up Required'].includes(e.completionStatus),
        ).length,
      };
    });

    // Hospital-wise statistics
    const hospStatsMap = new Map<
      number,
      { hospitalName: string; allocated: number; completed: number; pending: number; reportsReceived: number; reportsAwaited: number }
    >();
    for (const empn of fyEmpnRows.filter((r) => r.approvalStatus === 'Approved')) {
      hospStatsMap.set(empn.hospitalId, {
        hospitalName: empn.hospitalName,
        allocated: 0,
        completed: 0,
        pending: 0,
        reportsReceived: 0,
        reportsAwaited: 0,
      });
    }
    for (const ex of examRows) {
      if (ex.completionStatus === 'Cancelled') continue;
      if (!hospStatsMap.has(ex.hospitalId)) {
        hospStatsMap.set(ex.hospitalId, {
          hospitalName: ex.hospitalName,
          allocated: 0,
          completed: 0,
          pending: 0,
          reportsReceived: 0,
          reportsAwaited: 0,
        });
      }
      const stat = hospStatsMap.get(ex.hospitalId)!;
      stat.allocated += 1;
      if (['Examination Completed', 'Report Awaited', 'Report Received', 'Follow-up Required'].includes(ex.completionStatus)) {
        stat.completed += 1;
      } else {
        stat.pending += 1;
      }
      if (ex.reportStatus === 'Received') stat.reportsReceived += 1;
      if (ex.reportStatus === 'Awaited') stat.reportsAwaited += 1;
    }
    const hospitalAllocation = Array.from(hospStatsMap.values());

    // Year-wise trend across all financial years
    const allExams = await db
      .select({
        financialYearId: medicalExaminations.financialYearId,
        employeeDbId: medicalExaminations.employeeDbId,
        completionStatus: medicalExaminations.completionStatus,
        reportStatus: medicalExaminations.reportStatus,
      })
      .from(medicalExaminations);

    const yearWiseTrend = allFys.map((fy) => {
      const fyExams = allExams.filter(
        (e) => e.financialYearId === fy.id && (!deptFilterId || empIdSet.has(e.employeeDbId)),
      );
      return {
        year: fy.label,
        total: fyExams.filter((e) => e.completionStatus !== 'Cancelled').length,
        completed: fyExams.filter((e) =>
          ['Examination Completed', 'Report Awaited', 'Report Received', 'Follow-up Required'].includes(e.completionStatus),
        ).length,
        reportsReceived: fyExams.filter((e) => e.reportStatus === 'Received').length,
      };
    });

    const upcomingExams = examRows
      .filter((e) => ['Scheduled', 'Hospital Confirmed'].includes(e.completionStatus))
      .sort((a, b) => (a.allocatedDate ?? a.requestedDate).localeCompare(b.allocatedDate ?? b.requestedDate))
      .slice(0, 8);

    const completionSplit = [
      { name: 'Completed / Received', value: completedCount, color: '#16A34A' },
      { name: 'Scheduled / Pending', value: pendingCount, color: '#164E87' },
      { name: 'Overdue', value: overdueCount, color: '#DC2626' },
      { name: 'Cancelled', value: cancelledCount, color: '#94A3B8' },
    ].filter((s) => s.value > 0);

    res.json({
      financialYear: selectedFy,
      kpis: {
        totalEmployees,
        activeEmployees,
        empanelledHospitals: approvedEmpanelments,
        pendingEmpanelments,
        totalRequests: reqRows.length,
        totalAllocated: allocRows.length,
        scheduledCount,
        completedCount,
        pendingCount,
        overdueCount,
        reportsReceived,
        reportsAwaited,
        followUpCount,
      },
      monthlySchedule,
      hospitalAllocation,
      completionSplit,
      yearWiseTrend,
      expiringEmpanelments,
      upcomingExams,
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load dashboard metrics.');
    res.status(e.status).json({ error: e.message });
  }
});

function fyEmpanelmentsCount(rows: Array<{ approvalStatus: string }>) {
  return rows.filter((r) => r.approvalStatus === 'Approved').length;
}

// Financial Years CRUD
const fySchema = z.object({
  label: z.string().min(4).max(30),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['Active', 'Open', 'Closed']).default('Open'),
  isDefault: z.boolean().optional(),
  remarks: z.string().max(500).optional().nullable(),
});

coreRouter.get('/financial-years', requireAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(financialYears).orderBy(desc(financialYears.startDate));
    const empnCounts = await db
      .select({
        financialYearId: hospitalEmpanelments.financialYearId,
        approvedCount: sql<number>`count(*) filter (where ${hospitalEmpanelments.approvalStatus} = 'Approved')::int`,
        totalCount: sql<number>`count(*)::int`,
      })
      .from(hospitalEmpanelments)
      .groupBy(hospitalEmpanelments.financialYearId);
    const examCounts = await db
      .select({
        financialYearId: medicalExaminations.financialYearId,
        count: sql<number>`count(*)::int`,
      })
      .from(medicalExaminations)
      .groupBy(medicalExaminations.financialYearId);

    const enriched = rows.map((fy) => {
      const eCount = empnCounts.find((c) => c.financialYearId === fy.id);
      const xCount = examCounts.find((c) => c.financialYearId === fy.id);
      return {
        ...fy,
        approvedHospitalsCount: eCount?.approvedCount ?? 0,
        totalEmpanelmentsCount: eCount?.totalCount ?? 0,
        examinationCount: xCount?.count ?? 0,
      };
    });
    res.json({ financialYears: enriched });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch financial years.');
    res.status(e.status).json({ error: e.message });
  }
});

coreRouter.post('/financial-years', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  const parsed = fySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid financial year details.', details: parsed.error.flatten() });
    return;
  }
  try {
    if (parsed.data.startDate >= parsed.data.endDate) {
      res.status(400).json({ error: 'End date must be after start date.' });
      return;
    }
    if (parsed.data.isDefault) {
      await db.update(financialYears).set({ isDefault: false });
    }
    const [created] = await db
      .insert(financialYears)
      .values({
        label: parsed.data.label.trim(),
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        status: parsed.data.status,
        isDefault: parsed.data.isDefault ?? false,
        remarks: parsed.data.remarks ?? null,
      })
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'financial_years',
      entityId: created.id,
      summary: `Created financial year ${created.label} (${created.status}). No hospital empanelments carried forward.`,
      newValues: created,
    });
    res.status(201).json({ financialYear: created });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to create financial year.');
    res.status(e.status).json({ error: e.message });
  }
});

coreRouter.put('/financial-years/:id', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = fySchema.partial().safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid financial year update payload.' });
    return;
  }
  try {
    const [existing] = await db.select().from(financialYears).where(eq(financialYears.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Financial year not found.' });
      return;
    }
    if (parsed.data.isDefault) {
      await db.update(financialYears).set({ isDefault: false });
    }
    const [updated] = await db
      .update(financialYears)
      .set({
        ...parsed.data,
      })
      .where(eq(financialYears.id, id))
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'UPDATE',
      entityType: 'financial_years',
      entityId: id,
      summary: `Updated financial year ${updated.label} status to ${updated.status}${updated.isDefault ? ' (Default)' : ''}.`,
      oldValues: existing,
      newValues: updated,
    });
    res.json({ financialYear: updated });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to update financial year.');
    res.status(e.status).json({ error: e.message });
  }
});

// Departments CRUD
const deptSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(120),
  headName: z.string().max(120).optional().nullable(),
  description: z.string().max(300).optional().nullable(),
  active: z.boolean().optional(),
});

coreRouter.get('/departments', requireAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(departments).orderBy(departments.name);
    const counts = await db
      .select({
        departmentId: employees.departmentId,
        count: sql<number>`count(*)::int`,
      })
      .from(employees)
      .groupBy(employees.departmentId);
    res.json({
      departments: rows.map((d) => ({
        ...d,
        employeeCount: counts.find((c) => c.departmentId === d.id)?.count ?? 0,
      })),
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch departments.');
    res.status(e.status).json({ error: e.message });
  }
});

coreRouter.post('/departments', requireAuth, requireRoles('super_admin', 'hr_admin'), async (req: AuthRequest, res) => {
  const parsed = deptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid department fields.' });
    return;
  }
  try {
    const [created] = await db
      .insert(departments)
      .values({
        code: parsed.data.code.trim().toUpperCase(),
        name: parsed.data.name.trim(),
        headName: parsed.data.headName ?? null,
        description: parsed.data.description ?? null,
        active: parsed.data.active ?? true,
      })
      .returning();
    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'departments',
      entityId: created.id,
      summary: `Added department ${created.name} (${created.code}).`,
    });
    res.status(201).json({ department: created });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to create department.');
    res.status(e.status).json({ error: e.message });
  }
});

// Roles & Users management
coreRouter.get('/roles', requireAuth, async (_req, res) => {
  try {
    await db
      .insert(roles)
      .values({
        code: 'hospital_staff',
        name: 'Hospital Staff / Coordinator',
        description: 'Scoped to an assigned empaneled hospital. Acknowledge employee visits/examinations and attach PDF examination reports for their hospital only.',
        permissions: [
          'hospital_portal:access',
          'examinations:acknowledge_hospital',
          'medical_reports:upload_hospital',
        ],
      })
      .onConflictDoNothing({ target: roles.code });
    const rows = await db.select().from(roles).orderBy(roles.id);
    res.json({ roles: rows });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load roles.');
    res.status(e.status).json({ error: e.message });
  }
});

coreRouter.get('/users', requireAuth, requireRoles('super_admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        roleId: users.roleId,
        roleCode: roles.code,
        roleName: roles.name,
        departmentId: users.departmentId,
        departmentName: departments.name,
        hospitalId: users.hospitalId,
        hospitalName: hospitals.name,
        active: users.active,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .leftJoin(departments, eq(users.departmentId, departments.id))
      .leftJoin(hospitals, eq(users.hospitalId, hospitals.id))
      .orderBy(users.email);
    res.json({ users: rows });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load users.');
    res.status(e.status).json({ error: e.message });
  }
});

const userUpdateSchema = z.object({
  fullName: z.string().min(1).max(120).optional(),
  roleId: z.number().int().positive().optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  hospitalId: z.number().int().positive().nullable().optional(),
  active: z.boolean().optional(),
});

coreRouter.put('/users/:id', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const parsed = userUpdateSchema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }
  try {
    const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const targetRoleId = parsed.data.roleId ?? existing.roleId;
    const [targetRole] = await db.select().from(roles).where(eq(roles.id, targetRoleId)).limit(1);
    const effectiveHospitalId =
      parsed.data.hospitalId !== undefined ? parsed.data.hospitalId : existing.hospitalId;
    if (targetRole?.code === 'hospital_staff' && !effectiveHospitalId) {
      res.status(400).json({ error: 'Please select an assigned empaneled hospital for a Hospital Staff account.' });
      return;
    }
    const [updated] = await db
      .update(users)
      .set(parsed.data)
      .where(eq(users.id, id))
      .returning();

    await logAudit({
      user: req.appUser,
      action: 'ROLE_CHANGE',
      entityType: 'users',
      entityId: id,
      summary: `Updated user access for ${updated.email}.`,
      oldValues: existing,
      newValues: updated,
    });
    res.json({ user: updated });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to update user.');
    res.status(e.status).json({ error: e.message });
  }
});

// Pre-provision an authorized user email with a role before first Google sign-in
const preUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(1).max(120),
  roleId: z.number().int().positive(),
  departmentId: z.number().int().positive().nullable().optional(),
  hospitalId: z.number().int().positive().nullable().optional(),
});

coreRouter.post('/users', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  const parsed = preUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email, name, and role are required.' });
    return;
  }
  try {
    const [roleRow] = await db.select().from(roles).where(eq(roles.id, parsed.data.roleId)).limit(1);
    if (roleRow?.code === 'hospital_staff' && !parsed.data.hospitalId) {
      res.status(400).json({ error: 'Please select an assigned empaneled hospital for a Hospital Staff account.' });
      return;
    }
    const [created] = await db
      .insert(users)
      .values({
        uid: `pending:${parsed.data.email.toLowerCase()}`,
        email: parsed.data.email.toLowerCase(),
        fullName: parsed.data.fullName.trim(),
        roleId: parsed.data.roleId,
        departmentId: parsed.data.departmentId ?? null,
        hospitalId: parsed.data.hospitalId ?? null,
        active: true,
      })
      .returning();
    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'users',
      entityId: created.id,
      summary: `Pre-authorized user ${created.email} (${roleRow?.name ?? 'User'}).`,
    });
    res.status(201).json({ user: created });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to add user.');
    res.status(e.status).json({ error: e.message });
  }
});

// Notifications
coreRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.appUser?.roleCode === 'hospital_staff') {
      res.json({ notifications: [], unreadCount: 0 });
      return;
    }
    const rows = await db
      .select()
      .from(notifications)
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    const canSeeEmails = req.appUser?.roleCode === 'super_admin' || req.appUser?.roleCode === 'hr_admin';
    const sanitized = rows.map((n) => ({
      ...n,
      recipientEmails: canSeeEmails ? (Array.isArray(n.recipientEmails) ? n.recipientEmails : []) : undefined,
    }));
    res.json({ notifications: sanitized, unreadCount: rows.filter((n) => !n.isRead).length });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load notifications.');
    res.status(e.status).json({ error: e.message });
  }
});

coreRouter.put('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  if (req.appUser?.roleCode === 'hospital_staff') {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  const id = Number(req.params.id);
  try {
    if (req.params.id === 'all') {
      await db.update(notifications).set({ isRead: true }).where(ne(notifications.isRead, true));
      res.json({ success: true });
      return;
    }
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.id, id));
    res.json({ success: true });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to update notification.');
    res.status(e.status).json({ error: e.message });
  }
});

// Notification & Alert Recipients (Who gets notified / alerted & custom email addresses)
const ALERT_TYPE_ENUM = z.enum([
  'new_request',
  'allocation_confirmed',
  'visit_acknowledged',
  'report_uploaded',
  'rescheduled',
  'cancelled',
  'empanelment_approved',
  'empanelment_expiry',
  'exam_overdue',
  'report_pending',
]);

const CHANNEL_ENUM = z.enum(['in_app', 'email']);

const recipientCreateSchema = z.object({
  recipientType: z.enum(['user', 'external']).default('external'),
  userId: z.number().int().positive().nullable().optional(),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  designation: z.string().trim().max(120).nullable().optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  alertTypes: z.array(ALERT_TYPE_ENUM).min(1, 'Select at least one alert type.'),
  channels: z.array(CHANNEL_ENUM).min(1, 'Select at least one delivery channel.').default(['in_app', 'email']),
  minSeverity: z.enum(['info', 'warning', 'critical']).default('info'),
  active: z.boolean().default(true),
});

const recipientUpdateSchema = recipientCreateSchema.partial();

coreRouter.get(
  '/notification-recipients',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (_req: AuthRequest, res) => {
    try {
      const [rows, userRows] = await Promise.all([
        db
          .select({
            id: notificationRecipients.id,
            recipientType: notificationRecipients.recipientType,
            userId: notificationRecipients.userId,
            name: notificationRecipients.name,
            email: notificationRecipients.email,
            designation: notificationRecipients.designation,
            departmentId: notificationRecipients.departmentId,
            departmentName: departments.name,
            alertTypes: notificationRecipients.alertTypes,
            channels: notificationRecipients.channels,
            minSeverity: notificationRecipients.minSeverity,
            active: notificationRecipients.active,
            createdAt: notificationRecipients.createdAt,
            updatedAt: notificationRecipients.updatedAt,
          })
          .from(notificationRecipients)
          .leftJoin(departments, eq(notificationRecipients.departmentId, departments.id))
          .orderBy(desc(notificationRecipients.active), notificationRecipients.name),
        db
          .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            roleName: roles.name,
            departmentId: users.departmentId,
          })
          .from(users)
          .innerJoin(roles, eq(users.roleId, roles.id))
          .where(eq(users.active, true))
          .orderBy(users.fullName),
      ]);

      res.json({ recipients: rows, portalUsers: userRows });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to load alert recipients.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

coreRouter.post(
  '/notification-recipients',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const parsed = recipientCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || 'Please provide valid recipient details and a valid email address.';
      res.status(400).json({ error: msg, details: parsed.error.flatten() });
      return;
    }
    try {
      const normalizedEmail = parsed.data.email.toLowerCase();
      const [created] = await db
        .insert(notificationRecipients)
        .values({
          recipientType: parsed.data.userId ? 'user' : parsed.data.recipientType,
          userId: parsed.data.userId ?? null,
          name: parsed.data.name,
          email: normalizedEmail,
          designation: parsed.data.designation || null,
          departmentId: parsed.data.departmentId ?? null,
          alertTypes: Array.from(new Set(parsed.data.alertTypes)),
          channels: Array.from(new Set(parsed.data.channels)),
          minSeverity: parsed.data.minSeverity,
          active: parsed.data.active,
          createdByUserId: req.appUser?.id ?? null,
        })
        .returning();

      await logAudit({
        user: req.appUser,
        action: 'CREATE',
        entityType: 'notification_recipients',
        entityId: created.id,
        summary: `Added alert recipient ${created.name} (${created.email}) for ${created.alertTypes.length} alert type(s).`,
        newValues: created,
      });
      res.status(201).json({ recipient: created });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to add alert recipient.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

coreRouter.put(
  '/notification-recipients/:id',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const parsed = recipientUpdateSchema.safeParse(req.body);
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      const msg = !parsed.success ? (parsed.error.issues[0]?.message || 'Invalid recipient update payload.') : 'Invalid recipient ID.';
      res.status(400).json({ error: msg });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(notificationRecipients)
        .where(eq(notificationRecipients.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Alert recipient not found.' });
        return;
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (parsed.data.recipientType !== undefined) patch.recipientType = parsed.data.recipientType;
      if (parsed.data.userId !== undefined) {
        patch.userId = parsed.data.userId;
        patch.recipientType = parsed.data.userId ? 'user' : 'external';
      }
      if (parsed.data.name !== undefined) patch.name = parsed.data.name;
      if (parsed.data.email !== undefined) patch.email = parsed.data.email.toLowerCase();
      if (parsed.data.designation !== undefined) patch.designation = parsed.data.designation || null;
      if (parsed.data.departmentId !== undefined) patch.departmentId = parsed.data.departmentId;
      if (parsed.data.alertTypes !== undefined) patch.alertTypes = Array.from(new Set(parsed.data.alertTypes));
      if (parsed.data.channels !== undefined) patch.channels = Array.from(new Set(parsed.data.channels));
      if (parsed.data.minSeverity !== undefined) patch.minSeverity = parsed.data.minSeverity;
      if (parsed.data.active !== undefined) patch.active = parsed.data.active;

      const [updated] = await db
        .update(notificationRecipients)
        .set(patch)
        .where(eq(notificationRecipients.id, id))
        .returning();

      await logAudit({
        user: req.appUser,
        action: 'UPDATE',
        entityType: 'notification_recipients',
        entityId: id,
        summary: `Updated alert recipient ${updated.name} (${updated.email})${updated.active ? '' : ' [Disabled]'}.`,
        oldValues: existing,
        newValues: updated,
      });
      res.json({ recipient: updated });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to update alert recipient.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

coreRouter.delete(
  '/notification-recipients/:id',
  requireAuth,
  requireRoles('super_admin', 'hr_admin'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid recipient ID.' });
      return;
    }
    try {
      const [existing] = await db
        .select()
        .from(notificationRecipients)
        .where(eq(notificationRecipients.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Alert recipient not found.' });
        return;
      }

      await db.delete(notificationRecipients).where(eq(notificationRecipients.id, id));
      await logAudit({
        user: req.appUser,
        action: 'DELETE',
        entityType: 'notification_recipients',
        entityId: id,
        summary: `Removed alert recipient ${existing.name} (${existing.email}).`,
        oldValues: existing,
      });
      res.json({ success: true });
    } catch (err) {
      const e = sanitizeDbError(err, 'Failed to delete alert recipient.');
      res.status(e.status).json({ error: e.message });
    }
  },
);

// Settings
coreRouter.get('/settings', requireAuth, async (_req, res) => {
  try {
    const rows = await db.select().from(appSettings).orderBy(appSettings.key);
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({ settings });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load settings.');
    res.status(e.status).json({ error: e.message });
  }
});

coreRouter.put('/settings', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  const schema = z.record(z.string(), z.string().max(1000));
  const parsed = schema.safeParse(req.body?.settings ?? req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  try {
    for (const [key, value] of Object.entries(parsed.data)) {
      await db
        .insert(appSettings)
        .values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
    }
    await logAudit({
      user: req.appUser,
      action: 'UPDATE',
      entityType: 'app_settings',
      summary: `Updated organization & system settings (${Object.keys(parsed.data).join(', ')}).`,
      newValues: parsed.data,
    });
    res.json({ success: true });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to save settings.');
    res.status(e.status).json({ error: e.message });
  }
});

// Audit Logs
coreRouter.get('/audit-logs', requireAuth, requireRoles('super_admin', 'hr_admin', 'medical_officer'), async (req, res) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType.trim() : '';
    const rows = entityType
      ? await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.entityType, entityType))
          .orderBy(desc(auditLogs.createdAt))
          .limit(limit)
      : await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
    res.json({ logs: rows });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to fetch audit logs.');
    res.status(e.status).json({ error: e.message });
  }
});

// Database Backup (JSON snapshot excluding report binary unless requested)
coreRouter.get('/admin/backup', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  try {
    const includeFiles = req.query.includeFiles === 'true';
    const [
      deptData,
      roleData,
      userData,
      fyData,
      empData,
      hospData,
      empnData,
      reqData,
      allocData,
      schedData,
      examData,
      repData,
      repFilesData,
      docLogsData,
      notifData,
      notifRecipientsData,
      auditData,
      settingsData,
    ] = await Promise.all([
      db.select().from(departments),
      db.select().from(roles),
      db.select().from(users),
      db.select().from(financialYears),
      db.select().from(employees),
      db.select().from(hospitals),
      db.select().from(hospitalEmpanelments),
      db.select().from(medicalExaminationRequests),
      db.select().from(hospitalAllocations),
      db.select().from(examinationSchedules),
      db.select().from(medicalExaminations),
      db.select().from(medicalReports),
      includeFiles ? db.select().from(medicalReportFiles) : Promise.resolve([]),
      db.select().from(documentAccessLogs),
      db.select().from(notifications),
      db.select().from(notificationRecipients),
      db.select().from(auditLogs),
      db.select().from(appSettings),
    ]);

    await logAudit({
      user: req.appUser,
      action: 'BACKUP',
      entityType: 'system',
      summary: `Exported full JSON database backup (${includeFiles ? 'with' : 'without'} medical report files).`,
    });

    res.json({
      exportedAt: new Date().toISOString(),
      application: 'CIAL EMMS',
      version: '1.0',
      counts: {
        departments: deptData.length,
        financialYears: fyData.length,
        employees: empData.length,
        hospitals: hospData.length,
        empanelments: empnData.length,
        requests: reqData.length,
        allocations: allocData.length,
        schedules: schedData.length,
        examinations: examData.length,
        reports: repData.length,
      },
      data: {
        departments: deptData,
        roles: roleData,
        users: userData,
        financialYears: fyData,
        employees: empData,
        hospitals: hospData,
        hospitalEmpanelments: empnData,
        medicalExaminationRequests: reqData,
        hospitalAllocations: allocData,
        examinationSchedules: schedData,
        medicalExaminations: examData,
        medicalReports: repData,
        medicalReportFiles: repFilesData,
        documentAccessLogs: docLogsData,
        notifications: notifData,
        notificationRecipients: notifRecipientsData,
        auditLogs: auditData,
        appSettings: settingsData,
      },
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to generate database backup.');
    res.status(e.status).json({ error: e.message });
  }
});

// Idempotent sample seed trigger (Super Admin only)
coreRouter.post('/admin/seed', requireAuth, requireRoles('super_admin'), async (req: AuthRequest, res) => {
  try {
    const result = await seedDatabase();
    await logAudit({
      user: req.appUser,
      action: 'CREATE',
      entityType: 'system',
      summary: `Triggered seed check: ${result.message}`,
    });
    res.json(result);
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to seed sample data.');
    res.status(e.status).json({ error: e.message });
  }
});

// Helper used by date-range alerts
coreRouter.get('/alerts/summary', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.appUser?.roleCode === 'hospital_staff') {
      res.json({ unreadNotifications: 0, expiringEmpanelments: [] });
      return;
    }
    const fyId = Number(req.query.financialYearId);
    const todayStr = new Date().toISOString().slice(0, 10);
    const next45 = new Date();
    next45.setDate(next45.getDate() + 45);
    const next45Str = next45.toISOString().slice(0, 10);

    const expiring = Number.isInteger(fyId)
      ? await db
          .select({
            id: hospitalEmpanelments.id,
            hospitalName: hospitals.name,
            validUpTo: hospitalEmpanelments.validUpTo,
          })
          .from(hospitalEmpanelments)
          .innerJoin(hospitals, eq(hospitalEmpanelments.hospitalId, hospitals.id))
          .where(
            and(
              eq(hospitalEmpanelments.financialYearId, fyId),
              eq(hospitalEmpanelments.approvalStatus, 'Approved'),
              gte(hospitalEmpanelments.validUpTo, todayStr),
              lte(hospitalEmpanelments.validUpTo, next45Str),
            ),
          )
      : [];

    const unreadRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(eq(notifications.isRead, false));

    res.json({
      unreadNotifications: unreadRows[0]?.count ?? 0,
      expiringEmpanelments: expiring,
    });
  } catch (err) {
    const e = sanitizeDbError(err, 'Failed to load alerts summary.');
    res.status(e.status).json({ error: e.message });
  }
});
