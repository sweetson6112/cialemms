import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, notificationRecipients, notifications } from '../db/schema.ts';
import type { AppUser } from '../middleware/auth.ts';

const SEVERITY_RANK: Record<string, number> = {
  info: 0,
  warning: 1,
  critical: 2,
};

export async function logAudit(params: {
  user?: AppUser;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  summary: string;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      userId: params.user?.id ?? null,
      userEmail: params.user?.email ?? 'system@cial.aero',
      userRole: params.user?.roleCode ?? 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId != null ? String(params.entityId) : null,
      summary: params.summary,
      oldValues: params.oldValues ?? null,
      newValues: params.newValues ?? null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function createNotification(params: {
  financialYearId?: number | null;
  type: string;
  title: string;
  message: string;
  severity?: 'info' | 'warning' | 'critical';
  entityType?: string;
  entityId?: number;
  targetRole?: string;
}) {
  try {
    const severity = params.severity ?? 'info';
    const eventRank = SEVERITY_RANK[severity] ?? 0;

    // Resolve active recipients subscribed to this alert type and severity level
    const activeRecipients = await db
      .select({
        email: notificationRecipients.email,
        alertTypes: notificationRecipients.alertTypes,
        minSeverity: notificationRecipients.minSeverity,
      })
      .from(notificationRecipients)
      .where(eq(notificationRecipients.active, true));

    const matchedEmails = Array.from(
      new Set(
        activeRecipients
          .filter((r) => {
            const types = Array.isArray(r.alertTypes) ? r.alertTypes : [];
            const minRank = SEVERITY_RANK[r.minSeverity] ?? 0;
            return types.includes(params.type) && eventRank >= minRank;
          })
          .map((r) => r.email.trim().toLowerCase()),
      ),
    );

    await db.insert(notifications).values({
      financialYearId: params.financialYearId ?? null,
      type: params.type,
      title: params.title,
      message: params.message,
      severity,
      entityType: params.entityType ?? null,
      entityId: params.entityId ?? null,
      targetRole: params.targetRole ?? null,
      recipientEmails: matchedEmails,
    });
  } catch (err) {
    console.error('Notification write failed:', err);
  }
}

export function sanitizeDbError(err: unknown, fallback = 'Database operation failed.'): { status: number; message: string } {
  const pgErr = err as { code?: string; cause?: { code?: string; constraint?: string }; constraint?: string; message?: string };
  const code = pgErr?.code ?? pgErr?.cause?.code;
  const constraint = pgErr?.constraint ?? pgErr?.cause?.constraint ?? '';

  if (code === '23505') {
    if (constraint.includes('notification_recipients_email')) return { status: 409, message: 'This email address is already configured as an alert recipient.' };
    if (constraint.includes('employee_id')) return { status: 409, message: 'An employee with this Employee ID already exists.' };
    if (constraint.includes('uniq_empanelment_fy_hospital')) return { status: 409, message: 'This hospital already has an empanelment record for the selected financial year.' };
    if (constraint.includes('uniq_active_allocation_per_request')) return { status: 409, message: 'An active hospital allocation already exists for this request.' };
    if (constraint.includes('request_number')) return { status: 409, message: 'Duplicate request number detected. Please retry.' };
    if (constraint.includes('allocation_ref')) return { status: 409, message: 'An allocation with this reference number already exists.' };
    if (constraint.includes('label')) return { status: 409, message: 'A financial year with this label already exists.' };
    return { status: 409, message: 'A duplicate record already exists.' };
  }
  if (code === '23503') {
    return { status: 400, message: 'Referenced record not found or cannot be deleted while linked to other records.' };
  }
  if (code === '22P02') {
    return { status: 400, message: 'Invalid data format supplied.' };
  }
  console.error('Unhandled DB error:', err);
  return { status: 500, message: fallback };
}

export function createMinimalSamplePdfBase64(title: string, lines: string[]): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const textOps: string[] = [
    'BT',
    '/F1 14 Tf',
    '50 760 Td',
    `(${esc(title)}) Tj`,
    '/F1 10 Tf',
    '0 -24 Td',
  ];
  for (const line of lines) {
    textOps.push(`(${esc(line)}) Tj`);
    textOps.push('0 -16 Td');
  }
  textOps.push('ET');
  const stream = textOps.join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj + '\n';
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}
