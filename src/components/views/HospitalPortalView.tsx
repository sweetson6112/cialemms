import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Building2, CheckCircle2, Eye, FileUp } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type { AppUser, FinancialYear, Hospital } from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

interface PortalExaminationRow {
  id: number;
  serialNo: number;
  financialYearId: number;
  financialYearLabel: string;
  requestNumber: string;
  allocationRef: string | null;
  examTime: string | null;
  employeeId: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  hospitalId: number;
  hospitalName: string;
  requestedDate: string;
  allocatedDate: string | null;
  actualExamDate: string | null;
  examType: string;
  completionStatus: string;
  reportStatus: string;
  reportSubmissionDate: string | null;
  reportRefNumber: string | null;
  followUpRequired: boolean;
  hospitalAcknowledgedAt: string | null;
  hospitalAcknowledgedBy: string | null;
  hospitalAcknowledgementNote: string | null;
  latestReportId: number | null;
  latestReportFileName: string | null;
  latestReportRef: string | null;
  latestReportDate: string | null;
  latestFitnessStatus: string | null;
}

export function HospitalPortalView({
  user,
  financialYear,
}: {
  user: AppUser;
  financialYear: FinancialYear | null;
}) {
  const isHospitalStaff = user.roleCode === 'hospital_staff';
  const [rows, setRows] = useState<PortalExaminationRow[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>(
    isHospitalStaff && user.hospitalId ? String(user.hospitalId) : '',
  );
  const [filterTab, setFilterTab] = useState<'all' | 'pending' | 'acknowledged' | 'reported'>('all');
  const [loading, setLoading] = useState(true);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Acknowledge Visit Modal
  const [ackRow, setAckRow] = useState<PortalExaminationRow | null>(null);
  const [ackDate, setAckDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ackFollowUp, setAckFollowUp] = useState(false);
  const [ackNote, setAckNote] = useState('');
  const [savingAck, setSavingAck] = useState(false);

  // Attach Report Modal
  const [uploadRow, setUploadRow] = useState<PortalExaminationRow | null>(null);
  const [reportRefNumber, setReportRefNumber] = useState('');
  const [receiptDate, setReceiptDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [fitnessStatus, setFitnessStatus] = useState('Pending Review');
  const [summaryNote, setSummaryNote] = useState('');
  const [uploadFollowUp, setUploadFollowUp] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileData, setFileData] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!isHospitalStaff) {
      authFetch('/api/hospitals')
        .then((r) => r.json())
        .then((j) => setHospitals(j.hospitals || []))
        .catch(() => {});
    }
  }, [isHospitalStaff]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setWarning(null);
    try {
      const qs = new URLSearchParams();
      if (financialYear?.id) qs.set('financialYearId', String(financialYear.id));
      if (!isHospitalStaff && selectedHospitalId) qs.set('hospitalId', selectedHospitalId);
      const res = await authFetch(`/api/hospital-portal/examinations?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to load referred examinations.');
      setRows(json.examinations || []);
      if (json.warning) setWarning(json.warning);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load referred examinations.');
    } finally {
      setLoading(false);
    }
  }, [financialYear?.id, isHospitalStaff, selectedHospitalId]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredRows = useMemo(() => {
    if (filterTab === 'pending') {
      return rows.filter(
        (r) => !r.hospitalAcknowledgedAt && !['Examination Completed', 'Report Received', 'Cancelled'].includes(r.completionStatus),
      );
    }
    if (filterTab === 'acknowledged') {
      return rows.filter(
        (r) => Boolean(r.hospitalAcknowledgedAt || r.completionStatus === 'Examination Completed') && !r.latestReportId,
      );
    }
    if (filterTab === 'reported') {
      return rows.filter((r) => Boolean(r.latestReportId || r.reportStatus === 'Received'));
    }
    return rows;
  }, [rows, filterTab]);

  const stats = useMemo(() => {
    const total = rows.filter((r) => r.completionStatus !== 'Cancelled').length;
    const pendingVisit = rows.filter(
      (r) => !r.hospitalAcknowledgedAt && !['Examination Completed', 'Report Received', 'Cancelled'].includes(r.completionStatus),
    ).length;
    const acknowledged = rows.filter(
      (r) => Boolean(r.hospitalAcknowledgedAt || r.completionStatus === 'Examination Completed' || r.completionStatus === 'Report Received'),
    ).length;
    const reported = rows.filter((r) => Boolean(r.latestReportId || r.reportStatus === 'Received')).length;
    return { total, pendingVisit, acknowledged, reported };
  }, [rows]);

  const openAckModal = (r: PortalExaminationRow) => {
    setError(null);
    setAckRow(r);
    setAckDate(r.actualExamDate || new Date().toISOString().slice(0, 10));
    setAckFollowUp(r.followUpRequired);
    setAckNote(r.hospitalAcknowledgementNote ?? '');
  };

  const handleAcknowledge = async (e: FormEvent) => {
    e.preventDefault();
    if (!ackRow) return;
    setSavingAck(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/hospital-portal/examinations/${ackRow.id}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({
          actualExamDate: ackDate,
          followUpRequired: ackFollowUp,
          note: ackNote.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to mark visit acknowledgement.');
      setNotice(`Marked ${ackRow.employeeName} (Emp. No.: ${ackRow.employeeId}) as visited/examined on ${formatDateIN(ackDate)}. CIAL HR has been notified.`);
      setAckRow(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save acknowledgement.');
    } finally {
      setSavingAck(false);
    }
  };

  const openUploadModal = (r: PortalExaminationRow) => {
    setError(null);
    setUploadRow(r);
    setReportRefNumber(r.reportRefNumber || `${r.allocationRef ? `${r.allocationRef}-RPT` : `RPT-${r.employeeId}`}`);
    setReceiptDate(new Date().toISOString().slice(0, 10));
    setFitnessStatus('Pending Review');
    setSummaryNote('');
    setUploadFollowUp(r.followUpRequired);
    setFileName('');
    setFileData('');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a valid PDF document (.pdf).');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('PDF file exceeds the 10 MB maximum size limit.');
      e.target.value = '';
      return;
    }
    setError(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setFileData(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleUploadReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadRow) return;
    if (!fileData || !fileName) {
      setError('Please choose a PDF medical report to attach.');
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/medical-reports', {
        method: 'POST',
        body: JSON.stringify({
          examinationId: uploadRow.id,
          reportRefNumber: reportRefNumber.trim(),
          receiptDate,
          fileName,
          mimeType: 'application/pdf',
          fileData,
          fitnessStatus,
          summaryNote: summaryNote.trim() || null,
          followUpRequired: uploadFollowUp,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to upload PDF report.');
      setNotice(`Attached examination report ${reportRefNumber} (${fileName}) for ${uploadRow.employeeName}. CIAL has been notified.`);
      setUploadRow(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleViewPdf = async (reportId: number, name: string) => {
    setError(null);
    try {
      const res = await authFetch(`/api/medical-reports/${reportId}/download?mode=inline`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Unable to open report.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to view PDF report.');
    }
  };

  const columns: ColumnDef<PortalExaminationRow>[] = [
    {
      key: 'allocationRef',
      label: 'Referral Ref.',
      mono: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0B2545]">{r.allocationRef || r.requestNumber}</p>
          <p className="text-[11px] text-[#64748B]">{r.hospitalName}</p>
        </div>
      ),
      exportValue: (r) => r.allocationRef || r.requestNumber,
    },
    {
      key: 'employeeName',
      label: 'Employee',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E33]">{r.employeeName}</p>
          <p className="text-[11px] text-[#64748B]">
            <span className="font-mono">{r.employeeId}</span> · {r.departmentName}
          </p>
        </div>
      ),
      exportValue: (r) => `${r.employeeName} (${r.employeeId})`,
    },
    {
      key: 'allocatedDate',
      label: 'Scheduled',
      mono: true,
      render: (r) => (
        <div>
          <p>{formatDateIN(r.allocatedDate || r.requestedDate)}</p>
          <p className="text-[11px] text-[#64748B]">{r.examTime || r.examType}</p>
        </div>
      ),
      exportValue: (r) => r.allocatedDate || r.requestedDate,
    },
    {
      key: 'completionStatus',
      label: 'Visit / Exam Status',
      render: (r) => (
        <div>
          <StatusText value={r.completionStatus} />
          {r.hospitalAcknowledgedAt && (
            <p className="mt-0.5 text-[10px] text-[#15803D]">
              Acknowledged {r.actualExamDate ? formatDateIN(r.actualExamDate) : ''}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'reportStatus',
      label: 'Report',
      render: (r) => (
        <div>
          <StatusText value={r.latestReportId ? 'Received' : r.reportStatus} />
          {r.latestReportFileName && (
            <p className="mt-0.5 max-w-[160px] truncate font-mono text-[10px] text-[#475569]">
              {r.latestReportFileName}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Hospital Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
          {r.completionStatus !== 'Cancelled' && (
            <>
              <button
                type="button"
                onClick={() => openAckModal(r)}
                className="inline-flex items-center gap-1 rounded border border-[#164E87] bg-white px-2.5 py-1 text-[11px] font-medium text-[#164E87] hover:bg-[#EAF2FA] whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {r.hospitalAcknowledgedAt ? 'Update Visit' : 'Mark Visited'}
              </button>
              <button
                type="button"
                onClick={() => openUploadModal(r)}
                className="inline-flex items-center gap-1 rounded bg-[#164E87] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#0B2545] whitespace-nowrap"
              >
                <FileUp className="h-3.5 w-3.5" />
                {r.latestReportId ? 'Replace PDF' : 'Attach Report'}
              </button>
            </>
          )}
          {r.latestReportId && (
            <button
              type="button"
              onClick={() => handleViewPdf(r.latestReportId!, r.latestReportFileName || 'report.pdf')}
              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#334155] hover:bg-[#F4F6F9] whitespace-nowrap"
              title="Open PDF Report"
            >
              <Eye className="h-3.5 w-3.5" /> View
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
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[#0F1E33]">
            <Building2 className="h-5 w-5 text-[#164E87]" />
            {isHospitalStaff ? user.hospitalName || 'Hospital Coordinator Desk' : 'Hospital Coordinator Portal'}
          </h2>
          <p className="text-xs text-[#52637A]">
            Acknowledge employee visits/examinations and attach signed PDF medical examination reports for{' '}
            <span className="font-mono font-semibold text-[#0B2545]">{financialYear?.label ?? 'all years'}</span>.
          </p>
        </div>

        {!isHospitalStaff && (
          <select
            value={selectedHospitalId}
            onChange={(e) => setSelectedHospitalId(e.target.value)}
            className="rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F1E33]"
          >
            <option value="">All Empaneled Hospitals</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
        )}
      </div>

      {warning && (
        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
          {warning}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Total Referred</p>
          <p className="mt-0.5 font-mono text-xl font-semibold text-[#0B2545] tabular-nums">{stats.total}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Pending Visit</p>
          <p className="mt-0.5 font-mono text-xl font-semibold text-[#B45309] tabular-nums">{stats.pendingVisit}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Visited / Acknowledged</p>
          <p className="mt-0.5 font-mono text-xl font-semibold text-[#164E87] tabular-nums">{stats.acknowledged}</p>
        </div>
        <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
          <p className="text-[11px] text-[#64748B]">Reports Attached</p>
          <p className="mt-0.5 font-mono text-xl font-semibold text-[#15803D] tabular-nums">{stats.reported}</p>
        </div>
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#DDE3EC] bg-[#EEF2F6] p-1">
        {([
          ['all', 'All Referrals'],
          ['pending', 'Pending Visit'],
          ['acknowledged', 'Visited · Report Due'],
          ['reported', 'Report Attached'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterTab(key)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              filterTab === key ? 'bg-white text-[#0B2545] shadow-xs' : 'text-[#52637A] hover:text-[#0F1E33]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <DataTable
        rows={filteredRows}
        columns={columns}
        loading={loading}
        exportTitle="Hospital Referred Employees"
        exportFilename="CIAL_Hospital_Portal"
      />

      {/* Acknowledge Visit / Examination Modal */}
      <Modal
        open={Boolean(ackRow)}
        onClose={() => setAckRow(null)}
        title="Acknowledge Employee Visit / Examination"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAckRow(null)}
              className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="hospital-ack-form"
              disabled={savingAck}
              className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-60"
            >
              {savingAck ? 'Saving…' : 'Confirm Visit / Examined'}
            </button>
          </>
        }
      >
        {ackRow && (
          <form id="hospital-ack-form" onSubmit={handleAcknowledge} className="space-y-4">
            <div className="rounded-md bg-[#F8FAFC] p-3 text-xs text-[#334155]">
              <p className="font-semibold text-[#0B2545]">{ackRow.employeeName}</p>
              <p className="mt-0.5">
                Emp. No.: <span className="font-mono">{ackRow.employeeId}</span> · {ackRow.departmentName}
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">{ackRow.allocationRef || ackRow.requestNumber}</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Date Visited / Examined *</label>
              <input
                required
                type="date"
                value={ackDate}
                onChange={(e) => setAckDate(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Hospital Coordinator Remarks</label>
              <textarea
                rows={3}
                placeholder="Optional note (e.g. All diagnostic tests completed; signed report expected within 2 days)"
                value={ackNote}
                onChange={(e) => setAckNote(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#334155]">
              <input
                type="checkbox"
                checked={ackFollowUp}
                onChange={(e) => setAckFollowUp(e.target.checked)}
                className="rounded border-[#94A3B8] accent-[#164E87]"
              />
              Requires follow-up visit / additional tests
            </label>
          </form>
        )}
      </Modal>

      {/* Attach PDF Report Modal */}
      <Modal
        open={Boolean(uploadRow)}
        onClose={() => setUploadRow(null)}
        title="Attach Examination Report (PDF)"
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setUploadRow(null)}
              className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="hospital-upload-form"
              disabled={uploading}
              className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-60"
            >
              {uploading ? 'Uploading…' : 'Upload Report PDF'}
            </button>
          </>
        }
      >
        {uploadRow && (
          <form id="hospital-upload-form" onSubmit={handleUploadReport} className="space-y-4">
            <div className="rounded-md bg-[#F8FAFC] p-3 text-xs text-[#334155]">
              <p className="font-semibold text-[#0B2545]">{uploadRow.employeeName}</p>
              <p className="mt-0.5">
                Emp. No.: <span className="font-mono">{uploadRow.employeeId}</span> · {uploadRow.examType}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#334155]">Report Reference No. *</label>
                <input
                  required
                  value={reportRefNumber}
                  onChange={(e) => setReportRefNumber(e.target.value)}
                  className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#334155]">Report Date *</label>
                <input
                  required
                  type="date"
                  value={receiptDate}
                  onChange={(e) => setReceiptDate(e.target.value)}
                  className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Fitness Assessment Status</label>
              <select
                value={fitnessStatus}
                onChange={(e) => setFitnessStatus(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
              >
                <option value="Pending Review">Pending Review by CIAL Medical Officer</option>
                <option value="Fit">Fit</option>
                <option value="Fit with Remarks">Fit with Remarks</option>
                <option value="Temporarily Unfit">Temporarily Unfit</option>
                <option value="Review Required">Review Required</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Signed PDF Report File (max 10 MB) *</label>
              <input
                required
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleFileChange}
                className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-2 text-xs file:mr-3 file:rounded file:border-0 file:bg-[#EAF2FA] file:px-3 file:py-1 file:text-xs file:font-medium file:text-[#164E87]"
              />
              {fileName && <p className="mt-1 font-mono text-[11px] text-[#15803D]">Selected: {fileName}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Summary Note (optional)</label>
              <textarea
                rows={2}
                value={summaryNote}
                onChange={(e) => setSummaryNote(e.target.value)}
                placeholder="Optional note for CIAL Medical Section Officer"
                className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#334155]">
              <input
                type="checkbox"
                checked={uploadFollowUp}
                onChange={(e) => setUploadFollowUp(e.target.checked)}
                className="rounded border-[#94A3B8] accent-[#164E87]"
              />
              Follow-up required
            </label>
          </form>
        )}
      </Modal>
    </div>
  );
}
