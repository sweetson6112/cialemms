export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  roleId: number;
  roleCode: 'super_admin' | 'hr_admin' | 'medical_officer' | 'department_user' | 'viewer' | string;
  roleName: string;
  permissions: string[];
  departmentId: number | null;
  departmentName: string | null;
  hospitalId: number | null;
  hospitalName: string | null;
  active: boolean;
}

export interface FinancialYear {
  id: number;
  label: string;
  startDate: string;
  endDate: string;
  status: 'Active' | 'Open' | 'Closed' | string;
  isDefault: boolean;
  remarks?: string | null;
  approvedHospitalsCount?: number;
  totalEmpanelmentsCount?: number;
  examinationCount?: number;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  headName?: string | null;
  description?: string | null;
  active: boolean;
  employeeCount?: number;
}

export interface Employee {
  id: number;
  employeeId: string;
  name: string;
  designation: string;
  departmentId: number;
  departmentName: string;
  departmentCode?: string;
  sectionUnit?: string | null;
  dateOfBirth?: string | null;
  dateOfJoining?: string | null;
  gender: string;
  mobile?: string | null;
  email?: string | null;
  address?: string | null;
  category: string;
  status: string;
  idNumber?: string | null;
  remarks?: string | null;
}

export interface Hospital {
  id: number;
  hospitalCode: string;
  name: string;
  address: string;
  district: string;
  state: string;
  contactPerson?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  registrationDetails?: string | null;
  specialties?: string | null;
  category: string;
  bankDetails?: string | null;
  remarks?: string | null;
  status: string;
  totalExaminations?: number;
  empanelmentHistory?: Array<{
    financialYearLabel: string;
    approvalStatus: string;
    validUpTo: string;
  }>;
}

export interface HospitalEmpanelment {
  id: number;
  financialYearId: number;
  financialYearLabel: string;
  hospitalId: number;
  hospitalCode: string;
  hospitalName: string;
  hospitalAddress?: string;
  hospitalDistrict?: string;
  hospitalState?: string;
  hospitalStatus?: string;
  refNumber: string;
  approvalDate?: string | null;
  effectiveFrom: string;
  validUpTo: string;
  approvedPackage: string;
  approvedRates?: string | null;
  authorizedContact?: string | null;
  dailyCapacity: number;
  approvalStatus: string;
  documentName?: string | null;
  remarks?: string | null;
  daysToExpiry?: number;
  nearingExpiry?: boolean;
}

export interface ExaminationRequest {
  id: number;
  requestNumber: string;
  requestDate: string;
  financialYearId: number;
  financialYearLabel: string;
  employeeDbId: number;
  employeeId: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  requestedDate: string;
  preferredHospitalId?: number | null;
  preferredHospitalName?: string | null;
  examType: string;
  purpose: string;
  priority: string;
  specialInstructions?: string | null;
  status: string;
  remarks?: string | null;
  hasActiveAllocation?: boolean;
  activeAllocationRef?: string | null;
}

export interface HospitalAllocation {
  id: number;
  allocationRef: string;
  financialYearId: number;
  financialYearLabel: string;
  requestId: number;
  requestNumber: string;
  examType: string;
  purpose: string;
  employeeDbId: number;
  employeeId: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  hospitalId: number;
  hospitalName: string;
  hospitalAddress?: string;
  hospitalDistrict?: string;
  hospitalState?: string;
  requestedDate: string;
  confirmedDate: string | null;
  examTime: string | null;
  appointmentRef?: string | null;
  allocationDate: string;
  confirmationStatus: string;
  examStatus: string;
  isActive: boolean;
  cancellationReason?: string | null;
  referralDate?: string | null;
  signatoryName?: string | null;
  signatoryDesignation?: string | null;
  modeOfSubmission?: string | null;
  remarks?: string | null;
}

export interface ScheduleHistoryItem {
  id: number;
  allocationId: number;
  allocationRef: string;
  employeeId: string;
  employeeName: string;
  hospitalName: string;
  scheduledDate: string;
  scheduledTime?: string | null;
  previousDate?: string | null;
  actionType: string;
  reason?: string | null;
  createdAt: string;
}

export interface MedicalExamination {
  id: number;
  serialNo: number;
  financialYearId: number;
  financialYearLabel: string;
  requestId: number;
  requestNumber: string;
  allocationId?: number | null;
  allocationRef?: string | null;
  employeeDbId: number;
  employeeId: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  hospitalId: number;
  hospitalName: string;
  requestDate: string;
  requestedDate: string;
  allocatedDate?: string | null;
  actualExamDate?: string | null;
  examType: string;
  completionStatus: string;
  reportSubmissionDate?: string | null;
  reportRefNumber?: string | null;
  reportStatus: string;
  followUpRequired: boolean;
  hospitalAcknowledgedAt?: string | null;
  hospitalAcknowledgedBy?: string | null;
  hospitalAcknowledgementNote?: string | null;
  clinicalRemarks?: string | null;
  adminRemarks?: string | null;
}

export interface MedicalReportRecord {
  id: number;
  financialYearId: number;
  financialYearLabel: string;
  examinationId: number;
  employeeId: string;
  employeeName: string;
  departmentName: string;
  hospitalName: string;
  reportRefNumber: string;
  receiptDate: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fitnessStatus: string;
  summaryNote?: string | null;
  createdAt: string;
}

export const ALERT_TYPE_OPTIONS = [
  { key: 'new_request', label: 'New Exam Request' },
  { key: 'allocation_confirmed', label: 'Allocation Confirmed' },
  { key: 'visit_acknowledged', label: 'Hospital Visit Acknowledged' },
  { key: 'report_uploaded', label: 'Medical Report Attached' },
  { key: 'rescheduled', label: 'Exam Rescheduled' },
  { key: 'cancelled', label: 'Exam Cancelled' },
  { key: 'empanelment_approved', label: 'Empanelment Approved' },
  { key: 'empanelment_expiry', label: 'Empanelment Expiry' },
  { key: 'exam_overdue', label: 'Overdue Examination' },
  { key: 'report_pending', label: 'Pending Medical Report' },
] as const;

export type AlertTypeKey = (typeof ALERT_TYPE_OPTIONS)[number]['key'];

export interface NotificationRecipient {
  id: number;
  recipientType: 'user' | 'external' | string;
  userId: number | null;
  name: string;
  email: string;
  designation?: string | null;
  departmentId: number | null;
  departmentName?: string | null;
  alertTypes: string[];
  channels: string[];
  minSeverity: 'info' | 'warning' | 'critical' | string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | string;
  entityType?: string | null;
  entityId?: number | null;
  isRead: boolean;
  recipientEmails?: string[];
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  userEmail: string;
  userRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  createdAt: string;
}

export type ModuleKey =
  | 'dashboard'
  | 'employees'
  | 'hospitals'
  | 'empanelments'
  | 'requests'
  | 'allocations'
  | 'examinations'
  | 'reports'
  | 'registers'
  | 'analytics'
  | 'financial-years'
  | 'users'
  | 'notifications'
  | 'hospital-portal'
  | 'audit'
  | 'settings';
