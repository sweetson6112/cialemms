import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Edit2, History, Plus, Upload } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN, parseExcelFile } from '../../lib/exportUtils';
import type { AppUser, Department, Employee } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface EmployeesViewProps {
  user: AppUser;
  departments: Department[];
}

interface ExamHistoryItem {
  id: number;
  serialNo: number;
  financialYearLabel: string;
  hospitalName: string;
  requestDate: string;
  allocatedDate: string | null;
  actualExamDate: string | null;
  examType: string;
  completionStatus: string;
  reportStatus: string;
  reportRefNumber: string | null;
  clinicalRemarks: string | null;
}

const EMPTY_FORM = {
  employeeId: '',
  name: '',
  designation: '',
  departmentId: 0,
  sectionUnit: '',
  dateOfBirth: '',
  dateOfJoining: '',
  gender: 'Male',
  mobile: '',
  email: '',
  address: '',
  category: 'Regular',
  status: 'Active',
  idNumber: '',
  remarks: '',
};

export function EmployeesView({ user, departments }: EmployeesViewProps) {
  const canWrite = user.roleCode === 'super_admin' || user.roleCode === 'hr_admin';
  const [rows, setRows] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEmp, setHistoryEmp] = useState<Employee | null>(null);
  const [historyRows, setHistoryRows] = useState<ExamHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (deptFilter) qs.set('departmentId', deptFilter);
      if (statusFilter) qs.set('status', statusFilter);
      const res = await authFetch(`/api/employees?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load employees.');
      setRows(json.employees || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load employees.');
    } finally {
      setLoading(false);
    }
  }, [deptFilter, statusFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, departmentId: departments[0]?.id ?? 0 });
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setForm({
      employeeId: emp.employeeId,
      name: emp.name,
      designation: emp.designation,
      departmentId: emp.departmentId,
      sectionUnit: emp.sectionUnit ?? '',
      dateOfBirth: emp.dateOfBirth ?? '',
      dateOfJoining: emp.dateOfJoining ?? '',
      gender: emp.gender || 'Male',
      mobile: emp.mobile ?? '',
      email: emp.email ?? '',
      address: emp.address ?? '',
      category: emp.category || 'Regular',
      status: emp.status || 'Active',
      idNumber: emp.idNumber ?? '',
      remarks: emp.remarks ?? '',
    });
    setModalOpen(true);
  };

  const openHistory = async (emp: Employee) => {
    setHistoryEmp(emp);
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await authFetch(`/api/employees/${emp.id}/history`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load history.');
      setHistoryRows(json.history || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load employee history.');
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const endpoint = editing ? `/api/employees/${editing.id}` : '/api/employees';
      const method = editing ? 'PUT' : 'POST';
      const res = await authFetch(endpoint, {
        method,
        body: JSON.stringify({
          ...form,
          departmentId: Number(form.departmentId),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save employee.');
      setModalOpen(false);
      setNotice(editing ? 'Employee record updated.' : 'New employee added successfully.');
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save employee.');
    } finally {
      setSaving(false);
    }
  };

  const handleExcelImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      const parsed = await parseExcelFile(file);
      const res = await authFetch('/api/employees/import', {
        method: 'POST',
        body: JSON.stringify({ rows: parsed }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Excel import failed.');
      setNotice(`Excel import complete: ${json.inserted} added, ${json.skipped} skipped.`);
      await loadEmployees();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse Excel file.');
    } finally {
      e.target.value = '';
    }
  };

  const columns: ColumnDef<Employee>[] = [
    {
      key: 'employeeId',
      label: 'Emp. No.',
      mono: true,
      render: (r) => <span className="font-semibold text-[#0B2545]">{r.employeeId}</span>,
    },
    {
      key: 'name',
      label: 'Employee Name',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E33]">{r.name}</p>
          <p className="text-[11px] text-[#64748B]">{r.email || r.mobile || '—'}</p>
        </div>
      ),
      exportValue: (r) => r.name,
    },
    { key: 'designation', label: 'Designation', render: (r) => r.designation },
    { key: 'departmentName', label: 'Department', render: (r) => r.departmentName },
    { key: 'category', label: 'Category', render: (r) => r.category },
    { key: 'dateOfJoining', label: 'Joining Date', mono: true, render: (r) => formatDateIN(r.dateOfJoining), exportValue: (r) => formatDateIN(r.dateOfJoining) },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <StatusText value={r.status} />,
      exportValue: (r) => r.status,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openHistory(r)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#164E87] hover:bg-[#EAF2FA]"
            title="View medical examination history"
          >
            <History className="h-3 w-3" /> History
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => openEdit(r)}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F4F6F9]"
              title="Edit employee"
            >
              <Edit2 className="h-3 w-3" /> Edit
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F1E33]">Employee Master</h2>
          <p className="text-xs text-[#52637A]">
            Centralized staff database shared across all financial years without duplicating records.
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2">
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelImport} className="hidden" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F1E33] hover:bg-[#F4F6F9] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5 text-[#15803D]" /> Import Excel
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Add Employee
            </button>
          </div>
        )}
      </div>

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <DataTable
        rows={rows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search employee ID, name, department or designation…"
        exportTitle="Employee Master Register"
        exportFilename="CIAL_Employee_Master"
        rowSearchText={(r) => `${r.employeeId} ${r.name} ${r.designation} ${r.departmentName} ${r.email ?? ''} ${r.mobile ?? ''}`}
        extraFilters={
          <>
            {user.roleCode !== 'department_user' && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F1E33]"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F1E33]"
            >
              <option value="">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Retired">Retired</option>
              <option value="Transferred">Transferred</option>
              <option value="Resigned">Resigned</option>
            </select>
          </>
        }
      />

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Employee — ${editing.employeeId}` : 'Add New Employee'}
        subtitle="Unique Staff Number prevents duplicate employee master records."
        maxWidthClass="max-w-3xl"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155] hover:bg-[#F4F6F9]">
              Cancel
            </button>
            <button type="submit" form="emp-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Employee'}
            </button>
          </>
        }
      >
        <form id="emp-form" onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Employee ID / Staff Number *</label>
            <input required value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Full Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Designation *</label>
            <input required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Department *</label>
            <select required value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Section / Unit</label>
            <input value={form.sectionUnit} onChange={(e) => setForm({ ...form, sectionUnit: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Gender</label>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Male</option><option>Female</option><option>Other</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Date of Birth</label>
            <input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Date of Joining</label>
            <input type="date" value={form.dateOfJoining} onChange={(e) => setForm({ ...form, dateOfJoining: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Mobile Number</label>
            <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Email ID</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Employee Category</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Executive</option><option>Regular</option><option>Technical</option><option>Operational</option><option>Contract</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Employment Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Active</option><option>Retired</option><option>Transferred</option><option>Resigned</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Identification Number (Optional)</label>
            <input value={form.idNumber} onChange={(e) => setForm({ ...form, idNumber: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Residential Address</label>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Remarks</label>
            <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>

      {/* Examination History Modal */}
      <Modal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Medical Examination History — ${historyEmp?.name ?? ''}`}
        subtitle={historyEmp ? `Emp. No.: ${historyEmp.employeeId} · ${historyEmp.designation} · ${historyEmp.departmentName}` : undefined}
        maxWidthClass="max-w-4xl"
      >
        {historyLoading ? (
          <p className="py-8 text-center text-xs text-[#64748B]">Loading examination history…</p>
        ) : historyRows.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#64748B]">No medical examinations recorded for this employee yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DDE3EC] bg-[#F8FAFC] text-[#475569]">
                  <th className="px-3 py-2 font-semibold">FY</th>
                  <th className="px-3 py-2 font-semibold">Hospital</th>
                  <th className="px-3 py-2 font-semibold">Exam Type</th>
                  <th className="px-3 py-2 font-semibold">Scheduled / Actual</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Report Ref.</th>
                  <th className="px-3 py-2 font-semibold">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((h) => (
                  <tr key={h.id} className="border-b border-[#EEF2F6]">
                    <td className="px-3 py-2.5 font-mono whitespace-nowrap">{h.financialYearLabel}</td>
                    <td className="px-3 py-2.5 font-medium text-[#0F1E33]">{h.hospitalName}</td>
                    <td className="px-3 py-2.5">{h.examType}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                      {formatDateIN(h.actualExamDate ?? h.allocatedDate)}
                    </td>
                    <td className="px-3 py-2.5"><StatusText value={h.completionStatus} /></td>
                    <td className="px-3 py-2.5 font-mono">{h.reportRefNumber || '—'}</td>
                    <td className="px-3 py-2.5 text-[#52637A]">{h.clinicalRemarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
