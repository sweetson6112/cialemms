import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, Eye, Lock, ShieldCheck, Upload } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatBytes, formatDateIN } from '../../lib/exportUtils';
import type { AppUser, FinancialYear, MedicalExamination, MedicalReportRecord } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface AccessLog {
  id: number;
  userEmail: string;
  action: string;
  ipAddress: string | null;
  createdAt: string;
}

export function MedicalReportsView({
  user,
  financialYear,
}: {
  user: AppUser;
  financialYear: FinancialYear | null;
}) {
  const canUpload =
    ['super_admin', 'medical_officer'].includes(user.roleCode) &&
    financialYear?.status !== 'Closed';
  const canAccessFiles =
    user.roleCode === 'super_admin' || user.roleCode === 'medical_officer';

  const [reports, setReports] = useState<MedicalReportRecord[]>([]);
  const [exams, setExams] = useState<MedicalExamination[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [logsOpen, setLogsOpen] = useState(false);
  const [logsTarget, setLogsTarget] = useState<MedicalReportRecord | null>(null);
  const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);

  const [form, setForm] = useState({
    examinationId: 0,
    reportRefNumber: '',
    receiptDate: new Date().toISOString().slice(0, 10),
    fitnessStatus: 'Fit',
    summaryNote: '',
    followUpRequired: false,
    fileName: '',
    fileData: '',
  });

  const loadData = useCallback(async () => {
    if (!financialYear) return;
    setLoading(true);
    setError(null);
    try {
      const [rRes, eRes] = await Promise.all([
        authFetch(`/api/medical-reports?financialYearId=${financialYear.id}`),
        authFetch(`/api/examinations?financialYearId=${financialYear.id}`),
      ]);
      const rJson = await rRes.json();
      const eJson = await eRes.json();
      if (!rRes.ok) throw new Error(rJson.error || 'Failed to load medical reports.');
      setReports(rJson.reports || []);
      setExams(eJson.examinations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load medical reports.');
    } finally {
      setLoading(false);
    }
  }, [financialYear]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setError('Only PDF files are accepted for confidential medical reports.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      setForm((prev) => ({ ...prev, fileName: file.name, fileData: base64 }));
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.fileData) {
      setError('Please select a PDF report file to upload.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/medical-reports', {
        method: 'POST',
        body: JSON.stringify({
          examinationId: Number(form.examinationId),
          reportRefNumber: form.reportRefNumber,
          receiptDate: form.receiptDate,
          fileName: form.fileName,
          mimeType: 'application/pdf',
          fileData: form.fileData,
          fitnessStatus: form.fitnessStatus,
          summaryNote: form.summaryNote || null,
          followUpRequired: form.followUpRequired,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed.');
      setUploadOpen(false);
      setNotice(`Medical report ${json.report.reportRefNumber} securely stored and linked.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSaving(false);
    }
  };

  const downloadReport = async (rep: MedicalReportRecord, inline = false) => {
    try {
      const res = await authFetch(
        `/api/medical-reports/${rep.id}/download${inline ? '?mode=inline' : ''}`,
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || 'Access denied.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (inline) {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = rep.fileName;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to access report.');
    }
  };

  const openLogs = async (rep: MedicalReportRecord) => {
    setLogsTarget(rep);
    setLogsOpen(true);
    try {
      const res = await authFetch(`/api/medical-reports/${rep.id}/access-logs`);
      const json = await res.json();
      setAccessLogs(json.logs || []);
    } catch {
      setAccessLogs([]);
    }
  };

  const pendingExams = exams.filter(
    (ex) => ex.completionStatus !== 'Cancelled' && ex.reportStatus !== 'Received',
  );

  const columns: ColumnDef<MedicalReportRecord>[] = [
    { key: 'reportRefNumber', label: 'Report Ref.', mono: true, render: (r) => <span className="font-semibold text-[#0B2545]">{r.reportRefNumber}</span> },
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
    { key: 'receiptDate', label: 'Receipt Date', mono: true, render: (r) => formatDateIN(r.receiptDate), exportValue: (r) => formatDateIN(r.receiptDate) },
    { key: 'fileSize', label: 'File Size', align: 'right', mono: true, render: (r) => formatBytes(r.fileSize), exportValue: (r) => formatBytes(r.fileSize) },
    { key: 'fitnessStatus', label: 'Fitness Outcome', render: (r) => <StatusText value={r.fitnessStatus} /> },
    {
      key: 'actions',
      label: 'Confidential Access',
      align: 'right',
      sortable: false,
      render: (r) =>
        canAccessFiles ? (
          <div className="inline-flex items-center gap-1.5">
            <button type="button" onClick={() => downloadReport(r, false)} className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#164E87] hover:bg-[#EAF2FA]">
              <Download className="h-3 w-3" /> PDF
            </button>
            <button type="button" onClick={() => openLogs(r)} className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#334155] hover:bg-[#F4F6F9]">
              <Eye className="h-3 w-3" /> Logs
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
            <Lock className="h-3 w-3" /> Restricted
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F1E33]">
            Medical Report Management · FY {financialYear?.label}
          </h2>
          <p className="text-xs text-[#52637A]">
            Protected PDF repository with authenticated access checks, zero public URLs, and full upload/download audit logs.
          </p>
        </div>
        {canUpload && (
          <button
            type="button"
            disabled={pendingExams.length === 0}
            onClick={() => {
              setForm({
                examinationId: pendingExams[0]?.id ?? 0,
                reportRefNumber: '',
                receiptDate: new Date().toISOString().slice(0, 10),
                fitnessStatus: 'Fit',
                summaryNote: '',
                followUpRequired: false,
                fileName: '',
                fileData: '',
              });
              setUploadOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-45"
          >
            <Upload className="h-3.5 w-3.5" /> Upload PDF Report
          </button>
        )}
      </div>

      {!canAccessFiles && (
        <div className="flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-3 text-xs text-[#475569]">
          <ShieldCheck className="h-4 w-4 text-[#164E87]" />
          <span>
            Detailed medical findings and PDF report downloads are restricted to Medical Section Officers and Super Administrators for confidentiality compliance.
          </span>
        </div>
      )}

      {pendingExams.length > 0 && (
        <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E]">
          <strong>{pendingExams.length}</strong> examination record{pendingExams.length === 1 ? '' : 's'} still awaiting finalized medical reports in FY {financialYear?.label}.
        </div>
      )}

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <DataTable
        rows={reports}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search report ref., employee, or hospital…"
        exportTitle={`Medical Report Receipt Register (${financialYear?.label})`}
        exportFilename={`CIAL_Medical_Reports_${financialYear?.label}`}
      />

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Confidential Medical Report (PDF)"
        subtitle="Files are validated for authentic PDF format and stored securely in PostgreSQL with full access logging."
        maxWidthClass="max-w-xl"
        footer={
          <>
            <button type="button" onClick={() => setUploadOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="rep-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Uploading…' : 'Save Confidential Report'}
            </button>
          </>
        }
      >
        <form id="rep-form" onSubmit={handleUpload} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Link to Examination Record *</label>
            <select required value={form.examinationId} onChange={(e) => setForm({ ...form, examinationId: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {pendingExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  S.No. {ex.serialNo} — {ex.employeeName} (Emp. {ex.employeeId}) · {ex.hospitalName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Report Ref. Number *</label>
              <input required value={form.reportRefNumber} onChange={(e) => setForm({ ...form, reportRefNumber: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Receipt Date *</label>
              <input required type="date" value={form.receiptDate} onChange={(e) => setForm({ ...form, receiptDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Fitness Determination</label>
              <select value={form.fitnessStatus} onChange={(e) => setForm({ ...form, fitnessStatus: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
                <option>Fit</option><option>Fit with Remarks</option><option>Temporarily Unfit</option><option>Review Required</option><option>Pending Review</option>
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#334155]">
                <input type="checkbox" checked={form.followUpRequired} onChange={(e) => setForm({ ...form, followUpRequired: e.target.checked })} className="h-4 w-4" />
                Follow-up Required
              </label>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Medical Summary Note (Confidential)</label>
            <textarea rows={2} value={form.summaryNote} onChange={(e) => setForm({ ...form, summaryNote: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">PDF Report File (max 10 MB) *</label>
            <input required type="file" accept="application/pdf" onChange={handleFile} className="w-full text-xs text-[#52637A] file:mr-3 file:rounded file:border file:border-[#CBD5E1] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium" />
            {form.fileName && <p className="mt-1 text-[11px] text-[#15803D]">Ready: {form.fileName}</p>}
          </div>
        </form>
      </Modal>

      <Modal
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        title={`Document Access Audit Log — ${logsTarget?.reportRefNumber ?? ''}`}
        subtitle={logsTarget?.fileName}
        maxWidthClass="max-w-lg"
      >
        {accessLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">No access events recorded.</p>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DDE3EC] bg-[#F8FAFC]">
                <th className="px-3 py-2 font-semibold">Action</th>
                <th className="px-3 py-2 font-semibold">User Email</th>
                <th className="px-3 py-2 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {accessLogs.map((l) => (
                <tr key={l.id} className="border-b border-[#EEF2F6]">
                  <td className="px-3 py-2 font-mono font-semibold text-[#164E87]">{l.action}</td>
                  <td className="px-3 py-2">{l.userEmail}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[#64748B]">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}
