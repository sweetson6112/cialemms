import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull().unique(),
  headName: text('head_name'),
  description: text('description'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // super_admin, hr_admin, medical_officer, department_user, viewer
  name: text('name').notNull(),
  description: text('description'),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  roleId: integer('role_id')
    .references(() => roles.id)
    .notNull(),
  departmentId: integer('department_id').references(() => departments.id),
  hospitalId: integer('hospital_id').references(() => hospitals.id, { onDelete: 'set null' }),
  active: boolean('active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const financialYears = pgTable('financial_years', {
  id: serial('id').primaryKey(),
  label: text('label').notNull().unique(), // e.g., 2026–2027
  startDate: text('start_date').notNull(), // YYYY-MM-DD
  endDate: text('end_date').notNull(), // YYYY-MM-DD
  status: text('status').notNull().default('Active'), // Active, Open, Closed
  isDefault: boolean('is_default').notNull().default(false),
  remarks: text('remarks'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable(
  'employees',
  {
    id: serial('id').primaryKey(),
    employeeId: text('employee_id').notNull().unique(), // Staff Number (Unique)
    name: text('name').notNull(),
    designation: text('designation').notNull(),
    departmentId: integer('department_id')
      .references(() => departments.id)
      .notNull(),
    sectionUnit: text('section_unit'),
    dateOfBirth: text('date_of_birth'),
    dateOfJoining: text('date_of_joining'),
    gender: text('gender').notNull().default('Male'),
    mobile: text('mobile'),
    email: text('email'),
    address: text('address'),
    category: text('category').notNull().default('Regular'),
    status: text('status').notNull().default('Active'), // Active, Retired, Transferred, Resigned
    idNumber: text('id_number'),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_employees_dept').on(table.departmentId),
    index('idx_employees_status').on(table.status),
  ],
);

export const hospitals = pgTable(
  'hospitals',
  {
    id: serial('id').primaryKey(),
    hospitalCode: text('hospital_code').notNull().unique(), // Auto-generated HSP-001
    name: text('name').notNull(),
    address: text('address').notNull(),
    district: text('district').notNull(),
    state: text('state').notNull(),
    contactPerson: text('contact_person'),
    contactNumber: text('contact_number'),
    email: text('email'),
    registrationDetails: text('registration_details'),
    specialties: text('specialties'),
    category: text('category').notNull().default('Multi-Specialty'),
    bankDetails: text('bank_details'),
    remarks: text('remarks'),
    status: text('status').notNull().default('Active'), // Active, Inactive
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_hospitals_status').on(table.status)],
);

export const hospitalEmpanelments = pgTable(
  'hospital_empanelments',
  {
    id: serial('id').primaryKey(),
    financialYearId: integer('financial_year_id')
      .references(() => financialYears.id)
      .notNull(),
    hospitalId: integer('hospital_id')
      .references(() => hospitals.id)
      .notNull(),
    refNumber: text('ref_number').notNull(),
    approvalDate: text('approval_date'),
    effectiveFrom: text('effective_from').notNull(),
    validUpTo: text('valid_up_to').notNull(),
    approvedPackage: text('approved_package').notNull(),
    approvedRates: numeric('approved_rates', { precision: 12, scale: 2 }),
    authorizedContact: text('authorized_contact'),
    dailyCapacity: integer('daily_capacity').notNull().default(10),
    approvalStatus: text('approval_status').notNull().default('Pending'), // Pending, Approved, Rejected, Expired
    documentName: text('document_name'),
    documentMime: text('document_mime'),
    documentData: text('document_data'),
    remarks: text('remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uniq_empanelment_fy_hospital').on(table.financialYearId, table.hospitalId),
    index('idx_empanelment_fy').on(table.financialYearId),
  ],
);

export const medicalExaminationRequests = pgTable(
  'medical_examination_requests',
  {
    id: serial('id').primaryKey(),
    requestNumber: text('request_number').notNull().unique(),
    requestDate: text('request_date').notNull(),
    financialYearId: integer('financial_year_id')
      .references(() => financialYears.id)
      .notNull(),
    employeeDbId: integer('employee_db_id')
      .references(() => employees.id)
      .notNull(),
    requestedDate: text('requested_date').notNull(),
    preferredHospitalId: integer('preferred_hospital_id').references(() => hospitals.id),
    examType: text('exam_type').notNull(),
    purpose: text('purpose').notNull(),
    priority: text('priority').notNull().default('Routine'), // Routine, Urgent, Pre-Employment, Executive
    specialInstructions: text('special_instructions'),
    status: text('status').notNull().default('New Request'), // New Request, Under Verification, Approved, Awaiting Hospital Allocation, Scheduled, Rescheduled, Cancelled
    remarks: text('remarks'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_requests_fy').on(table.financialYearId),
    index('idx_requests_emp').on(table.employeeDbId),
    index('idx_requests_status').on(table.status),
  ],
);

export const hospitalAllocations = pgTable(
  'hospital_allocations',
  {
    id: serial('id').primaryKey(),
    allocationRef: text('allocation_ref').notNull().unique(), // e.g., CIAL/HR/MED/2026/101A
    financialYearId: integer('financial_year_id')
      .references(() => financialYears.id)
      .notNull(),
    requestId: integer('request_id')
      .references(() => medicalExaminationRequests.id)
      .notNull(),
    employeeDbId: integer('employee_db_id')
      .references(() => employees.id)
      .notNull(),
    hospitalId: integer('hospital_id')
      .references(() => hospitals.id)
      .notNull(),
    empanelmentId: integer('empanelment_id').references(() => hospitalEmpanelments.id),
    requestedDate: text('requested_date').notNull(),
    confirmedDate: text('confirmed_date'),
    examTime: text('exam_time').default('09:00 AM'),
    appointmentRef: text('appointment_ref'),
    allocationDate: text('allocation_date').notNull(),
    confirmationStatus: text('confirmation_status').notNull().default('Pending Confirmation'), // Pending Confirmation, Confirmed, Rescheduled, Cancelled
    examStatus: text('exam_status').notNull().default('Scheduled'),
    isActive: boolean('is_active').notNull().default(true),
    cancellationReason: text('cancellation_reason'),
    referralDate: text('referral_date'),
    signatoryName: text('signatory_name'),
    signatoryDesignation: text('signatory_designation'),
    modeOfSubmission: text('mode_of_submission').default('Hand-delivered by the employee upon reporting'),
    remarks: text('remarks'),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uniq_active_allocation_per_request')
      .on(table.requestId)
      .where(sql`${table.isActive} = true`),
    index('idx_allocations_fy').on(table.financialYearId),
    index('idx_allocations_hospital').on(table.hospitalId),
    index('idx_allocations_date').on(table.confirmedDate),
  ],
);

export const examinationSchedules = pgTable(
  'examination_schedules',
  {
    id: serial('id').primaryKey(),
    allocationId: integer('allocation_id')
      .references(() => hospitalAllocations.id)
      .notNull(),
    requestId: integer('request_id')
      .references(() => medicalExaminationRequests.id)
      .notNull(),
    financialYearId: integer('financial_year_id')
      .references(() => financialYears.id)
      .notNull(),
    employeeDbId: integer('employee_db_id')
      .references(() => employees.id)
      .notNull(),
    hospitalId: integer('hospital_id')
      .references(() => hospitals.id)
      .notNull(),
    scheduledDate: text('scheduled_date').notNull(),
    scheduledTime: text('scheduled_time'),
    previousDate: text('previous_date'),
    actionType: text('action_type').notNull(), // Scheduled, Confirmed, Rescheduled, Cancelled
    reason: text('reason'),
    changedByUserId: integer('changed_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_schedules_fy').on(table.financialYearId),
    index('idx_schedules_date').on(table.scheduledDate),
    index('idx_schedules_alloc').on(table.allocationId),
  ],
);

export const medicalExaminations = pgTable(
  'medical_examinations',
  {
    id: serial('id').primaryKey(),
    serialNo: integer('serial_no').notNull(),
    financialYearId: integer('financial_year_id')
      .references(() => financialYears.id)
      .notNull(),
    requestId: integer('request_id')
      .references(() => medicalExaminationRequests.id)
      .notNull(),
    allocationId: integer('allocation_id').references(() => hospitalAllocations.id),
    employeeDbId: integer('employee_db_id')
      .references(() => employees.id)
      .notNull(),
    hospitalId: integer('hospital_id')
      .references(() => hospitals.id)
      .notNull(),
    requestDate: text('request_date').notNull(),
    requestedDate: text('requested_date').notNull(),
    allocatedDate: text('allocated_date'),
    actualExamDate: text('actual_exam_date'),
    examType: text('exam_type').notNull(),
    completionStatus: text('completion_status').notNull().default('Scheduled'),
    reportSubmissionDate: text('report_submission_date'),
    reportRefNumber: text('report_ref_number'),
    reportStatus: text('report_status').notNull().default('Awaited'), // Not Due, Awaited, Received, Follow-up Required
    followUpRequired: boolean('follow_up_required').notNull().default(false),
    hospitalAcknowledgedAt: timestamp('hospital_acknowledged_at'),
    hospitalAcknowledgedBy: text('hospital_acknowledged_by'),
    hospitalAcknowledgementNote: text('hospital_acknowledgement_note'),
    clinicalRemarks: text('clinical_remarks'), // Confidential — medical/super_admin only
    adminRemarks: text('admin_remarks'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uniq_exam_fy_serial').on(table.financialYearId, table.serialNo),
    index('idx_exams_fy').on(table.financialYearId),
    index('idx_exams_emp').on(table.employeeDbId),
    index('idx_exams_status').on(table.completionStatus),
  ],
);

export const medicalReports = pgTable(
  'medical_reports',
  {
    id: serial('id').primaryKey(),
    financialYearId: integer('financial_year_id')
      .references(() => financialYears.id)
      .notNull(),
    examinationId: integer('examination_id')
      .references(() => medicalExaminations.id)
      .notNull(),
    requestId: integer('request_id')
      .references(() => medicalExaminationRequests.id)
      .notNull(),
    employeeDbId: integer('employee_db_id')
      .references(() => employees.id)
      .notNull(),
    hospitalId: integer('hospital_id')
      .references(() => hospitals.id)
      .notNull(),
    reportRefNumber: text('report_ref_number').notNull(),
    receiptDate: text('receipt_date').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull(),
    fitnessStatus: text('fitness_status').notNull().default('Pending Review'), // Fit, Fit with Remarks, Temporarily Unfit, Review Required, Pending Review
    summaryNote: text('summary_note'), // Confidential — medical/super_admin only
    uploadedByUserId: integer('uploaded_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reports_fy').on(table.financialYearId),
    index('idx_reports_exam').on(table.examinationId),
  ],
);

export const medicalReportFiles = pgTable('medical_report_files', {
  id: serial('id').primaryKey(),
  reportId: integer('report_id')
    .references(() => medicalReports.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fileData: text('file_data').notNull(), // Base64 encoded PDF/document content
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documentAccessLogs = pgTable(
  'document_access_logs',
  {
    id: serial('id').primaryKey(),
    reportId: integer('report_id')
      .references(() => medicalReports.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id),
    userEmail: text('user_email').notNull(),
    action: text('action').notNull(), // UPLOAD, VIEW, DOWNLOAD, DELETE
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_doc_access_report').on(table.reportId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    financialYearId: integer('financial_year_id').references(() => financialYears.id),
    type: text('type').notNull(), // new_request, allocation_confirmed, upcoming_exam, rescheduled, cancelled, empanelment_approved, exam_overdue, report_pending, empanelment_expiry, year_end_pending
    title: text('title').notNull(),
    message: text('message').notNull(),
    severity: text('severity').notNull().default('info'), // info, warning, critical
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    isRead: boolean('is_read').notNull().default(false),
    targetRole: text('target_role'),
    recipientEmails: jsonb('recipient_emails').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_read').on(table.isRead)],
);

export const notificationRecipients = pgTable(
  'notification_recipients',
  {
    id: serial('id').primaryKey(),
    recipientType: text('recipient_type').notNull().default('external'), // user, external
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    designation: text('designation'),
    departmentId: integer('department_id').references(() => departments.id, { onDelete: 'set null' }),
    alertTypes: jsonb('alert_types').$type<string[]>().notNull().default([]),
    channels: jsonb('channels').$type<string[]>().notNull().default(['in_app', 'email']),
    minSeverity: text('min_severity').notNull().default('info'), // info, warning, critical
    active: boolean('active').notNull().default(true),
    createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notif_recipients_active').on(table.active)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id),
    userEmail: text('user_email').notNull(),
    userRole: text('user_role').notNull(),
    action: text('action').notNull(), // CREATE, UPDATE, DELETE, STATUS_CHANGE, ALLOCATE, RESCHEDULE, CANCEL, UPLOAD, DOWNLOAD, BACKUP, RESTORE, EXPORT, ROLE_CHANGE
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    summary: text('summary').notNull(),
    oldValues: jsonb('old_values'),
    newValues: jsonb('new_values'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_entity').on(table.entityType),
    index('idx_audit_created').on(table.createdAt),
  ],
);

export const appSettings = pgTable('app_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
