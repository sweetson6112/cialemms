import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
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
  notifications,
  roles,
} from './schema.ts';
import { createMinimalSamplePdfBase64 } from '../lib/audit.ts';

export async function seedDatabase(): Promise<{ seeded: boolean; message: string }> {
  // Check if roles exist; always ensure roles & settings exist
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
        'dashboard:read', 'employees:read', 'employees:write', 'hospitals:read', 'hospitals:write',
        'empanelments:read', 'empanelments:write', 'requests:read', 'requests:write',
        'allocations:read', 'allocations:write', 'examinations:read', 'examinations:write',
        'reports_meta:read', 'registers:read', 'analytics:read', 'notifications:read', 'notifications:write', 'referral:read',
      ],
    },
    {
      code: 'medical_officer',
      name: 'Medical Section Officer',
      description: 'View schedules, update examination completion, upload and manage confidential medical reports, and monitor pending exams.',
      permissions: [
        'dashboard:read', 'employees:read', 'hospitals:read', 'empanelments:read', 'requests:read',
        'allocations:read', 'examinations:read', 'examinations:write',
        'medical_reports:read', 'medical_reports:write', 'medical_findings:read',
        'registers:read', 'analytics:read', 'notifications:read', 'notifications:write', 'referral:read',
      ],
    },
    {
      code: 'department_user',
      name: 'Department User',
      description: 'View employees belonging to their department, submit examination requests, and track request status.',
      permissions: [
        'dashboard:read', 'employees:read_dept', 'hospitals:read',
        'requests:read_dept', 'requests:write_dept', 'examinations:read_dept', 'notifications:read',
      ],
    },
    {
      code: 'hospital_staff',
      name: 'Hospital Staff / Coordinator',
      description: 'Scoped to an assigned empaneled hospital. Acknowledge employee visits/examinations and attach PDF examination reports for their hospital only.',
      permissions: [
        'hospital_portal:access', 'examinations:acknowledge_hospital', 'medical_reports:upload_hospital',
      ],
    },
    {
      code: 'viewer',
      name: 'Management / Viewer',
      description: 'Read-only access to dashboards, registers, and authorized non-confidential reports.',
      permissions: [
        'dashboard:read', 'employees:read', 'hospitals:read', 'empanelments:read',
        'requests:read', 'allocations:read', 'examinations:read',
        'registers:read', 'analytics:read', 'notifications:read', 'referral:read',
      ],
    },
  ];

  for (const r of defaultRoles) {
    await db.insert(roles).values(r).onConflictDoNothing({ target: roles.code });
  }

  const defaultSettings = [
    { key: 'org_name', value: 'COCHIN INTERNATIONAL AIRPORT LIMITED (CIAL)' },
    { key: 'org_short_name', value: 'CIAL' },
    { key: 'org_department', value: 'Human Resources & Administration Department' },
    { key: 'org_address', value: 'Kochi Airport P.O., Nedumbassery, Ernakulam – 683111, Kerala' },
    { key: 'referral_signatory_name', value: 'Lija William' },
    { key: 'referral_signatory_designation', value: 'Superintendent – HR & Admin Department' },
    { key: 'session_timeout_minutes', value: '30' },
    { key: 'empanelment_expiry_alert_days', value: '45' },
    { key: 'default_daily_capacity', value: '10' },
  ];

  for (const s of defaultSettings) {
    await db.insert(appSettings).values(s).onConflictDoNothing({ target: appSettings.key });
  }

  // Only seed sample domain data if employees table is empty
  const existingEmpCount = await db.select({ count: sql<number>`count(*)::int` }).from(employees);
  if ((existingEmpCount[0]?.count ?? 0) > 0) {
    return { seeded: false, message: 'Sample data already exists. Roles and settings verified.' };
  }

  // 1. Departments
  const deptSeed = [
    { code: 'FIN', name: 'Finance Department', headName: 'Saji George', description: 'Corporate finance, accounts, audit, and treasury operations' },
    { code: 'HR', name: 'HR & Administration', headName: 'Lija William', description: 'Human resources, employee welfare, and medical coordination' },
    { code: 'OPS', name: 'Airport Operations', headName: 'Arun Menon', description: 'Terminal operations, airside management, and ramp coordination' },
    { code: 'ENG', name: 'Engineering & Maintenance', headName: 'Rajesh Nair', description: 'Electrical, civil, HVAC, and airfield lighting systems' },
    { code: 'SEC', name: 'Aviation Security', headName: 'Manoj Krishnan', description: 'Terminal and airside aviation security compliance' },
    { code: 'FIRE', name: 'Fire & Rescue Services', headName: 'Vinod Kumar', description: 'ARFF emergency response and safety readiness' },
    { code: 'IT', name: 'Information Technology', headName: 'Deepa Thomas', description: 'Airport IT infrastructure, AODB, and cybersecurity' },
  ];
  await db.insert(departments).values(deptSeed).onConflictDoNothing();
  const deptRows = await db.select().from(departments);
  const deptMap = new Map(deptRows.map((d) => [d.code, d.id]));

  // 2. Financial Years
  const fySeed = [
    { label: '2024–2025', startDate: '2024-04-01', endDate: '2025-03-31', status: 'Closed', isDefault: false, remarks: 'Historical closed financial year.' },
    { label: '2025–2026', startDate: '2025-04-01', endDate: '2026-03-31', status: 'Closed', isDefault: false, remarks: 'Prior financial year closed after audit.' },
    { label: '2026–2027', startDate: '2026-04-01', endDate: '2027-03-31', status: 'Active', isDefault: true, remarks: 'Current active medical examination year.' },
    { label: '2027–2028', startDate: '2027-04-01', endDate: '2028-03-31', status: 'Open', isDefault: false, remarks: 'Upcoming year. Empanelments must be freshly approved.' },
  ];
  await db.insert(financialYears).values(fySeed).onConflictDoNothing();
  const fyRows = await db.select().from(financialYears);
  const fyMap = new Map(fyRows.map((f) => [f.label, f.id]));
  const fy24 = fyMap.get('2024–2025')!;
  const fy25 = fyMap.get('2025–2026')!;
  const fy26 = fyMap.get('2026–2027')!;

  // 3. Employees (Starting with Mr. Pran Pillai, Emp No. 1 from the attached CIAL sample referral letter!)
  const empSeed = [
    { employeeId: '1', name: 'Mr. Pran Pillai', designation: 'Jr Manager', departmentId: deptMap.get('FIN')!, sectionUnit: 'Accounts & Payroll', dateOfBirth: '1988-05-14', dateOfJoining: '2016-07-01', gender: 'Male', mobile: '9847011201', email: 'pran.pillai@cial.aero', address: 'Aluva, Ernakulam, Kerala – 683101', category: 'Executive', status: 'Active', idNumber: 'CIAL-ID-0001', remarks: 'Eligible for annual executive periodic health checkup.' },
    { employeeId: '102', name: 'Ms. Anjali Menon', designation: 'Senior Officer', departmentId: deptMap.get('HR')!, sectionUnit: 'Employee Welfare', dateOfBirth: '1991-09-22', dateOfJoining: '2018-03-15', gender: 'Female', mobile: '9847011202', email: 'anjali.menon@cial.aero', address: 'Edappally, Kochi – 682024', category: 'Executive', status: 'Active', idNumber: 'CIAL-ID-0102' },
    { employeeId: '103', name: 'Mr. Sreeraj Nair', designation: 'Duty Terminal Manager', departmentId: deptMap.get('OPS')!, sectionUnit: 'Terminal 3', dateOfBirth: '1982-11-03', dateOfJoining: '2011-08-01', gender: 'Male', mobile: '9847011203', email: 'sreeraj.nair@cial.aero', address: 'Angamaly, Ernakulam – 683572', category: 'Executive', status: 'Active', idNumber: 'CIAL-ID-0103' },
    { employeeId: '104', name: 'Mr. Joseph Mathew', designation: 'Assistant Manager', departmentId: deptMap.get('ENG')!, sectionUnit: 'Electrical Airside', dateOfBirth: '1985-02-19', dateOfJoining: '2014-01-10', gender: 'Male', mobile: '9847011204', email: 'joseph.mathew@cial.aero', address: 'Kalady, Ernakulam – 683574', category: 'Technical', status: 'Active', idNumber: 'CIAL-ID-0104' },
    { employeeId: '105', name: 'Ms. Kavitha Varma', designation: 'IT Systems Analyst', departmentId: deptMap.get('IT')!, sectionUnit: 'AODB Support', dateOfBirth: '1993-07-08', dateOfJoining: '2020-02-01', gender: 'Female', mobile: '9847011205', email: 'kavitha.varma@cial.aero', address: 'Kakkanad, Kochi – 682030', category: 'Executive', status: 'Active', idNumber: 'CIAL-ID-0105' },
    { employeeId: '106', name: 'Mr. Biju Sebastian', designation: 'Senior Fire Officer', departmentId: deptMap.get('FIRE')!, sectionUnit: 'ARFF Station 1', dateOfBirth: '1980-04-28', dateOfJoining: '2008-06-12', gender: 'Male', mobile: '9847011206', email: 'biju.sebastian@cial.aero', address: 'Nedumbassery, Ernakulam – 683111', category: 'Operational', status: 'Active', idNumber: 'CIAL-ID-0106', remarks: 'Mandatory annual fitness certificate for ARFF duties.' },
    { employeeId: '107', name: 'Mr. Harikrishnan R', designation: 'Security Supervisor', departmentId: deptMap.get('SEC')!, sectionUnit: 'International Departure', dateOfBirth: '1987-12-11', dateOfJoining: '2015-09-01', gender: 'Male', mobile: '9847011207', email: 'harikrishnan.r@cial.aero', address: 'Perumbavoor, Ernakulam – 683542', category: 'Operational', status: 'Active', idNumber: 'CIAL-ID-0107' },
    { employeeId: '108', name: 'Ms. Divya Sreedhar', designation: 'Accounts Executive', departmentId: deptMap.get('FIN')!, sectionUnit: 'Revenue Audit', dateOfBirth: '1994-03-17', dateOfJoining: '2021-05-03', gender: 'Female', mobile: '9847011208', email: 'divya.sreedhar@cial.aero', address: 'Palarivattom, Kochi – 682025', category: 'Regular', status: 'Active', idNumber: 'CIAL-ID-0108' },
    { employeeId: '109', name: 'Mr. Abdul Rahman', designation: 'Airside Coordinator', departmentId: deptMap.get('OPS')!, sectionUnit: 'Apron Control', dateOfBirth: '1986-08-30', dateOfJoining: '2013-11-20', gender: 'Male', mobile: '9847011209', email: 'abdul.rahman@cial.aero', address: 'Aluva East, Ernakulam – 683102', category: 'Operational', status: 'Active', idNumber: 'CIAL-ID-0109' },
    { employeeId: '110', name: 'Ms. Meera Krishnan', designation: 'Civil Engineer', departmentId: deptMap.get('ENG')!, sectionUnit: 'Runway & Apron', dateOfBirth: '1990-01-25', dateOfJoining: '2017-04-01', gender: 'Female', mobile: '9847011210', email: 'meera.krishnan@cial.aero', address: 'Vytilla, Kochi – 682019', category: 'Technical', status: 'Active', idNumber: 'CIAL-ID-0110' },
    { employeeId: '111', name: 'Mr. Nithin Raj', designation: 'Fire Technician', departmentId: deptMap.get('FIRE')!, sectionUnit: 'ARFF Station 2', dateOfBirth: '1992-10-05', dateOfJoining: '2019-07-15', gender: 'Male', mobile: '9847011211', email: 'nithin.raj@cial.aero', address: 'Athani, Ernakulam – 683585', category: 'Operational', status: 'Active', idNumber: 'CIAL-ID-0111' },
    { employeeId: '112', name: 'Ms. Lakshmi Priya', designation: 'HR Executive', departmentId: deptMap.get('HR')!, sectionUnit: 'Recruitment & Records', dateOfBirth: '1995-06-12', dateOfJoining: '2022-01-05', gender: 'Female', mobile: '9847011212', email: 'lakshmi.priya@cial.aero', address: 'Kalamassery, Kochi – 683104', category: 'Regular', status: 'Active', idNumber: 'CIAL-ID-0112' },
    { employeeId: '113', name: 'Mr. Pradeep Kumar', designation: 'Network Engineer', departmentId: deptMap.get('IT')!, sectionUnit: 'Cybersecurity', dateOfBirth: '1989-04-02', dateOfJoining: '2016-10-18', gender: 'Male', mobile: '9847011213', email: 'pradeep.kumar@cial.aero', address: 'Tripunithura, Kochi – 682301', category: 'Technical', status: 'Active', idNumber: 'CIAL-ID-0113' },
    { employeeId: '114', name: 'Mr. George Varghese', designation: 'Deputy Manager (Retired)', departmentId: deptMap.get('OPS')!, sectionUnit: 'Terminal 1', dateOfBirth: '1964-08-10', dateOfJoining: '1999-05-01', gender: 'Male', mobile: '9847011214', email: 'george.v@cial.aero', address: 'Thrikkakara, Kochi – 682021', category: 'Executive', status: 'Retired', idNumber: 'CIAL-ID-0114', remarks: 'Retired March 2026. Historical medical records preserved.' },
    { employeeId: '115', name: 'Ms. Reshma Jose', designation: 'Security Officer', departmentId: deptMap.get('SEC')!, sectionUnit: 'Cargo Terminal', dateOfBirth: '1992-02-14', dateOfJoining: '2019-11-01', gender: 'Female', mobile: '9847011215', email: 'reshma.jose@cial.aero', address: 'Chalakudy, Thrissur – 680307', category: 'Operational', status: 'Active', idNumber: 'CIAL-ID-0115' },
  ];
  await db.insert(employees).values(empSeed).onConflictDoNothing();
  const empRows = await db.select().from(employees);
  const empMap = new Map(empRows.map((e) => [e.employeeId, e.id]));

  // 4. Hospitals (Starting with Rajagiri Hospital from the attached CIAL sample referral letter!)
  const hospSeed = [
    {
      hospitalCode: 'HSP-001',
      name: 'Rajagiri Hospital',
      address: 'Chunangamvely, Aluva, Kochi – 683112',
      district: 'Ernakulam',
      state: 'Kerala',
      contactPerson: 'Dr. Ramesh Kurian',
      contactNumber: '0484-2905000',
      email: 'corporate@rajagirihospital.com',
      registrationDetails: 'KL/ERN/NABH/2024/0142',
      specialties: 'Executive Health Checkup, Cardiology, Pulmonology, Ophthalmology, Audiometry, Occupational Health',
      category: 'Multi-Specialty (NABH)',
      bankDetails: 'Federal Bank, Aluva Branch, IFSC FDRL0001024',
      status: 'Active',
      remarks: 'Primary corporate tie-up hospital nearest to CIAL Nedumbassery.',
    },
    {
      hospitalCode: 'HSP-002',
      name: 'Aster Medcity',
      address: 'Kuttisahib Road, Cheranelloor, South Chittoor, Kochi – 682027',
      district: 'Ernakulam',
      state: 'Kerala',
      contactPerson: 'Ms. Smitha Menon',
      contactNumber: '0484-6699999',
      email: 'corpdesk@astermedcity.com',
      registrationDetails: 'KL/ERN/JCI/2023/0881',
      specialties: 'Comprehensive Health Checkup, Cardiac Screening, ENT, Neurology, Radiology, Pathology',
      category: 'Quaternary Care (JCI & NABH)',
      bankDetails: 'HDFC Bank, MG Road Kochi, IFSC HDFC0000024',
      status: 'Active',
    },
    {
      hospitalCode: 'HSP-003',
      name: 'Amrita Institute of Medical Sciences',
      address: 'AIMS Ponekkara P.O., Edappally, Kochi – 682041',
      district: 'Ernakulam',
      state: 'Kerala',
      contactPerson: 'Dr. Arvind S',
      contactNumber: '0484-2851234',
      email: 'executivehealth@aims.amrita.edu',
      registrationDetails: 'KL/ERN/NABH/2024/0099',
      specialties: 'Occupational Medicine, Pulmonary Function, Stress Test, Vision & Hearing Assessment',
      category: 'Teaching Multi-Specialty',
      bankDetails: 'Dhanalaxmi Bank, Edappally, IFSC DLXB0000112',
      status: 'Active',
    },
    {
      hospitalCode: 'HSP-004',
      name: 'Little Flower Hospital & Research Centre',
      address: 'M.C. Road, Angamaly, Ernakulam – 683572',
      district: 'Ernakulam',
      state: 'Kerala',
      contactPerson: 'Mr. Shaji Paul',
      contactNumber: '0484-2452546',
      email: 'healthcheck@lfhospital.org',
      registrationDetails: 'KL/ERN/NABH/2023/0419',
      specialties: 'Periodic Medical Examination, General Medicine, Ophthalmology, Orthopedics, Diagnostics',
      category: 'Multi-Specialty',
      bankDetails: 'South Indian Bank, Angamaly, IFSC SIBL0000084',
      status: 'Active',
      remarks: 'Convenient for Angamaly & Nedumbassery operational staff.',
    },
    {
      hospitalCode: 'HSP-005',
      name: 'VPS Lakeshore Hospital',
      address: 'NH-66 Bypass, Nettoor, Maradu, Kochi – 682040',
      district: 'Ernakulam',
      state: 'Kerala',
      contactPerson: 'Ms. Priya Nair',
      contactNumber: '0484-2701032',
      email: 'corporate@vpslakeshorehospital.com',
      registrationDetails: 'KL/ERN/NABH/2024/0515',
      specialties: 'Executive Wellness, Gastroenterology, Cardiology, Diagnostic Imaging',
      category: 'Super Specialty',
      bankDetails: 'ICICI Bank, Vytilla, IFSC ICIC0000512',
      status: 'Active',
      remarks: 'Empanelment renewal pending committee sign-off for FY 2026–2027.',
    },
  ];
  await db.insert(hospitals).values(hospSeed).onConflictDoNothing();
  const hospRows = await db.select().from(hospitals);
  const hospMap = new Map(hospRows.map((h) => [h.hospitalCode, h.id]));

  // 5. Year-wise Hospital Empanelments (2024–2025, 2025–2026, 2026–2027; NONE for 2027–2028)
  const empnSeed = [
    // FY 2024–2025
    { financialYearId: fy24, hospitalId: hospMap.get('HSP-001')!, refNumber: 'CIAL/HR/EMP/2024/001', approvalDate: '2024-03-20', effectiveFrom: '2024-04-01', validUpTo: '2025-03-31', approvedPackage: 'Annual Periodic Health Checkup — Standard & Executive', approvedRates: '4200.00', authorizedContact: 'Dr. Ramesh Kurian', dailyCapacity: 12, approvalStatus: 'Expired' },
    { financialYearId: fy24, hospitalId: hospMap.get('HSP-002')!, refNumber: 'CIAL/HR/EMP/2024/002', approvalDate: '2024-03-22', effectiveFrom: '2024-04-01', validUpTo: '2025-03-31', approvedPackage: 'Comprehensive Executive Wellness Package', approvedRates: '5500.00', authorizedContact: 'Ms. Smitha Menon', dailyCapacity: 10, approvalStatus: 'Expired' },
    { financialYearId: fy24, hospitalId: hospMap.get('HSP-004')!, refNumber: 'CIAL/HR/EMP/2024/003', approvalDate: '2024-03-28', effectiveFrom: '2024-04-01', validUpTo: '2025-03-31', approvedPackage: 'Operational Staff Fitness Package', approvedRates: '2800.00', authorizedContact: 'Mr. Shaji Paul', dailyCapacity: 15, approvalStatus: 'Expired' },

    // FY 2025–2026
    { financialYearId: fy25, hospitalId: hospMap.get('HSP-001')!, refNumber: 'CIAL/HR/EMP/2025/001', approvalDate: '2025-03-18', effectiveFrom: '2025-04-01', validUpTo: '2026-03-31', approvedPackage: 'Annual Periodic Health Checkup — Standard & Executive', approvedRates: '4500.00', authorizedContact: 'Dr. Ramesh Kurian', dailyCapacity: 12, approvalStatus: 'Expired' },
    { financialYearId: fy25, hospitalId: hospMap.get('HSP-002')!, refNumber: 'CIAL/HR/EMP/2025/002', approvalDate: '2025-03-20', effectiveFrom: '2025-04-01', validUpTo: '2026-03-31', approvedPackage: 'Comprehensive Executive Wellness Package', approvedRates: '5900.00', authorizedContact: 'Ms. Smitha Menon', dailyCapacity: 10, approvalStatus: 'Expired' },
    { financialYearId: fy25, hospitalId: hospMap.get('HSP-003')!, refNumber: 'CIAL/HR/EMP/2025/003', approvalDate: '2025-03-25', effectiveFrom: '2025-04-01', validUpTo: '2026-03-31', approvedPackage: 'Occupational & ARFF Fitness Assessment', approvedRates: '4800.00', authorizedContact: 'Dr. Arvind S', dailyCapacity: 8, approvalStatus: 'Expired' },
    { financialYearId: fy25, hospitalId: hospMap.get('HSP-004')!, refNumber: 'CIAL/HR/EMP/2025/004', approvalDate: '2025-03-27', effectiveFrom: '2025-04-01', validUpTo: '2026-03-31', approvedPackage: 'Operational Staff Fitness Package', approvedRates: '3000.00', authorizedContact: 'Mr. Shaji Paul', dailyCapacity: 15, approvalStatus: 'Expired' },

    // FY 2026–2027 (Active Year — 4 Approved, 1 Pending!)
    { financialYearId: fy26, hospitalId: hospMap.get('HSP-001')!, refNumber: 'CIAL/HR/EMP/2026/001', approvalDate: '2026-03-19', effectiveFrom: '2026-04-01', validUpTo: '2027-03-31', approvedPackage: 'Annual Periodic Health Checkup / Fitness Examination', approvedRates: '4800.00', authorizedContact: 'Dr. Ramesh Kurian', dailyCapacity: 12, approvalStatus: 'Approved', remarks: 'Approved for all CIAL staff categories including Executive & Finance.' },
    { financialYearId: fy26, hospitalId: hospMap.get('HSP-002')!, refNumber: 'CIAL/HR/EMP/2026/002', approvalDate: '2026-03-21', effectiveFrom: '2026-04-01', validUpTo: '2027-03-31', approvedPackage: 'Comprehensive Executive Wellness & Cardiac Screening', approvedRates: '6200.00', authorizedContact: 'Ms. Smitha Menon', dailyCapacity: 10, approvalStatus: 'Approved' },
    { financialYearId: fy26, hospitalId: hospMap.get('HSP-003')!, refNumber: 'CIAL/HR/EMP/2026/003', approvalDate: '2026-03-24', effectiveFrom: '2026-04-01', validUpTo: '2027-03-31', approvedPackage: 'ARFF & Operational Medical Fitness Examination', approvedRates: '5100.00', authorizedContact: 'Dr. Arvind S', dailyCapacity: 8, approvalStatus: 'Approved' },
    { financialYearId: fy26, hospitalId: hospMap.get('HSP-004')!, refNumber: 'CIAL/HR/EMP/2026/004', approvalDate: '2026-03-28', effectiveFrom: '2026-04-01', validUpTo: '2027-01-15', approvedPackage: 'Periodic General Health & Vision Examination', approvedRates: '3200.00', authorizedContact: 'Mr. Shaji Paul', dailyCapacity: 15, approvalStatus: 'Approved', remarks: 'Mid-year contract — nearing expiry. Renewal proposal under review.' },
    { financialYearId: fy26, hospitalId: hospMap.get('HSP-005')!, refNumber: 'CIAL/HR/EMP/2026/005', approvalDate: null, effectiveFrom: '2026-12-01', validUpTo: '2027-03-31', approvedPackage: 'Executive Diagnostic Package', approvedRates: '5750.00', authorizedContact: 'Ms. Priya Nair', dailyCapacity: 8, approvalStatus: 'Pending', remarks: 'Awaiting Medical Committee approval; cannot be allocated yet.' },
  ];
  await db.insert(hospitalEmpanelments).values(empnSeed).onConflictDoNothing();
  const empnRows = await db.select().from(hospitalEmpanelments);
  const empnId = (fyId: number, hospCode: string) => {
    const hId = hospMap.get(hospCode);
    return empnRows.find((e) => e.financialYearId === fyId && e.hospitalId === hId)?.id ?? null;
  };

  // Helper to insert a full request + allocation + schedule + exam cycle
  const insertHistoricalCycle = async (cfg: {
    fyId: number;
    yearPrefix: string;
    serialNo: number;
    empNo: string;
    hospCode: string;
    requestDate: string;
    requestedDate: string;
    confirmedDate: string | null;
    actualExamDate: string | null;
    examType: string;
    purpose: string;
    priority: string;
    reqStatus: string;
    allocRef: string;
    confStatus: string;
    examStatus: string;
    reportStatus: string;
    reportSubDate?: string | null;
    reportRef?: string | null;
    followUp?: boolean;
    clinicalRemarks?: string | null;
    adminRemarks?: string | null;
    rescheduledFrom?: string | null;
    cancelReason?: string | null;
    referralDate?: string;
    addSampleReport?: boolean;
    fitnessStatus?: string;
  }) => {
    const eId = empMap.get(cfg.empNo)!;
    const hId = hospMap.get(cfg.hospCode)!;
    const reqNum = `REQ-${cfg.yearPrefix}-${String(cfg.serialNo).padStart(4, '0')}`;

    const [reqRow] = await db
      .insert(medicalExaminationRequests)
      .values({
        requestNumber: reqNum,
        requestDate: cfg.requestDate,
        financialYearId: cfg.fyId,
        employeeDbId: eId,
        requestedDate: cfg.requestedDate,
        preferredHospitalId: hId,
        examType: cfg.examType,
        purpose: cfg.purpose,
        priority: cfg.priority,
        status: cfg.reqStatus,
        remarks: cfg.adminRemarks ?? null,
      })
      .returning();

    let allocRow: typeof hospitalAllocations.$inferSelect | null = null;
    if (cfg.reqStatus !== 'New Request' && cfg.reqStatus !== 'Under Verification' && cfg.reqStatus !== 'Awaiting Hospital Allocation') {
      const [insertedAlloc] = await db
        .insert(hospitalAllocations)
        .values({
          allocationRef: cfg.allocRef,
          financialYearId: cfg.fyId,
          requestId: reqRow.id,
          employeeDbId: eId,
          hospitalId: hId,
          empanelmentId: empnId(cfg.fyId, cfg.hospCode),
          requestedDate: cfg.requestedDate,
          confirmedDate: cfg.confirmedDate,
          examTime: '09:00 AM',
          appointmentRef: cfg.confStatus === 'Confirmed' ? `APT-${cfg.yearPrefix}-${cfg.serialNo}` : null,
          allocationDate: cfg.referralDate ?? cfg.requestDate,
          confirmationStatus: cfg.confStatus,
          examStatus: cfg.examStatus,
          isActive: cfg.confStatus !== 'Cancelled',
          cancellationReason: cfg.cancelReason ?? null,
          referralDate: cfg.referralDate ?? cfg.requestDate,
          signatoryName: 'Lija William',
          signatoryDesignation: 'Superintendent – HR & Admin Department',
          modeOfSubmission: 'Hand-delivered by the employee upon reporting',
          remarks: cfg.adminRemarks ?? null,
        })
        .returning();
      allocRow = insertedAlloc;

      if (cfg.rescheduledFrom) {
        await db.insert(examinationSchedules).values({
          allocationId: allocRow.id,
          requestId: reqRow.id,
          financialYearId: cfg.fyId,
          employeeDbId: eId,
          hospitalId: hId,
          scheduledDate: cfg.rescheduledFrom,
          scheduledTime: '09:00 AM',
          previousDate: null,
          actionType: 'Scheduled',
          reason: 'Initial hospital slot allocation',
        });
        await db.insert(examinationSchedules).values({
          allocationId: allocRow.id,
          requestId: reqRow.id,
          financialYearId: cfg.fyId,
          employeeDbId: eId,
          hospitalId: hId,
          scheduledDate: cfg.confirmedDate ?? cfg.requestedDate,
          scheduledTime: '10:30 AM',
          previousDate: cfg.rescheduledFrom,
          actionType: 'Rescheduled',
          reason: 'Adjusted due to shift roster duties',
        });
      } else {
        await db.insert(examinationSchedules).values({
          allocationId: allocRow.id,
          requestId: reqRow.id,
          financialYearId: cfg.fyId,
          employeeDbId: eId,
          hospitalId: hId,
          scheduledDate: cfg.confirmedDate ?? cfg.requestedDate,
          scheduledTime: '09:00 AM',
          previousDate: null,
          actionType: cfg.confStatus === 'Cancelled' ? 'Cancelled' : cfg.confStatus === 'Confirmed' ? 'Confirmed' : 'Scheduled',
          reason: cfg.cancelReason ?? 'Corporate medical tie-up scheduling',
        });
      }
    }

    const [examRow] = await db
      .insert(medicalExaminations)
      .values({
        serialNo: cfg.serialNo,
        financialYearId: cfg.fyId,
        requestId: reqRow.id,
        allocationId: allocRow?.id ?? null,
        employeeDbId: eId,
        hospitalId: hId,
        requestDate: cfg.requestDate,
        requestedDate: cfg.requestedDate,
        allocatedDate: cfg.confirmedDate ?? null,
        actualExamDate: cfg.actualExamDate,
        examType: cfg.examType,
        completionStatus: cfg.examStatus,
        reportSubmissionDate: cfg.reportSubDate ?? null,
        reportRefNumber: cfg.reportRef ?? null,
        reportStatus: cfg.reportStatus,
        followUpRequired: cfg.followUp ?? false,
        clinicalRemarks: cfg.clinicalRemarks ?? null,
        adminRemarks: cfg.adminRemarks ?? null,
      })
      .returning();

    if (cfg.addSampleReport && cfg.reportRef && cfg.reportSubDate) {
      const empObj = empRows.find((e) => e.employeeId === cfg.empNo)!;
      const hospObj = hospRows.find((h) => h.hospitalCode === cfg.hospCode)!;
      const pdfBase64 = createMinimalSamplePdfBase64(
        'CONFIDENTIAL MEDICAL EXAMINATION REPORT',
        [
          `Organization: Cochin International Airport Limited (CIAL)`,
          `Hospital: ${hospObj.name}`,
          `Report Reference: ${cfg.reportRef}`,
          `Receipt Date: ${cfg.reportSubDate}`,
          `Employee: ${empObj.name} (Emp No: ${empObj.employeeId})`,
          `Examination Type: ${cfg.examType}`,
          `Fitness Outcome: ${cfg.fitnessStatus ?? 'Fit'}`,
          `Remarks: ${cfg.clinicalRemarks ?? 'Routine examination completed satisfactorily.'}`,
          `This document is strictly confidential and access-logged.`,
        ],
      );
      const buffer = Buffer.from(pdfBase64, 'base64');
      const [repRow] = await db
        .insert(medicalReports)
        .values({
          financialYearId: cfg.fyId,
          examinationId: examRow.id,
          requestId: reqRow.id,
          employeeDbId: eId,
          hospitalId: hId,
          reportRefNumber: cfg.reportRef,
          receiptDate: cfg.reportSubDate,
          fileName: `Medical_Report_${empObj.employeeId}_${cfg.reportRef.replace(/\//g, '_')}.pdf`,
          mimeType: 'application/pdf',
          fileSize: buffer.length,
          fitnessStatus: cfg.fitnessStatus ?? 'Fit',
          summaryNote: cfg.clinicalRemarks ?? 'Parameters within normal limits.',
        })
        .returning();
      await db.insert(medicalReportFiles).values({ reportId: repRow.id, fileData: pdfBase64 });
      await db.insert(documentAccessLogs).values({
        reportId: repRow.id,
        userEmail: 'medical.officer@cial.aero',
        action: 'UPLOAD',
        ipAddress: '10.14.2.11',
      });
    }
  };

  // FY 2024–2025 Historical (4 completed)
  await insertHistoricalCycle({
    fyId: fy24, yearPrefix: '2024', serialNo: 1, empNo: '1', hospCode: 'HSP-001',
    requestDate: '2024-06-10', requestedDate: '2024-06-22', confirmedDate: '2024-06-22', actualExamDate: '2024-06-22',
    examType: 'Annual Periodic Health Checkup', purpose: 'Annual Fitness Examination', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2024/001A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2024-06-28', reportRef: 'RH/2024/4412',
    clinicalRemarks: 'All vitals normal. Fit for duty.', fitnessStatus: 'Fit', addSampleReport: true,
  });
  await insertHistoricalCycle({
    fyId: fy24, yearPrefix: '2024', serialNo: 2, empNo: '106', hospCode: 'HSP-004',
    requestDate: '2024-07-05', requestedDate: '2024-07-18', confirmedDate: '2024-07-18', actualExamDate: '2024-07-18',
    examType: 'ARFF Fitness Examination', purpose: 'Mandatory Safety Clearance', priority: 'Urgent',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2024/002A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2024-07-24', reportRef: 'LFH/2024/1182',
    clinicalRemarks: 'Pulmonary and cardiac parameters normal.', fitnessStatus: 'Fit',
  });
  await insertHistoricalCycle({
    fyId: fy24, yearPrefix: '2024', serialNo: 3, empNo: '103', hospCode: 'HSP-002',
    requestDate: '2024-09-12', requestedDate: '2024-09-25', confirmedDate: '2024-09-25', actualExamDate: '2024-09-25',
    examType: 'Executive Health Checkup', purpose: 'Annual Periodic Checkup', priority: 'Executive',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2024/003A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2024-10-02', reportRef: 'AST/2024/7720',
    clinicalRemarks: 'Advised routine vitamin D supplementation.', fitnessStatus: 'Fit with Remarks',
  });
  await insertHistoricalCycle({
    fyId: fy24, yearPrefix: '2024', serialNo: 4, empNo: '114', hospCode: 'HSP-001',
    requestDate: '2024-11-01', requestedDate: '2024-11-14', confirmedDate: '2024-11-14', actualExamDate: '2024-11-14',
    examType: 'Pre-Retirement Medical Checkup', purpose: 'Periodic Wellness Review', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2024/004A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2024-11-20', reportRef: 'RH/2024/8891',
    clinicalRemarks: 'Mild hypertension managed with medication.', fitnessStatus: 'Fit with Remarks',
  });

  // FY 2025–2026 Historical (6 completed)
  await insertHistoricalCycle({
    fyId: fy25, yearPrefix: '2025', serialNo: 1, empNo: '1', hospCode: 'HSP-001',
    requestDate: '2025-05-12', requestedDate: '2025-05-24', confirmedDate: '2025-05-24', actualExamDate: '2025-05-24',
    examType: 'Annual Periodic Health Checkup', purpose: 'Annual Fitness Examination', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2025/001A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2025-05-30', reportRef: 'RH/2025/2104',
    clinicalRemarks: 'Fit for full duty. Lipid profile optimal.', fitnessStatus: 'Fit', addSampleReport: true,
  });
  await insertHistoricalCycle({
    fyId: fy25, yearPrefix: '2025', serialNo: 2, empNo: '102', hospCode: 'HSP-002',
    requestDate: '2025-06-08', requestedDate: '2025-06-19', confirmedDate: '2025-06-19', actualExamDate: '2025-06-19',
    examType: 'Executive Health Checkup', purpose: 'Annual Wellness Program', priority: 'Executive',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2025/002A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2025-06-27', reportRef: 'AST/2025/3091',
    clinicalRemarks: 'Normal findings across all panels.', fitnessStatus: 'Fit',
  });
  await insertHistoricalCycle({
    fyId: fy25, yearPrefix: '2025', serialNo: 3, empNo: '104', hospCode: 'HSP-004',
    requestDate: '2025-08-03', requestedDate: '2025-08-14', confirmedDate: '2025-08-14', actualExamDate: '2025-08-14',
    examType: 'Airside Operational Medical', purpose: 'Annual Vision & Hearing Test', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2025/003A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2025-08-21', reportRef: 'LFH/2025/1908',
    clinicalRemarks: 'Vision 6/6, normal audiometry.', fitnessStatus: 'Fit',
  });
  await insertHistoricalCycle({
    fyId: fy25, yearPrefix: '2025', serialNo: 4, empNo: '106', hospCode: 'HSP-003',
    requestDate: '2025-09-10', requestedDate: '2025-09-22', confirmedDate: '2025-09-22', actualExamDate: '2025-09-22',
    examType: 'ARFF Fitness Examination', purpose: 'Mandatory Safety Clearance', priority: 'Urgent',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2025/004A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2025-09-29', reportRef: 'AIMS/2025/5540',
    clinicalRemarks: 'Cleared for active fire & rescue operations.', fitnessStatus: 'Fit',
  });
  await insertHistoricalCycle({
    fyId: fy25, yearPrefix: '2025', serialNo: 5, empNo: '107', hospCode: 'HSP-001',
    requestDate: '2025-11-14', requestedDate: '2025-11-28', confirmedDate: '2025-11-28', actualExamDate: '2025-11-28',
    examType: 'Annual Periodic Health Checkup', purpose: 'Security Staff Periodic Exam', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2025/005A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2025-12-04', reportRef: 'RH/2025/6712',
    clinicalRemarks: 'Fit for shift duties.', fitnessStatus: 'Fit',
  });
  await insertHistoricalCycle({
    fyId: fy25, yearPrefix: '2025', serialNo: 6, empNo: '110', hospCode: 'HSP-002',
    requestDate: '2026-01-12', requestedDate: '2026-01-24', confirmedDate: '2026-01-24', actualExamDate: '2026-01-24',
    examType: 'Executive Health Checkup', purpose: 'Annual Fitness Examination', priority: 'Executive',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2025/006A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2026-01-31', reportRef: 'AST/2026/0814',
    clinicalRemarks: 'Healthy baseline recorded.', fitnessStatus: 'Fit',
  });

  // FY 2026–2027 ACTIVE YEAR
  // PRIMARY RECORD MATCHING ATTACHED SAMPLE CIAL REFERRAL LETTER!
  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 101, empNo: '1', hospCode: 'HSP-001',
    requestDate: '2026-12-15', requestedDate: '2026-12-29', confirmedDate: '2026-12-29', actualExamDate: null,
    examType: 'Annual Periodic Health Checkup / Fitness Examination',
    purpose: 'Annual Periodic Health Checkup / Fitness Examination',
    priority: 'Executive',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/101A', confStatus: 'Confirmed',
    examStatus: 'Hospital Confirmed', reportStatus: 'Not Due',
    referralDate: '2026-12-19',
    adminRemarks: 'Referral letter handed over directly to employee upon reporting.',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 102, empNo: '102', hospCode: 'HSP-002',
    requestDate: '2026-04-12', requestedDate: '2026-04-24', confirmedDate: '2026-04-24', actualExamDate: '2026-04-24',
    examType: 'Executive Health Checkup', purpose: 'Annual Executive Wellness', priority: 'Executive',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/102A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2026-04-30', reportRef: 'AST/2026/2410',
    clinicalRemarks: 'All parameters within reference range. Fit for duty.', fitnessStatus: 'Fit', addSampleReport: true,
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 103, empNo: '103', hospCode: 'HSP-001',
    requestDate: '2026-05-08', requestedDate: '2026-05-20', confirmedDate: '2026-05-20', actualExamDate: '2026-05-20',
    examType: 'Annual Periodic Health Checkup', purpose: 'Terminal Duty Manager Fitness', priority: 'Executive',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/103A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2026-05-26', reportRef: 'RH/2026/1824',
    clinicalRemarks: 'Blood pressure borderline elevated; lifestyle advice given.', fitnessStatus: 'Fit with Remarks', addSampleReport: true,
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 104, empNo: '104', hospCode: 'HSP-004',
    requestDate: '2026-06-14', requestedDate: '2026-06-28', confirmedDate: '2026-06-28', actualExamDate: '2026-06-28',
    examType: 'Airside Operational Medical', purpose: 'Electrical Airside Fitness', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/104A', confStatus: 'Confirmed',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2026-07-04', reportRef: 'LFH/2026/1490',
    clinicalRemarks: 'Color vision and audiometry cleared.', fitnessStatus: 'Fit', addSampleReport: true,
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 105, empNo: '105', hospCode: 'HSP-002',
    requestDate: '2026-07-22', requestedDate: '2026-08-05', confirmedDate: '2026-08-05', actualExamDate: '2026-08-05',
    examType: 'Annual Periodic Health Checkup', purpose: 'Annual Corporate Checkup', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/105A', confStatus: 'Confirmed',
    examStatus: 'Follow-up Required', reportStatus: 'Follow-up Required', reportSubDate: '2026-08-12', reportRef: 'AST/2026/4922',
    followUp: true,
    clinicalRemarks: 'Follow-up thyroid profile recommended after 90 days.', fitnessStatus: 'Review Required', addSampleReport: true,
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 106, empNo: '106', hospCode: 'HSP-003',
    requestDate: '2026-08-18', requestedDate: '2026-09-02', confirmedDate: '2026-09-09', actualExamDate: '2026-09-09',
    rescheduledFrom: '2026-09-02',
    examType: 'ARFF Fitness Examination', purpose: 'Annual ARFF Medical Clearance', priority: 'Urgent',
    reqStatus: 'Rescheduled', allocRef: 'CIAL/HR/MED/2026/106A', confStatus: 'Rescheduled',
    examStatus: 'Report Received', reportStatus: 'Received', reportSubDate: '2026-09-16', reportRef: 'AIMS/2026/3128',
    clinicalRemarks: 'Cleared for active firefighting and emergency response.', fitnessStatus: 'Fit', addSampleReport: true,
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 107, empNo: '107', hospCode: 'HSP-001',
    requestDate: '2026-10-05', requestedDate: '2026-10-20', confirmedDate: '2026-10-20', actualExamDate: '2026-10-20',
    examType: 'Annual Periodic Health Checkup', purpose: 'Security Staff Periodic Exam', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/107A', confStatus: 'Confirmed',
    examStatus: 'Report Awaited', reportStatus: 'Awaited',
    adminRemarks: 'Exam completed; awaiting signed certificate from Rajagiri corporate desk.',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 108, empNo: '108', hospCode: 'HSP-004',
    requestDate: '2026-11-01', requestedDate: '2026-11-18', confirmedDate: '2026-11-18', actualExamDate: '2026-11-18',
    examType: 'Annual Periodic Health Checkup', purpose: 'Finance Staff Periodic Exam', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/108A', confStatus: 'Confirmed',
    examStatus: 'Report Awaited', reportStatus: 'Awaited',
    adminRemarks: 'Reminder sent to Little Flower Hospital medical records desk.',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 109, empNo: '109', hospCode: 'HSP-003',
    requestDate: '2026-10-12', requestedDate: '2026-11-05', confirmedDate: '2026-11-05', actualExamDate: null,
    examType: 'Airside Operational Medical', purpose: 'Apron Control Fitness Renewal', priority: 'Urgent',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/109A', confStatus: 'Confirmed',
    examStatus: 'Overdue', reportStatus: 'Awaited',
    adminRemarks: 'Past confirmed appointment date without completion confirmation.',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 110, empNo: '110', hospCode: 'HSP-001',
    requestDate: '2026-11-28', requestedDate: '2026-12-22', confirmedDate: '2026-12-22', actualExamDate: null,
    examType: 'Annual Periodic Health Checkup', purpose: 'Engineering Periodic Checkup', priority: 'Routine',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/110A', confStatus: 'Confirmed',
    examStatus: 'Hospital Confirmed', reportStatus: 'Not Due', referralDate: '2026-12-10',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 111, empNo: '111', hospCode: 'HSP-003',
    requestDate: '2026-12-01', requestedDate: '2026-12-27', confirmedDate: '2026-12-27', actualExamDate: null,
    examType: 'ARFF Fitness Examination', purpose: 'Annual Fire Crew Medical', priority: 'Urgent',
    reqStatus: 'Scheduled', allocRef: 'CIAL/HR/MED/2026/111A', confStatus: 'Pending Confirmation',
    examStatus: 'Scheduled', reportStatus: 'Not Due', referralDate: '2026-12-14',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 112, empNo: '112', hospCode: 'HSP-002',
    requestDate: '2026-09-05', requestedDate: '2026-09-18', confirmedDate: '2026-09-18', actualExamDate: null,
    examType: 'Annual Periodic Health Checkup', purpose: 'Annual Wellness Program', priority: 'Routine',
    reqStatus: 'Cancelled', allocRef: 'CIAL/HR/MED/2026/112A', confStatus: 'Cancelled',
    examStatus: 'Cancelled', reportStatus: 'Not Due',
    cancelReason: 'Employee on approved leave; fresh request to be raised next quarter.',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 113, empNo: '113', hospCode: 'HSP-001',
    requestDate: '2026-12-16', requestedDate: '2027-01-08', confirmedDate: null, actualExamDate: null,
    examType: 'Executive Health Checkup', purpose: 'IT Cybersecurity Annual Exam', priority: 'Executive',
    reqStatus: 'Awaiting Hospital Allocation', allocRef: '', confStatus: 'Pending Confirmation',
    examStatus: 'Not Scheduled', reportStatus: 'Not Due',
    adminRemarks: 'Approved by HR; pending hospital slot allocation.',
  });

  await insertHistoricalCycle({
    fyId: fy26, yearPrefix: '2026', serialNo: 114, empNo: '115', hospCode: 'HSP-004',
    requestDate: '2026-12-18', requestedDate: '2027-01-12', confirmedDate: null, actualExamDate: null,
    examType: 'Annual Periodic Health Checkup', purpose: 'Cargo Security Annual Exam', priority: 'Routine',
    reqStatus: 'New Request', allocRef: '', confStatus: 'Pending Confirmation',
    examStatus: 'Not Scheduled', reportStatus: 'Not Due',
    adminRemarks: 'Fresh departmental request submitted for verification.',
  });

  // 6. Notifications
  await db.insert(notifications).values([
    {
      financialYearId: fy26,
      type: 'empanelment_expiry',
      title: 'Empanelment Nearing Expiry',
      message: 'Little Flower Hospital & Research Centre (FY 2026–2027) empanelment expires on 15-01-2027. Initiate renewal before expiry.',
      severity: 'warning',
      entityType: 'hospital_empanelments',
    },
    {
      financialYearId: fy26,
      type: 'exam_overdue',
      title: 'Overdue Medical Examination',
      message: 'Mr. Abdul Rahman (Emp. No. 109, Airport Operations) missed confirmed exam date 05-11-2026 at Amrita Institute of Medical Sciences.',
      severity: 'critical',
      entityType: 'medical_examinations',
    },
    {
      financialYearId: fy26,
      type: 'report_pending',
      title: 'Medical Reports Awaited (2)',
      message: 'Signed medical reports are awaited from Rajagiri Hospital (Emp. 107) and Little Flower Hospital (Emp. 108).',
      severity: 'warning',
      entityType: 'medical_reports',
    },
    {
      financialYearId: fy26,
      type: 'allocation_confirmed',
      title: 'Hospital Slot Confirmed — Ref CIAL/HR/MED/2026/101A',
      message: 'Mr. Pran Pillai (Emp. No. 1) is confirmed at Rajagiri Hospital on 29-12-2026. Referral letter ready for issue.',
      severity: 'info',
      entityType: 'hospital_allocations',
    },
    {
      financialYearId: fy26,
      type: 'new_request',
      title: 'New Request Received — REQ-2026-0114',
      message: 'Ms. Reshma Jose (Aviation Security) requested Annual Periodic Health Checkup for 12-01-2027.',
      severity: 'info',
      entityType: 'medical_examination_requests',
    },
  ]);

  // 7. Initial Audit Logs
  await db.insert(auditLogs).values([
    {
      userEmail: 'system@cial.aero',
      userRole: 'super_admin',
      action: 'CREATE',
      entityType: 'system',
      summary: 'Initialized CIAL EMMS with financial years 2024–2025 through 2027–2028, 7 departments, 15 employees, 5 hospitals, and historical examination registers.',
    },
    {
      userEmail: 'hr.admin@cial.aero',
      userRole: 'hr_admin',
      action: 'ALLOCATE',
      entityType: 'hospital_allocations',
      entityId: 'CIAL/HR/MED/2026/101A',
      summary: 'Allocated Mr. Pran Pillai (Emp. No. 1) to Rajagiri Hospital for 29-12-2026 and generated referral letter.',
    },
    {
      userEmail: 'hr.admin@cial.aero',
      userRole: 'hr_admin',
      action: 'RESCHEDULE',
      entityType: 'hospital_allocations',
      entityId: 'CIAL/HR/MED/2026/106A',
      summary: 'Rescheduled Mr. Biju Sebastian (Emp. No. 106) from 02-09-2026 to 09-09-2026 due to ARFF shift roster.',
    },
    {
      userEmail: 'hr.admin@cial.aero',
      userRole: 'hr_admin',
      action: 'CANCEL',
      entityType: 'hospital_allocations',
      entityId: 'CIAL/HR/MED/2026/112A',
      summary: 'Cancelled allocation for Ms. Lakshmi Priya (Emp. No. 112) — employee on approved leave.',
    },
  ]);

  return { seeded: true, message: 'CIAL EMMS sample dataset loaded successfully.' };
}
