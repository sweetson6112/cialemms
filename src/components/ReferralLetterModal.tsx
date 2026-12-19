import { useEffect, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatDateIN, generateReferralLetterPdf } from '../lib/exportUtils';

interface ReferralData {
  id: number;
  allocationRef: string;
  referralDate: string | null;
  allocationDate: string;
  confirmedDate: string | null;
  requestedDate: string;
  examTime: string | null;
  modeOfSubmission: string | null;
  signatoryName: string | null;
  signatoryDesignation: string | null;
  employeeId: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  hospitalName: string;
  hospitalAddress: string;
  hospitalDistrict: string;
  hospitalState: string;
  examType: string;
  purpose: string;
  financialYearLabel: string;
}

interface ReferralLetterModalProps {
  allocationId: number | null;
  onClose: () => void;
}

export function ReferralLetterModal({ allocationId, onClose }: ReferralLetterModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referral, setReferral] = useState<ReferralData | null>(null);
  const [org, setOrg] = useState<Record<string, string>>({});

  // Editable preview fields for last-minute tailoring before print/PDF
  const [signatoryName, setSignatoryName] = useState('Lija William');
  const [signatoryDesignation, setSignatoryDesignation] = useState('Superintendent – HR & Admin Department');
  const [modeOfSubmission, setModeOfSubmission] = useState('Hand-delivered by the employee upon reporting');

  useEffect(() => {
    if (!allocationId) return;
    let active = true;
    setLoading(true);
    setError(null);
    authFetch(`/api/allocations/${allocationId}/referral`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load referral letter.');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setReferral(data.referral);
        setOrg(data.organization || {});
        setSignatoryName(
          data.referral.signatoryName || data.organization?.referral_signatory_name || 'Lija William',
        );
        setSignatoryDesignation(
          data.referral.signatoryDesignation ||
            data.organization?.referral_signatory_designation ||
            'Superintendent – HR & Admin Department',
        );
        setModeOfSubmission(
          data.referral.modeOfSubmission || 'Hand-delivered by the employee upon reporting',
        );
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load referral letter.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [allocationId]);

  if (!allocationId) return null;

  const orgName = org.org_name || 'COCHIN INTERNATIONAL AIRPORT LIMITED (CIAL)';
  const orgDept = org.org_department || 'Human Resources & Administration Department';
  const orgAddress = org.org_address || 'Kochi Airport P.O., Nedumbassery, Ernakulam – 683111, Kerala';
  const examDate = referral?.confirmedDate || referral?.requestedDate || '';
  const refDate = referral?.referralDate || referral?.allocationDate || new Date().toISOString().slice(0, 10);

  const handleDownloadPdf = () => {
    if (!referral) return;
    generateReferralLetterPdf({
      orgName,
      orgDept,
      orgAddress,
      refNo: referral.allocationRef,
      referralDate: refDate,
      hospitalName: referral.hospitalName,
      hospitalAddress: referral.hospitalAddress,
      hospitalDistrict: referral.hospitalDistrict,
      hospitalState: referral.hospitalState,
      examDate,
      employeeName: referral.employeeName,
      employeeNo: referral.employeeId,
      designation: referral.designation,
      departmentName: referral.departmentName,
      examPurpose: referral.purpose || referral.examType,
      modeOfSubmission,
      signatoryName,
      signatoryDesignation,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2545]/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col rounded-lg border border-[#DDE3EC] bg-white shadow-2xl print-surface">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDE3EC] bg-[#F8FAFC] px-6 py-3.5 no-print rounded-t-lg">
          <div>
            <h2 className="text-sm font-semibold text-[#0F1E33]">
              Official Hospital Referral Letter
            </h2>
            <p className="text-xs text-[#52637A]">
              {referral ? `Ref. ${referral.allocationRef} · ${referral.employeeName}` : 'Loading letter preview…'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!referral}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F1E33] hover:bg-[#F4F6F9] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#164E87]" />
              Download A4 PDF
            </button>
            <button
              type="button"
              disabled={!referral}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Letter
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-[#52637A] hover:bg-[#E2E8F0] hover:text-[#0F1E33]"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Editable quick options (hidden when printed) */}
        {referral && (
          <div className="grid grid-cols-1 gap-3 border-b border-[#DDE3EC] bg-[#F4F6F9] px-6 py-3 sm:grid-cols-3 no-print">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#475569]">Signatory Name</label>
              <input
                type="text"
                value={signatoryName}
                onChange={(e) => setSignatoryName(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0F1E33]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#475569]">Signatory Designation</label>
              <input
                type="text"
                value={signatoryDesignation}
                onChange={(e) => setSignatoryDesignation(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0F1E33]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#475569]">Mode of Submission</label>
              <input
                type="text"
                value={modeOfSubmission}
                onChange={(e) => setModeOfSubmission(e.target.value)}
                className="w-full rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#0F1E33]"
              />
            </div>
          </div>
        )}

        {/* Letterhead preview matching attached PDF */}
        <div className="flex-1 overflow-y-auto bg-[#E8EDF3] p-6 print:bg-white print:p-0">
          {loading && (
            <div className="mx-auto max-w-[210mm] rounded bg-white p-12 text-center text-sm text-[#52637A] shadow">
              Preparing CIAL referral letter…
            </div>
          )}
          {error && (
            <div className="mx-auto max-w-[210mm] rounded border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]">
              {error}
            </div>
          )}
          {referral && (
            <div className="mx-auto max-w-[210mm] bg-white px-12 py-12 text-[#111827] shadow-md print:shadow-none print:px-6 print:py-4">
              {/* Official Header */}
              <div className="text-center">
                <h1 className="text-[17px] font-bold tracking-wide text-[#0F2656]">
                  {orgName}
                </h1>
                <p className="mt-1 text-[12px] text-[#374151]">{orgDept}</p>
                <p className="text-[12px] text-[#374151]">{orgAddress}</p>
              </div>
              <hr className="my-5 border-t-2 border-[#0F2656]" />

              {/* Ref & Date */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold text-[#0F172A]">
                <span>Ref. No.: <span className="font-mono">{referral.allocationRef}</span></span>
                <span>Date: <span className="tabular-nums">{formatDateIN(refDate)}</span></span>
              </div>

              {/* Recipient */}
              <div className="mt-6 text-[13px] leading-relaxed text-[#111827]">
                <p className="font-semibold">To,</p>
                <p>The Medical Superintendent / Head – Corporate &amp; Executive Health Checkup,</p>
                <p className="font-semibold">{referral.hospitalName},</p>
                <p>{referral.hospitalAddress},</p>
                <p>
                  {referral.hospitalDistrict} – {referral.hospitalState}
                </p>
              </div>

              {/* Subject */}
              <p className="mt-6 text-[13px] font-bold text-[#0F172A] underline underline-offset-4">
                Subject: Referral for Staff Medical Examination on {formatDateIN(examDate)} –{' '}
                {referral.employeeName} (Emp. No.: {referral.employeeId})
              </p>

              {/* Salutation & Body */}
              <p className="mt-5 text-[13px]">Dear Sir/Madam,</p>
              <p className="mt-3 text-[13px] leading-relaxed text-[#1F2937]">
                With reference to the corporate medical tie-up between Cochin International Airport
                Limited (CIAL) and {referral.hospitalName}, we request you to kindly conduct the
                medical examination for our staff member,{' '}
                <strong className="font-semibold text-[#0F172A]">
                  {referral.employeeName} (Employee No.: {referral.employeeId})
                </strong>
                , scheduled on <strong className="font-semibold">{formatDateIN(examDate)}</strong>.
                This referral letter is being handed over directly by the employee at the time of
                reporting.
              </p>

              {/* Details Table */}
              <p className="mt-5 mb-2 text-[13px] font-semibold text-[#0F172A]">
                Employee &amp; Examination Details:
              </p>
              <table className="w-full border-collapse border border-[#334155] text-[13px]">
                <tbody>
                  <tr>
                    <td className="w-[38%] border border-[#334155] bg-[#F8FAFC] px-3 py-2 font-semibold">
                      Employee Name
                    </td>
                    <td className="border border-[#334155] px-3 py-2 font-semibold">
                      {referral.employeeName}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#334155] bg-[#F8FAFC] px-3 py-2 font-semibold">
                      Employee No.
                    </td>
                    <td className="border border-[#334155] px-3 py-2 font-mono tabular-nums">
                      {referral.employeeId}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#334155] bg-[#F8FAFC] px-3 py-2 font-semibold">
                      Designation &amp; Department
                    </td>
                    <td className="border border-[#334155] px-3 py-2">
                      {referral.designation}, {referral.departmentName}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#334155] bg-[#F8FAFC] px-3 py-2 font-semibold">
                      Date of Medical Examination
                    </td>
                    <td className="border border-[#334155] px-3 py-2 font-semibold tabular-nums">
                      {formatDateIN(examDate)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#334155] bg-[#F8FAFC] px-3 py-2 font-semibold">
                      Examination Package / Purpose
                    </td>
                    <td className="border border-[#334155] px-3 py-2">
                      {referral.purpose || referral.examType}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#334155] bg-[#F8FAFC] px-3 py-2 font-semibold">
                      Mode of Submission
                    </td>
                    <td className="border border-[#334155] px-3 py-2">{modeOfSubmission}</td>
                  </tr>
                </tbody>
              </table>

              {/* Closing */}
              <p className="mt-5 text-[13px] leading-relaxed text-[#1F2937]">
                Kindly verify the employee’s CIAL Identity Card along with this referral letter and
                proceed with the prescribed medical tests. The medical fitness certificate /
                examination report and the corresponding bill may be forwarded directly to the HR
                &amp; Administration Department, Cochin International Airport Limited, Nedumbassery.
              </p>

              <p className="mt-6 text-[13px]">Thanking you,</p>
              <p className="mt-4 text-[13px]">Yours faithfully,</p>
              <p className="mt-1 text-[13px] font-semibold">
                For Cochin International Airport Limited (CIAL)
              </p>

              <div className="mt-14 text-[13px]">
                <p>
                  <strong className="font-semibold text-[#0F172A]">{signatoryName}</strong>{' '}
                  <span className="text-[#374151]">[{signatoryDesignation}]</span>
                </p>
                <p className="mt-1 text-[#374151]">Official Seal / Stamp</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
