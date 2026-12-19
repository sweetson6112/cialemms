import { useEffect, useState } from 'react';
import { authFetch } from '../../lib/firebase';
import { formatCurrencyINR, formatDateIN } from '../../lib/exportUtils';
import type { FinancialYear } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { StatusText } from '../ui/StatusText';

type RegisterKey =
  | 'employee-master'
  | 'hospital-master'
  | 'annual-empanelment'
  | 'requests'
  | 'allocations'
  | 'date-schedule'
  | 'hospital-wise'
  | 'employee-history'
  | 'report-receipt'
  | 'pending'
  | 'cancelled-rescheduled'
  | 'annual-summary';

const REGISTERS: Array<{ key: RegisterKey; label: string }> = [
  { key: 'employee-master', label: '1. Employee Master Register' },
  { key: 'hospital-master', label: '2. Hospital Master Register' },
  { key: 'annual-empanelment', label: '3. Annual Hospital Empanelment' },
  { key: 'requests', label: '4. Examination Request Register' },
  { key: 'allocations', label: '5. Hospital Allocation Register' },
  { key: 'date-schedule', label: '6. Date-wise Examination Schedule' },
  { key: 'hospital-wise', label: '7. Hospital-wise Examination' },
  { key: 'employee-history', label: '8. Employee-wise Exam History' },
  { key: 'report-receipt', label: '9. Medical Report Receipt Register' },
  { key: 'pending', label: '10. Pending Examination Register' },
  { key: 'cancelled-rescheduled', label: '11. Cancelled / Rescheduled' },
  { key: 'annual-summary', label: '12. Annual Summary Register' },
];

type GenericRow = Record<string, unknown> & { id: string | number };

