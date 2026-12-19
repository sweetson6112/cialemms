import type { NextFunction, Request, Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { departments, hospitals, roles, users } from '../db/schema.ts';

export const OWNER_EMAIL = 'sweetson.cochindutyfree@gmail.com';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  roleId: number;
  roleCode: string;
  roleName: string;
  permissions: string[];
  departmentId: number | null;
  departmentName: string | null;
  hospitalId: number | null;
  hospitalName: string | null;
  active: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: AppUser;
}

async function ensureRoleExists(code: string) {
  const existing = await db.select().from(roles).where(eq(roles.code, code)).limit(1);
  if (existing[0]) return existing[0];

  const defaultRoles = [
    {
      code: 'super_admin',
      name: 'Super Administrator',
      description: 'Complete access to all modules, user management, financial years, medical reports, backup, and audit trail.',
      permissions: ['*'],
    },
    {
      code: 'hr_admin',
      name: 'HR / Administration Officer',
      description: 'Manage employee master, hospital master, empanelments, examination requests, allocations, scheduling, and registers.',
      permissions: [
        'dashboard:read',
        'employees:read', 'employees:write',
        'hospitals:read', 'hospitals:write',
        'empanelments:read', 'empanelments:write',
        'requests:read', 'requests:write',
        'allocations:read', 'allocations:write',
        'examinations:read', 'examinations:write',
        'reports_meta:read',
        'registers:read', 'analytics:read',
        'notifications:read', 'notifications:write',
        'referral:read',
      ],
    },
    {
      code: 'medical_officer',
      name: 'Medical Section Officer',
      description: 'View schedules, update examination completion, upload and manage confidential medical reports, and monitor pending exams.',
      permissions: [
        'dashboard:read',
        'employees:read',
        'hospitals:read',
        'empanelments:read',
        'requests:read',
        'allocations:read',
        'examinations:read', 'examinations:write',
        'medical_reports:read', 'medical_reports:write', 'medical_findings:read',
        'registers:read', 'analytics:read',
        'notifications:read', 'notifications:write',
        'referral:read',
      ],
    },
    {
      code: 'department_user',
      name: 'Department User',
      description: 'View employees belonging to their department, submit examination requests, and track request status.',
      permissions: [
        'dashboard:read',
        'employees:read_dept',
        'hospitals:read',
        'requests:read_dept', 'requests:write_dept',
        'examinations:read_dept',
        'notifications:read',
      ],
    },
    {
      code: 'hospital_staff',
      name: 'Hospital Staff / Coordinator',
      description: 'Scoped to an assigned empaneled hospital. Acknowledge employee visits/examinations and attach PDF examination reports for their hospital only.',
      permissions: [
        'hospital_portal:access',
        'examinations:acknowledge_hospital',
        'medical_reports:upload_hospital',
      ],
    },
    {
      code: 'viewer',
      name: 'Management / Viewer',
      description: 'Read-only access to dashboards, registers, and authorized non-confidential reports.',
      permissions: [
        'dashboard:read',
        'employees:read',
        'hospitals:read',
        'empanelments:read',
        'requests:read',
        'allocations:read',
        'examinations:read',
        'registers:read',
        'analytics:read',
        'notifications:read',
        'referral:read',
      ],
    },
  ];

  for (const r of defaultRoles) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoNothing({ target: roles.code });
  }

  const created = await db.select().from(roles).where(eq(roles.code, code)).limit(1);
  return created[0];
}

export async function syncAppUser(decoded: DecodedIdToken): Promise<AppUser> {
  const email = (decoded.email ?? '').toLowerCase();
  const fullName = decoded.name ?? (email ? email.split('@')[0] : 'EMMS User');

  // Check if user already exists by uid or email
  const existingByUid = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  let userRow = existingByUid[0];

  if (!userRow && email) {
    const existingByEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existingByEmail[0]) {
      const updated = await db
        .update(users)
        .set({ uid: decoded.uid, fullName: existingByEmail[0].fullName || fullName, lastLoginAt: new Date() })
        .where(eq(users.id, existingByEmail[0].id))
        .returning();
      userRow = updated[0];
    }
  }

  if (!userRow) {
    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const isFirstOrOwner = (countRows[0]?.count ?? 0) === 0 || email === OWNER_EMAIL;
    const role = await ensureRoleExists(isFirstOrOwner ? 'super_admin' : 'viewer');

    const inserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email: email || `${decoded.uid}@users.local`,
        fullName,
        roleId: role.id,
        active: true,
        lastLoginAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { lastLoginAt: new Date() },
      })
      .returning();
    userRow = inserted[0];
  } else {
    // Always keep OWNER_EMAIL as super_admin for recovery protection
    if (email === OWNER_EMAIL) {
      const superRole = await ensureRoleExists('super_admin');
      if (userRow.roleId !== superRole.id || !userRow.active) {
        const updated = await db
          .update(users)
          .set({ roleId: superRole.id, active: true, lastLoginAt: new Date() })
          .where(eq(users.id, userRow.id))
          .returning();
        userRow = updated[0];
      } else {
        await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userRow.id));
      }
    } else {
      await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userRow.id));
    }
  }

  const [roleRow] = await db.select().from(roles).where(eq(roles.id, userRow.roleId)).limit(1);
  let departmentName: string | null = null;
  if (userRow.departmentId) {
    const [dept] = await db
      .select({ name: departments.name })
      .from(departments)
      .where(eq(departments.id, userRow.departmentId))
      .limit(1);
    departmentName = dept?.name ?? null;
  }

  let hospitalName: string | null = null;
  if (userRow.hospitalId) {
    const [hosp] = await db
      .select({ name: hospitals.name })
      .from(hospitals)
      .where(eq(hospitals.id, userRow.hospitalId))
      .limit(1);
    hospitalName = hosp?.name ?? null;
  }

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    fullName: userRow.fullName,
    roleId: userRow.roleId,
    roleCode: roleRow?.code ?? 'viewer',
    roleName: roleRow?.name ?? 'Management / Viewer',
    permissions: roleRow?.permissions ?? [],
    departmentId: userRow.departmentId ?? null,
    departmentName,
    hospitalId: userRow.hospitalId ?? null,
    hospitalName,
    active: userRow.active,
  };
}

export function hasPermission(user: AppUser | undefined, perm: string): boolean {
  if (!user || !user.active) return false;
  if (user.roleCode === 'super_admin' || user.permissions.includes('*')) return true;
  return user.permissions.includes(perm);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty authentication token.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.appUser = await syncAppUser(decoded);
    if (!req.appUser.active) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact the Super Administrator.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session.' });
  }
};

export const requireRoles = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.appUser.roleCode === 'super_admin' || allowedRoles.includes(req.appUser.roleCode)) {
      next();
      return;
    }
    res.status(403).json({ error: 'Access denied: Insufficient role privileges for this operation.' });
  };
};

export const canReadConfidentialMedical = (user: AppUser | undefined): boolean => {
  if (!user) return false;
  return (
    user.roleCode === 'super_admin' ||
    user.roleCode === 'medical_officer' ||
    user.permissions.includes('medical_findings:read')
  );
};

export const denyHospitalStaff = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (req.appUser?.roleCode === 'hospital_staff') {
    res.status(403).json({
      error: 'Access denied: Hospital Staff accounts are restricted to the Hospital Portal for their assigned hospital.',
    });
    return;
  }
  next();
};
