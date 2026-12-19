import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Edit2, FileText } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type { AppUser, FinancialYear, MedicalExamination } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';
import { ReferralLetterModal } from '../ReferralLetterModal';

const EXAM_STATUSES = [
  'Not Scheduled',
  'Scheduled',
  'Hospital Confirmed',
  'Examination Completed',
  'Report Awaited',
  'Report Received',
  'Follow-up Required',
  'Cancelled',
  'Overdue',
];

export function ExaminationsView({
  user,
  financialYear,
}: {
  user: AppUser;
  financialYear: FinancialYear | null;
}) {
  const canEdit =
    ['super_admin', 'hr_admin', 'medical_officer'].includes(user.roleCode) &&
    financialYear?.status !== 'Closed';
  const canSeeClinical =
    user.roleCode === 'super_admin' || user.roleCode === 'medical_officer';

  const [rows, setRows] = useState<MedicalExamination[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<MedicalExamination | null>(null);
  const [referralId, setReferralId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    actualExamDate: '',
    completionStatus: 'Scheduled',
    reportSubmissionDate: '',
    reportRefNumber: '',
    reportStatus: 'Awaited',
    followUpRequired: false,
    clinicalRemarks: '',
    adminRemarks: '',
  });

  const loadData = useCallback(async () => {
    if (!financialYear) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ financialYearId: String(financialYear.id) });
      if (statusFilter) qs.set('status', statusFilter);
      const res = await authFetch(`/api/examinations?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load examinations.');
      setRows(json.examinations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examinations.');
    } finally {
      setLoading(false);
    }
  }, [financialYear, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/examinations/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          actualExamDate: form.actualExamDate || null,
          reportSubmissionDate: form.reportSubmissionDate || null,
          reportRefNumber: form.reportRefNumber || null,
          clinicalRemarks: canSeeClinical ? form.clinicalRemarks || null : undefined,
          adminRemarks: form.adminRemarks || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Update failed.');
      setEditing(null);
      setNotice('Medical examination register entry updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnDef<MedicalExamination>[] = [
    { key: 'serialNo', label: 'S.No.', mono: true, render: (r) => r.serialNo },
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
    { key: 'hospitalName', label: 'Hospital', render: (r) => r.hospitalName },
    { key: 'allocatedDate', label: 'Allocated Date', mono: true, render: (r) => formatDateIN(r.allocatedDate), exportValue: (r) => formatDateIN(r.allocatedDate) },
    { key: 'actualExamDate', label: 'Actual Date', mono: true, render: (r) => formatDateIN(r.actualExamDate), exportValue: (r) => formatDateIN(r.actualExamDate) },
    { key: 'completionStatus', label: 'Exam Status', render: (r) => <StatusText value={r.completionStatus} /> },
    {
      key: 'reportStatus',
      label: 'Report',
      render: (r) => (
        <div>
          <StatusText value={r.reportStatus} />
          {r.reportRefNumber && <p className="font-mono text-[10px] text-[#64748B]">{r.reportRefNumber}</p>}
        </div>
      ),
      exportValue: (r) => r.reportStatus,
    },
    { key: 'followUpRequired', label: 'Follow-up', render: (r) => (r.followUpRequired ? <span className="text-xs font-semibold text-[#C2410C]">Yes</span> : <span className="text-xs text-[#64748B]">No</span>), exportValue: (r) => (r.followUpRequired ? 'Yes' : 'No') },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {r.allocationId && (
            <button
              type="button"
              onClick={() => setReferralId(r.allocationId!)}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#164E87] hover:bg-[#EAF2FA]"
              title="Open referral letter"
            >
              <FileText className="h-3 w-3" />
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setEditing(r);
                setForm({
                  actualExamDate: r.actualExamDate ?? '',
                  completionStatus: r.completionStatus,
                  reportSubmissionDate: r.reportSubmissionDate ?? '',
                  reportRefNumber: r.reportRefNumber ?? '',
                  reportStatus: r.reportStatus,
                  followUpRequired: r.followUpRequired,
                  clinicalRemarks: r.clinicalRemarks ?? '',
                  adminRemarks: r.adminRemarks ?? '',
                });
              }}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F4F6F9]"
            >
              <Edit2 className="h-3 w-3" /> Update
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0F1E33]">
          Medical Examination Register · FY {financialYear?.label}
        </h2>
        <p className="text-xs text-[#52637A]">
          Tracks requested, allocated, and actual examination dates separately. Confidential clinical findings are restricted to Medical Section &amp; Super Admin roles.
        </p>
      </div>

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <DataTable
        rows={rows}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search employee, hospital, department or status…"
        exportTitle={`Medical Examination Register (${financialYear?.label})`}
        exportFilename={`CIAL_Exam_Register_${financialYear?.label}`}
        extraFilters={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F1E33]"
          >
            <option value="">All Statuses</option>
            {EXAM_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        }
      />

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Update Examination — ${editing?.employeeName ?? ''}`}
        subtitle={editing ? `S.No. ${editing.serialNo} · ${editing.hospitalName} · Requested: ${formatDateIN(editing.requestedDate)}` : undefined}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="exam-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Update'}
            </button>
          </>
        }
      >
        <form id="exam-form" onSubmit={handleSave} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Actual Examination Date</label>
            <input type="date" value={form.actualExamDate} onChange={(e) => setForm({ ...form, actualExamDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Completion Status</label>
            <select value={form.completionStatus} onChange={(e) => setForm({ ...form, completionStatus: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {EXAM_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Report Status</label>
            <select value={form.reportStatus} onChange={(e) => setForm({ ...form, reportStatus: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Not Due</option><option>Awaited</option><option>Received</option><option>Follow-up Required</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Report Submission Date</label>
            <input type="date" value={form.reportSubmissionDate} onChange={(e) => setForm({ ...form, reportSubmissionDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Report Reference Number</label>
            <input value={form.reportRefNumber} onChange={(e) => setForm({ ...form, reportRefNumber: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div className="flex items-end pb-1.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#334155]">
              <input type="checkbox" checked={form.followUpRequired} onChange={(e) => setForm({ ...form, followUpRequired: e.target.checked })} className="h-4 w-4 rounded border-[#CBD5E1]" />
              Follow-up Required
            </label>
          </div>
          {canSeeClinical && (
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0B2545]">
                Confidential Clinical Findings (Medical Section / Super Admin Only)
              </label>
              <textarea rows={2} value={form.clinicalRemarks} onChange={(e) => setForm({ ...form, clinicalRemarks: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Administrative Remarks</label>
            <textarea rows={2} value={form.adminRemarks} onChange={(e) => setForm({ ...form, adminRemarks: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>

      <ReferralLetterModal allocationId={referralId} onClose={() => setReferralId(null)} />
    </div>
  );
}
