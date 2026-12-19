import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertTriangle, Check, Download, Edit2, Plus } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatCurrencyINR, formatDateIN } from '../../lib/exportUtils';
import type { AppUser, FinancialYear, Hospital, HospitalEmpanelment } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface EmpanelmentsViewProps {
  user: AppUser;
  financialYear: FinancialYear | null;
}

export function EmpanelmentsView({ user, financialYear }: EmpanelmentsViewProps) {
  const canWrite = (user.roleCode === 'super_admin' || user.roleCode === 'hr_admin') && financialYear?.status !== 'Closed';
  const [rows, setRows] = useState<HospitalEmpanelment[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<HospitalEmpanelment | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    hospitalId: 0,
    refNumber: '',
    approvalDate: '',
    effectiveFrom: financialYear?.startDate ?? '2026-04-01',
    validUpTo: financialYear?.endDate ?? '2027-03-31',
    approvedPackage: '',
    approvedRates: '',
    authorizedContact: '',
    dailyCapacity: 10,
    approvalStatus: 'Pending',
    documentName: '',
    documentMime: '',
    documentData: '',
    remarks: '',
  });

  const loadData = useCallback(async () => {
    if (!financialYear) return;
    setLoading(true);
    setError(null);
    try {
      const [eRes, hRes] = await Promise.all([
        authFetch(`/api/empanelments?financialYearId=${financialYear.id}`),
        authFetch('/api/hospitals'),
      ]);
      const eJson = await eRes.json();
      const hJson = await hRes.json();
      if (!eRes.ok) throw new Error(eJson.error || 'Failed to load empanelments.');
      setRows(eJson.empanelments || []);
      setHospitals(hJson.hospitals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load empanelments.');
    } finally {
      setLoading(false);
    }
  }, [financialYear]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError('Only PDF documents are accepted for empanelment orders.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setForm((prev) => ({
        ...prev,
        documentName: file.name,
        documentMime: 'application/pdf',
        documentData: base64,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!financialYear) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        ...form,
        financialYearId: financialYear.id,
        hospitalId: Number(form.hospitalId),
        dailyCapacity: Number(form.dailyCapacity),
        documentData: form.documentData || undefined,
        documentName: form.documentName || undefined,
        documentMime: form.documentMime || undefined,
      };
      const res = await authFetch(editing ? `/api/empanelments/${editing.id}` : '/api/empanelments', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save empanelment.');
      setModalOpen(false);
      setNotice(editing ? 'Empanelment updated.' : 'Annual empanelment registered.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const quickApprove = async (row: HospitalEmpanelment) => {
    setError(null);
    try {
      const res = await authFetch(`/api/empanelments/${row.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          approvalStatus: 'Approved',
          approvalDate: new Date().toISOString().slice(0, 10),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to approve.');
      setNotice(`${row.hospitalName} is now approved for employee allocation in FY ${financialYear?.label}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    }
  };

  const downloadDoc = async (row: HospitalEmpanelment) => {
    try {
      const res = await authFetch(`/api/empanelments/${row.id}/document`);
      if (!res.ok) throw new Error('Document unavailable.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = row.documentName || 'empanelment.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download document.');
    }
  };

  const expiring = rows.filter((r) => r.nearingExpiry);

  const columns: ColumnDef<HospitalEmpanelment>[] = [
    { key: 'refNumber', label: 'Ref. Number', mono: true, render: (r) => <span className="font-semibold text-[#0B2545]">{r.refNumber}</span> },
    {
      key: 'hospitalName',
      label: 'Hospital',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E33]">{r.hospitalName}</p>
          <p className="text-[11px] text-[#64748B]">{r.hospitalCode} · {r.approvedPackage}</p>
        </div>
      ),
      exportValue: (r) => r.hospitalName,
    },
    { key: 'effectiveFrom', label: 'Effective From', mono: true, render: (r) => formatDateIN(r.effectiveFrom), exportValue: (r) => formatDateIN(r.effectiveFrom) },
    {
      key: 'validUpTo',
      label: 'Valid Up To',
      mono: true,
      render: (r) => (
        <span className={r.nearingExpiry ? 'font-semibold text-[#B45309]' : ''}>
          {formatDateIN(r.validUpTo)}
          {r.nearingExpiry && <span className="ml-1.5 text-[10px]">({r.daysToExpiry}d left)</span>}
        </span>
      ),
      exportValue: (r) => formatDateIN(r.validUpTo),
    },
    { key: 'approvedRates', label: 'Approved Rate', align: 'right', mono: true, render: (r) => formatCurrencyINR(r.approvedRates), exportValue: (r) => r.approvedRates ?? '' },
    { key: 'dailyCapacity', label: 'Daily Cap.', align: 'right', mono: true, render: (r) => r.dailyCapacity },
    { key: 'approvalStatus', label: 'Approval Status', render: (r) => <StatusText value={r.approvalStatus} /> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {r.documentName && (
            <button type="button" onClick={() => downloadDoc(r)} className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#164E87] hover:bg-[#EAF2FA]">
              <Download className="h-3 w-3" /> Doc
            </button>
          )}
          {canWrite && r.approvalStatus === 'Pending' && (
            <button type="button" onClick={() => quickApprove(r)} className="inline-flex items-center gap-1 rounded border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-1 text-[11px] font-medium text-[#15803D] hover:bg-[#DCFCE7]">
              <Check className="h-3 w-3" /> Approve
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditing(r);
                setForm({
                  hospitalId: r.hospitalId,
                  refNumber: r.refNumber,
                  approvalDate: r.approvalDate ?? '',
                  effectiveFrom: r.effectiveFrom,
                  validUpTo: r.validUpTo,
                  approvedPackage: r.approvedPackage,
                  approvedRates: r.approvedRates ?? '',
                  authorizedContact: r.authorizedContact ?? '',
                  dailyCapacity: r.dailyCapacity,
                  approvalStatus: r.approvalStatus,
                  documentName: r.documentName ?? '',
                  documentMime: '',
                  documentData: '',
                  remarks: r.remarks ?? '',
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#334155] hover:bg-[#F4F6F9]"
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
          <h2 className="text-lg font-semibold text-[#0F1E33]">
            Annual Hospital Empanelment Register · FY {financialYear?.label}
          </h2>
          <p className="text-xs text-[#52637A]">
            Empanelments are strictly year-specific and never carry forward automatically. Only Approved hospitals can receive employee allocations.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setForm({
                hospitalId: hospitals[0]?.id ?? 0,
                refNumber: `CIAL/HR/EMP/${financialYear?.label.slice(0, 4)}/${String(rows.length + 1).padStart(3, '0')}`,
                approvalDate: new Date().toISOString().slice(0, 10),
                effectiveFrom: financialYear?.startDate ?? '2026-04-01',
                validUpTo: financialYear?.endDate ?? '2027-03-31',
                approvedPackage: 'Annual Periodic Health Checkup / Fitness Examination',
                approvedRates: '',
                authorizedContact: '',
                dailyCapacity: 10,
                approvalStatus: 'Pending',
                documentName: '',
                documentMime: '',
                documentData: '',
                remarks: '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Empanelment
          </button>
        )}
      </div>

      {expiring.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
          <span>
            {expiring.length} empanelment{expiring.length === 1 ? '' : 's'} nearing expiry within 45 days:{' '}
            {expiring.map((e) => `${e.hospitalName} (${formatDateIN(e.validUpTo)})`).join(', ')}.
          </span>
        </div>
      )}

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <DataTable
        rows={rows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search hospital, ref number, or package…"
        exportTitle={`Annual Hospital Empanelment Register (${financialYear?.label})`}
        exportFilename={`CIAL_Empanelment_${financialYear?.label}`}
        emptyTitle={`No hospitals empanelled for FY ${financialYear?.label}`}
        emptyDescription="Add fresh empanelment approvals for this financial year. Prior year approvals are never carried forward automatically."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Empanelment — ${editing.refNumber}` : `New Empanelment · FY ${financialYear?.label}`}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="empn-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Empanelment'}
            </button>
          </>
        }
      >
        <form id="empn-form" onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Hospital *</label>
            <select required disabled={Boolean(editing)} value={form.hospitalId} onChange={(e) => setForm({ ...form, hospitalId: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm disabled:bg-[#F1F5F9]">
              {hospitals.map((h) => <option key={h.id} value={h.id}>{h.hospitalCode} — {h.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Empanelment Reference No. *</label>
            <input required value={form.refNumber} onChange={(e) => setForm({ ...form, refNumber: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Approval Status *</label>
            <select value={form.approvalStatus} onChange={(e) => setForm({ ...form, approvalStatus: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Pending</option><option>Approved</option><option>Rejected</option><option>Expired</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Effective From *</label>
            <input required type="date" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Valid Up To *</label>
            <input required type="date" value={form.validUpTo} onChange={(e) => setForm({ ...form, validUpTo: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Approved Examination Package *</label>
            <input required value={form.approvedPackage} onChange={(e) => setForm({ ...form, approvedPackage: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Approved Rate (INR)</label>
            <input type="number" step="0.01" value={form.approvedRates} onChange={(e) => setForm({ ...form, approvedRates: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Daily Slot Capacity</label>
            <input type="number" min={1} max={200} value={form.dailyCapacity} onChange={(e) => setForm({ ...form, dailyCapacity: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Approval Date</label>
            <input type="date" value={form.approvalDate} onChange={(e) => setForm({ ...form, approvalDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Authorized Contact Person</label>
            <input value={form.authorizedContact} onChange={(e) => setForm({ ...form, authorizedContact: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Empanelment Order Document (PDF)</label>
            <input type="file" accept="application/pdf" onChange={handleFileChange} className="w-full text-xs text-[#52637A] file:mr-3 file:rounded file:border file:border-[#CBD5E1] file:bg-white file:px-3 file:py-1 file:text-xs file:font-medium" />
            {form.documentName && <p className="mt-1 text-[11px] text-[#15803D]">Attached: {form.documentName}</p>}
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Remarks</label>
            <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>
    </div>
  );
}
