import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit2, History, Plus } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type { AppUser, Hospital } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

const EMPTY = {
  name: '',
  address: '',
  district: 'Ernakulam',
  state: 'Kerala',
  contactPerson: '',
  contactNumber: '',
  email: '',
  registrationDetails: '',
  specialties: '',
  category: 'Multi-Specialty',
  bankDetails: '',
  remarks: '',
  status: 'Active',
};

export function HospitalsView({ user }: { user: AppUser }) {
  const canWrite = user.roleCode === 'super_admin' || user.roleCode === 'hr_admin';
  const [rows, setRows] = useState<Hospital[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Hospital | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [historyHospital, setHistoryHospital] = useState<Hospital | null>(null);

  const loadHospitals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/hospitals');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load hospitals.');
      setRows(json.hospitals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hospitals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHospitals();
  }, [loadHospitals]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(editing ? `/api/hospitals/${editing.id}` : '/api/hospitals', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save hospital.');
      setModalOpen(false);
      setNotice(editing ? 'Hospital updated successfully.' : 'Hospital registered successfully.');
      await loadHospitals();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save hospital.');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<Hospital>[] = [
    { key: 'hospitalCode', label: 'Hospital ID', mono: true, render: (r) => <span className="font-semibold text-[#0B2545]">{r.hospitalCode}</span> },
    {
      key: 'name',
      label: 'Hospital Name',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E33]">{r.name}</p>
          <p className="text-[11px] text-[#64748B] truncate max-w-xs">{r.address}, {r.district}</p>
        </div>
      ),
      exportValue: (r) => r.name,
    },
    { key: 'contactPerson', label: 'Contact Person', render: (r) => r.contactPerson || '—' },
    { key: 'contactNumber', label: 'Phone', mono: true, render: (r) => r.contactNumber || '—' },
    { key: 'category', label: 'Category', render: (r) => r.category },
    { key: 'totalExaminations', label: 'Total Exams', align: 'right', mono: true, render: (r) => r.totalExaminations ?? 0 },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setHistoryHospital(r)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#164E87] hover:bg-[#EAF2FA]"
          >
            <History className="h-3 w-3" /> Years
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditing(r);
                setForm({
                  name: r.name,
                  address: r.address,
                  district: r.district,
                  state: r.state,
                  contactPerson: r.contactPerson ?? '',
                  contactNumber: r.contactNumber ?? '',
                  email: r.email ?? '',
                  registrationDetails: r.registrationDetails ?? '',
                  specialties: r.specialties ?? '',
                  category: r.category,
                  bankDetails: r.bankDetails ?? '',
                  remarks: r.remarks ?? '',
                  status: r.status,
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F4F6F9]"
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
          <h2 className="text-lg font-semibold text-[#0F1E33]">Empanelled Hospital Master</h2>
          <p className="text-xs text-[#52637A]">
            Master directory of hospitals. Annual empanelment approvals are controlled separately per financial year.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => { setEditing(null); setForm(EMPTY); setModalOpen(true); }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Hospital
          </button>
        )}
      </div>

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <DataTable
        rows={rows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search hospital name, code or district…"
        exportTitle="Hospital Master Register"
        exportFilename="CIAL_Hospital_Master"
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Hospital — ${editing.hospitalCode}` : 'Register New Hospital'}
        subtitle="Hospital ID is auto-generated upon creation."
        maxWidthClass="max-w-3xl"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="hosp-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Register Hospital'}
            </button>
          </>
        }
      >
        <form id="hosp-form" onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Hospital Name *</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Full Address *</label>
            <input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">District *</label>
            <input required value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">State *</label>
            <input required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Contact Person</label>
            <input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Contact Number</label>
            <input value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Email Address</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Registration Details</label>
            <input value={form.registrationDetails} onChange={(e) => setForm({ ...form, registrationDetails: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Hospital Category</label>
            <input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Status</label>
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Active</option><option>Inactive</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Specialties / Facilities</label>
            <textarea rows={2} value={form.specialties} onChange={(e) => setForm({ ...form, specialties: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Bank / Payment Details</label>
            <input value={form.bankDetails} onChange={(e) => setForm({ ...form, bankDetails: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Remarks</label>
            <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyHospital)}
        onClose={() => setHistoryHospital(null)}
        title={`Empanelment History — ${historyHospital?.name ?? ''}`}
        subtitle={`Total historical examinations conducted: ${historyHospital?.totalExaminations ?? 0}`}
        maxWidthClass="max-w-xl"
      >
        {(historyHospital?.empanelmentHistory ?? []).length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">No annual empanelment records found.</p>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DDE3EC] bg-[#F8FAFC]">
                <th className="px-3 py-2 font-semibold">Financial Year</th>
                <th className="px-3 py-2 font-semibold">Valid Up To</th>
                <th className="px-3 py-2 font-semibold">Approval Status</th>
              </tr>
            </thead>
            <tbody>
              {historyHospital?.empanelmentHistory?.map((h, i) => (
                <tr key={i} className="border-b border-[#EEF2F6]">
                  <td className="px-3 py-2.5 font-mono font-medium">{h.financialYearLabel}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">{formatDateIN(h.validUpTo)}</td>
                  <td className="px-3 py-2.5"><StatusText value={h.approvalStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}
