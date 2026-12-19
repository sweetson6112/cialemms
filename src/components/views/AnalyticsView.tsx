import { useCallback, useEffect, useState } from 'react';
import { Filter } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type { Department, FinancialYear, Hospital } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { StatusText } from '../ui/StatusText';

interface AnalyticsRow {
  id: number;
  serialNo: number;
  financialYearLabel: string;
  employeeId: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  hospitalName: string;
  requestDate: string;
  requestedDate: string;
  allocatedDate: string | null;
  actualExamDate: string | null;
  examType: string;
  completionStatus: string;
  reportStatus: string;
  reportSubmissionDate: string | null;
  reportRefNumber: string | null;
  followUpRequired: boolean;
}

export function AnalyticsView({
  financialYears,
  departments,
  defaultFyId,
}: {
  financialYears: FinancialYear[];
  departments: Department[];
  defaultFyId?: number;
}) {
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [rows, setRows] = useState<AnalyticsRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [fyId, setFyId] = useState(String(defaultFyId ?? ''));
  const [deptId, setDeptId] = useState('');
  const [hospId, setHospId] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    authFetch('/api/hospitals')
      .then((r) => r.json())
      .then((j) => setHospitals(j.hospitals || []))
      .catch(() => {});
  }, []);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (fyId) qs.set('financialYearId', fyId);
    if (deptId) qs.set('departmentId', deptId);
    if (hospId) qs.set('hospitalId', hospId);
    if (status) qs.set('status', status);
    if (dateFrom) qs.set('dateFrom', dateFrom);
    if (dateTo) qs.set('dateTo', dateTo);

    try {
      const res = await authFetch(`/api/analytics?${qs.toString()}`);
      const json = await res.json();
      setRows(json.rows || []);
    } finally {
      setLoading(false);
    }
  }, [fyId, deptId, hospId, status, dateFrom, dateTo]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const completed = rows.filter((r) =>
    ['Examination Completed', 'Report Awaited', 'Report Received', 'Follow-up Required'].includes(r.completionStatus),
  ).length;
  const pending = rows.filter((r) =>
    ['Not Scheduled', 'Scheduled', 'Hospital Confirmed'].includes(r.completionStatus),
  ).length;
  const overdue = rows.filter((r) => r.completionStatus === 'Overdue').length;
  const reportsAwaited = rows.filter((r) => r.reportStatus === 'Awaited').length;

  const columns: ColumnDef<AnalyticsRow>[] = [
    { key: 'financialYearLabel', label: 'FY', mono: true, render: (r) => r.financialYearLabel },
    { key: 'employeeName', label: 'Employee', render: (r) => `${r.employeeName} (${r.employeeId})` },
    { key: 'departmentName', label: 'Department', render: (r) => r.departmentName },
    { key: 'hospitalName', label: 'Hospital', render: (r) => r.hospitalName },
    { key: 'allocatedDate', label: 'Allocated', mono: true, render: (r) => formatDateIN(r.allocatedDate), exportValue: (r) => formatDateIN(r.allocatedDate) },
    { key: 'actualExamDate', label: 'Actual Date', mono: true, render: (r) => formatDateIN(r.actualExamDate), exportValue: (r) => formatDateIN(r.actualExamDate) },
    { key: 'completionStatus', label: 'Exam Status', render: (r) => <StatusText value={r.completionStatus} /> },
    { key: 'reportStatus', label: 'Report', render: (r) => <StatusText value={r.reportStatus} /> },
    { key: 'reportRefNumber', label: 'Report Ref.', mono: true, render: (r) => r.reportRefNumber || '—' },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0F1E33]">Reports &amp; Analytics</h2>
        <p className="text-xs text-[#52637A]">
          Multi-dimensional filtering across Financial Year, Department, Hospital, Date Range, and Examination Status with Excel &amp; PDF exports.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#DDE3EC] bg-white p-4 sm:grid-cols-3 lg:grid-cols-6 no-print">
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-[#475569]"><Filter className="h-3 w-3" /> Financial Year</label>
          <select value={fyId} onChange={(e) => setFyId(e.target.value)} className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs">
            <option value="">All Years</option>
            {financialYears.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#475569]">Department</label>
          <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs">
            <option value="">All Departments</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#475569]">Hospital</label>
          <select value={hospId} onChange={(e) => setHospId(e.target.value)} className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs">
            <option value="">All Hospitals</option>
            {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#475569]">Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-xs">
            <option value="">All Statuses</option>
            <option>Scheduled</option><option>Hospital Confirmed</option><option>Report Awaited</option>
            <option>Report Received</option><option>Follow-up Required</option><option>Overdue</option><option>Cancelled</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#475569]">Date From</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2 py-1 text-xs" />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-[#475569]">Date To</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2 py-1 text-xs" />
        </div>
      </div>

      {/* Live Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Matching Records</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#0F1E33]">{rows.length}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Completed</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#15803D]">{completed}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Pending / Scheduled</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#164E87]">{pending}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Overdue</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#B91C1C]">{overdue}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Reports Awaited</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#B45309]">{reportsAwaited}</p>
        </div>
      </div>

      <DataTable
        rows={rows}
        columns={columns}
        loading={loading}
        exportTitle="EMMS Analytical Report"
        exportSubtitle={`Generated with custom filters (${rows.length} records)`}
        exportFilename="CIAL_EMMS_Analytics_Report"
      />
    </div>
  );
}