export function RegistersView({ financialYear }: { financialYear: FinancialYear | null }) {
  const [selected, setSelected] = useState<RegisterKey>('annual-summary');
  const [rows, setRows] = useState<GenericRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!financialYear) return;
    let active = true;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        let data: GenericRow[] = [];
        if (selected === 'employee-master') {
          const r = await authFetch('/api/employees');
          const j = await r.json();
          data = (j.employees || []).map((x: GenericRow) => ({ ...x }));
        } else if (selected === 'hospital-master') {
          const r = await authFetch('/api/hospitals');
          const j = await r.json();
          data = (j.hospitals || []).map((x: GenericRow) => ({ ...x }));
        } else if (selected === 'annual-empanelment') {
          const r = await authFetch(`/api/empanelments?financialYearId=${financialYear.id}`);
          const j = await r.json();
          data = (j.empanelments || []).map((x: GenericRow) => ({ ...x }));
        } else if (selected === 'requests') {
          const r = await authFetch(`/api/requests?financialYearId=${financialYear.id}`);
          const j = await r.json();
          data = (j.requests || []).map((x: GenericRow) => ({ ...x }));
        } else if (selected === 'allocations' || selected === 'date-schedule') {
          const r = await authFetch(`/api/allocations?financialYearId=${financialYear.id}`);
          const j = await r.json();
          data = (j.allocations || []).map((x: GenericRow) => ({ ...x }));
          if (selected === 'date-schedule') {
            data.sort((a, b) => String(a.confirmedDate ?? '').localeCompare(String(b.confirmedDate ?? '')));
          }
        } else if (selected === 'cancelled-rescheduled') {
          const r = await authFetch(`/api/schedules?financialYearId=${financialYear.id}`);
          const j = await r.json();
          data = (j.schedules || []).filter((s: GenericRow) =>
            ['Cancelled', 'Rescheduled'].includes(String(s.actionType)),
          );
        } else if (selected === 'report-receipt') {
          const r = await authFetch(`/api/examinations?financialYearId=${financialYear.id}`);
          const j = await r.json();
          data = (j.examinations || []).filter((e: GenericRow) => e.reportStatus === 'Received');
        } else if (selected === 'pending') {
          const r = await authFetch(`/api/examinations?financialYearId=${financialYear.id}`);
          const j = await r.json();
          data = (j.examinations || []).filter((e: GenericRow) =>
            ['Not Scheduled', 'Scheduled', 'Hospital Confirmed', 'Report Awaited', 'Overdue'].includes(String(e.completionStatus)),
          );
        } else if (selected === 'employee-history') {
          const r = await authFetch('/api/examinations');
          const j = await r.json();
          data = (j.examinations || []).map((x: GenericRow) => ({ ...x }));
        } else if (selected === 'hospital-wise' || selected === 'annual-summary') {
          const r = await authFetch(`/api/examinations?financialYearId=${financialYear.id}`);
          const j = await r.json();
          const all: GenericRow[] = j.examinations || [];
          if (selected === 'hospital-wise') {
            data = [...all].sort((a, b) => String(a.hospitalName).localeCompare(String(b.hospitalName)));
          } else {
            const byHosp = new Map<string, GenericRow>();
            for (const row of all) {
              const name = String(row.hospitalName);
              const existing = byHosp.get(name) ?? {
                id: name,
                hospitalName: name,
                total: 0,
                completed: 0,
                pending: 0,
                overdue: 0,
                reportsReceived: 0,
                reportsAwaited: 0,
                cancelled: 0,
              };
              existing.total = Number(existing.total) + 1;
              const st = String(row.completionStatus);
              if (st === 'Cancelled') existing.cancelled = Number(existing.cancelled) + 1;
              else if (st === 'Overdue') existing.overdue = Number(existing.overdue) + 1;
              else if (['Examination Completed', 'Report Awaited', 'Report Received', 'Follow-up Required'].includes(st)) {
                existing.completed = Number(existing.completed) + 1;
              } else existing.pending = Number(existing.pending) + 1;
              if (row.reportStatus === 'Received') existing.reportsReceived = Number(existing.reportsReceived) + 1;
              if (row.reportStatus === 'Awaited') existing.reportsAwaited = Number(existing.reportsAwaited) + 1;
              byHosp.set(name, existing);
            }
            data = Array.from(byHosp.values());
          }
        }
        if (active) setRows(data);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load register.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [selected, financialYear]);

  const getColumns = (): ColumnDef<GenericRow>[] => {
    switch (selected) {
      case 'employee-master':
        return [
          { key: 'employeeId', label: 'Emp. No.', mono: true, render: (r) => String(r.employeeId) },
          { key: 'name', label: 'Name', render: (r) => <span className="font-medium">{String(r.name)}</span> },
          { key: 'designation', label: 'Designation', render: (r) => String(r.designation) },
          { key: 'departmentName', label: 'Department', render: (r) => String(r.departmentName) },
          { key: 'category', label: 'Category', render: (r) => String(r.category) },
          { key: 'mobile', label: 'Mobile', mono: true, render: (r) => String(r.mobile || '—') },
          { key: 'status', label: 'Status', render: (r) => <StatusText value={String(r.status)} /> },
        ];
      case 'hospital-master':
        return [
          { key: 'hospitalCode', label: 'ID', mono: true, render: (r) => String(r.hospitalCode) },
          { key: 'name', label: 'Hospital Name', render: (r) => <span className="font-medium">{String(r.name)}</span> },
          { key: 'district', label: 'District', render: (r) => String(r.district) },
          { key: 'contactPerson', label: 'Contact', render: (r) => String(r.contactPerson || '—') },
          { key: 'contactNumber', label: 'Phone', mono: true, render: (r) => String(r.contactNumber || '—') },
          { key: 'category', label: 'Category', render: (r) => String(r.category) },
          { key: 'status', label: 'Status', render: (r) => <StatusText value={String(r.status)} /> },
        ];
      case 'annual-empanelment':
        return [
          { key: 'refNumber', label: 'Ref. No.', mono: true, render: (r) => String(r.refNumber) },
          { key: 'hospitalName', label: 'Hospital', render: (r) => <span className="font-medium">{String(r.hospitalName)}</span> },
          { key: 'effectiveFrom', label: 'From', mono: true, render: (r) => formatDateIN(String(r.effectiveFrom)), exportValue: (r) => formatDateIN(String(r.effectiveFrom)) },
          { key: 'validUpTo', label: 'Valid To', mono: true, render: (r) => formatDateIN(String(r.validUpTo)), exportValue: (r) => formatDateIN(String(r.validUpTo)) },
          { key: 'approvedPackage', label: 'Package', render: (r) => String(r.approvedPackage) },
          { key: 'approvedRates', label: 'Rate', align: 'right', mono: true, render: (r) => formatCurrencyINR(r.approvedRates as string) },
          { key: 'approvalStatus', label: 'Status', render: (r) => <StatusText value={String(r.approvalStatus)} /> },
        ];
      case 'requests':
        return [
          { key: 'requestNumber', label: 'Request No.', mono: true, render: (r) => String(r.requestNumber) },
          { key: 'employeeName', label: 'Employee', render: (r) => `${r.employeeName} (${r.employeeId})` },
          { key: 'departmentName', label: 'Department', render: (r) => String(r.departmentName) },
          { key: 'examType', label: 'Exam Type', render: (r) => String(r.examType) },
          { key: 'requestedDate', label: 'Requested Date', mono: true, render: (r) => formatDateIN(String(r.requestedDate)), exportValue: (r) => formatDateIN(String(r.requestedDate)) },
          { key: 'priority', label: 'Priority', render: (r) => <StatusText value={String(r.priority)} /> },
          { key: 'status', label: 'Status', render: (r) => <StatusText value={String(r.status)} /> },
        ];
      case 'allocations':
      case 'date-schedule':
        return [
          { key: 'allocationRef', label: 'Ref. No.', mono: true, render: (r) => String(r.allocationRef) },
          { key: 'confirmedDate', label: 'Exam Date', mono: true, render: (r) => formatDateIN(String(r.confirmedDate ?? r.requestedDate)), exportValue: (r) => formatDateIN(String(r.confirmedDate ?? r.requestedDate)) },
          { key: 'employeeName', label: 'Employee', render: (r) => `${r.employeeName} (${r.employeeId})` },
          { key: 'departmentName', label: 'Department', render: (r) => String(r.departmentName) },
          { key: 'hospitalName', label: 'Hospital', render: (r) => String(r.hospitalName) },
          { key: 'confirmationStatus', label: 'Confirmation', render: (r) => <StatusText value={String(r.confirmationStatus)} /> },
          { key: 'examStatus', label: 'Exam Status', render: (r) => <StatusText value={String(r.examStatus)} /> },
        ];
      case 'cancelled-rescheduled':
        return [
          { key: 'allocationRef', label: 'Ref. No.', mono: true, render: (r) => String(r.allocationRef) },
          { key: 'employeeName', label: 'Employee', render: (r) => `${r.employeeName} (${r.employeeId})` },
          { key: 'hospitalName', label: 'Hospital', render: (r) => String(r.hospitalName) },
          { key: 'actionType', label: 'Action', render: (r) => <StatusText value={String(r.actionType)} /> },
          { key: 'previousDate', label: 'Previous Date', mono: true, render: (r) => formatDateIN(r.previousDate as string), exportValue: (r) => formatDateIN(r.previousDate as string) },
          { key: 'scheduledDate', label: 'Revised Date', mono: true, render: (r) => formatDateIN(String(r.scheduledDate)), exportValue: (r) => formatDateIN(String(r.scheduledDate)) },
          { key: 'reason', label: 'Reason', render: (r) => String(r.reason || '—') },
        ];
      case 'annual-summary':
        return [
          { key: 'hospitalName', label: 'Hospital', render: (r) => <span className="font-medium">{String(r.hospitalName)}</span> },
          { key: 'total', label: 'Total', align: 'right', mono: true, render: (r) => Number(r.total) },
          { key: 'completed', label: 'Completed', align: 'right', mono: true, render: (r) => <span className="text-[#15803D] font-semibold">{Number(r.completed)}</span> },
          { key: 'pending', label: 'Pending', align: 'right', mono: true, render: (r) => Number(r.pending) },
          { key: 'overdue', label: 'Overdue', align: 'right', mono: true, render: (r) => <span className="text-[#B91C1C]">{Number(r.overdue)}</span> },
          { key: 'reportsReceived', label: 'Reports Rcvd.', align: 'right', mono: true, render: (r) => Number(r.reportsReceived) },
          { key: 'reportsAwaited', label: 'Reports Awaited', align: 'right', mono: true, render: (r) => <span className="text-[#B45309]">{Number(r.reportsAwaited)}</span> },
          { key: 'cancelled', label: 'Cancelled', align: 'right', mono: true, render: (r) => Number(r.cancelled) },
        ];
      default:
        return [
          { key: 'financialYearLabel', label: 'FY', mono: true, render: (r) => String(r.financialYearLabel) },
          { key: 'serialNo', label: 'S.No.', mono: true, render: (r) => String(r.serialNo) },
          { key: 'employeeName', label: 'Employee', render: (r) => `${r.employeeName} (${r.employeeId})` },
          { key: 'departmentName', label: 'Department', render: (r) => String(r.departmentName) },
          { key: 'hospitalName', label: 'Hospital', render: (r) => String(r.hospitalName) },
          { key: 'allocatedDate', label: 'Exam Date', mono: true, render: (r) => formatDateIN((r.actualExamDate ?? r.allocatedDate) as string), exportValue: (r) => formatDateIN((r.actualExamDate ?? r.allocatedDate) as string) },
          { key: 'completionStatus', label: 'Exam Status', render: (r) => <StatusText value={String(r.completionStatus)} /> },
          { key: 'reportStatus', label: 'Report Status', render: (r) => <StatusText value={String(r.reportStatus)} /> },
        ];
    }
  };

  const activeTitle = REGISTERS.find((r) => r.key === selected)?.label ?? 'Register';

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0F1E33]">
          Year-wise Official Registers · FY {financialYear?.label}
        </h2>
        <p className="text-xs text-[#52637A]">
          All 12 audit-ready registers with live search, sorting, filtering, Excel export, PDF export, and print formatting.
        </p>
      </div>

      {/* Register Selector Tabs */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 no-print">
        {REGISTERS.map((reg) => (
          <button
            key={reg.key}
            type="button"
            onClick={() => setSelected(reg.key)}
            className={`rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
              selected === reg.key
                ? 'border-[#164E87] bg-[#164E87] text-white'
                : 'border-[#DDE3EC] bg-white text-[#334155] hover:border-[#94A3B8] hover:bg-[#F8FAFC]'
            }`}
          >
            {reg.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}

      <DataTable
        rows={rows}
        columns={getColumns()}
        loading={loading}
        exportTitle={activeTitle}
        exportSubtitle={`Financial Year: ${financialYear?.label}`}
        exportFilename={`CIAL_${selected}_${financialYear?.label}`}
        searchPlaceholder={`Search ${activeTitle}…`}
      />
    </div>
  );
}
