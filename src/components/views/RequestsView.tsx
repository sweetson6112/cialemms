import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type { AppUser, Employee, ExaminationRequest, FinancialYear, Hospital } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface RequestsViewProps {
  user: AppUser;
  financialYear: FinancialYear | null;
  onGoToAllocate: (requestId: number) => void;
}

const REQUEST_STATUSES = [
  'New Request',
  'Under Verification',
  'Approved',
  'Awaiting Hospital Allocation',
  'Scheduled',
  'Rescheduled',
  'Cancelled',
];

export function RequestsView({ user, financialYear, onGoToAllocate }: RequestsViewProps) {
  const canCreate =
    ['super_admin', 'hr_admin', 'department_user'].includes(user.roleCode) &&
    financialYear?.status !== 'Closed';
  const canManageStatus =
    ['super_admin', 'hr_admin'].includes(user.roleCode) && financialYear?.status !== 'Closed';

  const [rows, setRows] = useState<ExaminationRequest[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    employeeDbId: 0,
    requestDate: new Date().toISOString().slice(0, 10),
    requestedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    preferredHospitalId: '',
    examType: 'Annual Periodic Health Checkup',
    purpose: 'Annual Periodic Health Checkup / Fitness Examination',
    priority: 'Routine',
    specialInstructions: '',
    remarks: '',
  });

  const loadData = useCallback(async () => {
    if (!financialYear) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ financialYearId: String(financialYear.id) });
      if (statusFilter) qs.set('status', statusFilter);
      const [rRes, eRes, hRes] = await Promise.all([
        authFetch(`/api/requests?${qs.toString()}`),
        authFetch('/api/employees?status=Active'),
        authFetch('/api/hospitals?status=Active'),
      ]);
      const rJson = await rRes.json();
      const eJson = await eRes.json();
      const hJson = await hRes.json();
      if (!rRes.ok) throw new Error(rJson.error || 'Failed to load requests.');
      setRows(rJson.requests || []);
      setEmployees(eJson.employees || []);
      setHospitals(hJson.hospitals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load requests.');
    } finally {
      setLoading(false);
    }
  }, [financialYear, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedEmp = employees.find((e) => e.id === Number(form.employeeDbId));

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!financialYear) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          financialYearId: financialYear.id,
          employeeDbId: Number(form.employeeDbId),
          requestDate: form.requestDate,
          requestedDate: form.requestedDate,
          preferredHospitalId: form.preferredHospitalId ? Number(form.preferredHospitalId) : null,
          examType: form.examType,
          purpose: form.purpose,
          priority: form.priority,
          specialInstructions: form.specialInstructions || null,
          remarks: form.remarks || null,
          status: user.roleCode === 'department_user' ? 'New Request' : 'Awaiting Hospital Allocation',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit request.');
      setModalOpen(false);
      setNotice(`Examination request ${json.request.requestNumber} created.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (reqId: number, status: string) => {
    try {
      const res = await authFetch(`/api/requests/${reqId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Status update failed.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const columns: ColumnDef<ExaminationRequest>[] = [
    { key: 'requestNumber', label: 'Request No.', mono: true, render: (r) => <span className="font-semibold text-[#0B2545]">{r.requestNumber}</span> },
    {
      key: 'employeeName',
      label: 'Employee',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E33]">{r.employeeName}</p>
          <p className="text-[11px] text-[#64748B]">Emp. {r.employeeId} · {r.departmentName}</p>
        </div>
      ),
      exportValue: (r) => `${r.employeeName} (${r.employeeId})`,
    },
    { key: 'examType', label: 'Examination Type', render: (r) => <span className="line-clamp-1 max-w-[200px]">{r.examType}</span> },
    { key: 'requestDate', label: 'Request Date', mono: true, render: (r) => formatDateIN(r.requestDate), exportValue: (r) => formatDateIN(r.requestDate) },
    { key: 'requestedDate', label: 'Requested Exam Date', mono: true, render: (r) => formatDateIN(r.requestedDate), exportValue: (r) => formatDateIN(r.requestedDate) },
    { key: 'priority', label: 'Priority', render: (r) => <StatusText value={r.priority} /> },
    {
      key: 'status',
      label: 'Status',
      render: (r) =>
        canManageStatus && !r.hasActiveAllocation ? (
          <select
            value={r.status}
            onChange={(e) => updateStatus(r.id, e.target.value)}
            className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#0F1E33]"
          >
            {REQUEST_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        ) : (
          <StatusText value={r.status} />
        ),
      exportValue: (r) => r.status,
    },
    {
      key: 'actions',
      label: 'Allocation',
      align: 'right',
      sortable: false,
      render: (r) =>
        r.hasActiveAllocation ? (
          <span className="font-mono text-[11px] text-[#15803D] whitespace-nowrap">{r.activeAllocationRef}</span>
        ) : canManageStatus && r.status !== 'Cancelled' ? (
          <button
            type="button"
            onClick={() => onGoToAllocate(r.id)}
            className="inline-flex items-center gap-1 rounded border border-[#164E87] bg-[#EAF2FA] px-2.5 py-1 text-[11px] font-semibold text-[#164E87] hover:bg-[#164E87] hover:text-white whitespace-nowrap"
          >
            <CalendarPlus className="h-3 w-3" /> Allocate
          </button>
        ) : (
          <span className="text-[11px] text-[#64748B]">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F1E33]">
            Medical Examination Request Register · FY {financialYear?.label}
          </h2>
          <p className="text-xs text-[#52637A]">
            Record and track departmental or employee requests before hospital allocation.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setForm({
                employeeDbId: employees[0]?.id ?? 0,
                requestDate: new Date().toISOString().slice(0, 10),
                requestedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
                preferredHospitalId: '',
                examType: 'Annual Periodic Health Checkup',
                purpose: 'Annual Periodic Health Checkup / Fitness Examination',
                priority: 'Routine',
                specialInstructions: '',
                remarks: '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545]"
          >
            <Plus className="h-3.5 w-3.5" /> New Request
          </button>
        )}
      </div>

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <DataTable
        rows={rows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search request no., employee ID, name or department…"
        exportTitle={`Examination Request Register (${financialYear?.label})`}
        exportFilename={`CIAL_Requests_${financialYear?.label}`}
        extraFilters={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F1E33]"
          >
            <option value="">All Statuses</option>
            {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`New Medical Examination Request · FY ${financialYear?.label}`}
        subtitle="Request number is automatically generated. Employee details auto-fill from Employee Master."
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="req-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Submitting…' : 'Submit Request'}
            </button>
          </>
        }
      >
        <form id="req-form" onSubmit={handleCreate} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Select Employee *</label>
            <select required value={form.employeeDbId} onChange={(e) => setForm({ ...form, employeeDbId: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  Emp. {emp.employeeId} — {emp.name} ({emp.departmentName})
                </option>
              ))}
            </select>
            {selectedEmp && (
              <p className="mt-1.5 rounded bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-[#475569]">
                {selectedEmp.designation} · {selectedEmp.departmentName} · Category: {selectedEmp.category}
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Request Date *</label>
            <input required type="date" value={form.requestDate} onChange={(e) => setForm({ ...form, requestDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Requested Examination Date *</label>
            <input required type="date" value={form.requestedDate} onChange={(e) => setForm({ ...form, requestedDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Type of Examination *</label>
            <select value={form.examType} onChange={(e) => setForm({ ...form, examType: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Annual Periodic Health Checkup</option>
              <option>Executive Health Checkup</option>
              <option>ARFF Fitness Examination</option>
              <option>Airside Operational Medical</option>
              <option>Pre-Employment Medical</option>
              <option>Pre-Retirement Medical Checkup</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Priority</label>
            <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Routine</option><option>Executive</option><option>Urgent</option><option>Pre-Employment</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Purpose / Package Description *</label>
            <input required value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Preferred Hospital (Optional)</label>
            <select value={form.preferredHospitalId} onChange={(e) => setForm({ ...form, preferredHospitalId: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option value="">No preference</option>
              {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Special Instructions / Remarks</label>
            <textarea rows={2} value={form.specialInstructions} onChange={(e) => setForm({ ...form, specialInstructions: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>
    </div>
  );
}
