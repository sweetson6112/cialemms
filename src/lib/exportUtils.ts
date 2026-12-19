import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Format YYYY-MM-DD into DD-MM-YYYY matching CIAL official letter format
 */
export function formatDateIN(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatCurrencyINR(val?: string | number | null): string {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  rows: Array<Record<string, unknown>>,
) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`);
}

export async function parseExcelFile(file: File): Promise<Array<Record<string, unknown>>> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  return XLSX.utils.sheet_to_json(ws, { defval: '' }) as Array<Record<string, unknown>>;
}

export function exportTableToPdf(params: {
  title: string;
  subtitle?: string;
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  landscape?: boolean;
}) {
  const doc = new jsPDF({
    orientation: params.landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(11, 37, 69);
  doc.text('COCHIN INTERNATIONAL AIRPORT LIMITED (CIAL)', 14, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(65, 84, 108);
  doc.text('Employee Medical Examination Management System (EMMS)', 14, 20.5);

  doc.setDrawColor(22, 78, 135);
  doc.setLineWidth(0.5);
  doc.line(14, 23.5, doc.internal.pageSize.getWidth() - 14, 23.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 30, 51);
  doc.text(params.title, 14, 30);

  let startY = 34;
  if (params.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(82, 99, 122);
    doc.text(params.subtitle, 14, 35);
    startY = 39;
  }

  autoTable(doc, {
    startY,
    head: [params.headers],
    body: params.rows.map((r) => r.map((c) => String(c ?? '—'))),
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [15, 30, 51],
      lineColor: [215, 223, 234],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [11, 37, 69],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [246, 248, 251],
    },
    margin: { left: 14, right: 14 },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(120, 135, 155);
    const pageH = doc.internal.pageSize.getHeight();
    const pageW = doc.internal.pageSize.getWidth();
    doc.text(`Generated on ${formatDateIN(new Date().toISOString().slice(0, 10))}`, 14, pageH - 8);
    doc.text(`Page ${i} of ${pageCount}`, pageW - 30, pageH - 8);
  }

  doc.save(`${params.filename.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export function generateReferralLetterPdf(params: {
  orgName: string;
  orgDept: string;
  orgAddress: string;
  refNo: string;
  referralDate: string;
  hospitalName: string;
  hospitalAddress: string;
  hospitalDistrict: string;
  hospitalState: string;
  examDate: string;
  employeeName: string;
  employeeNo: string;
  designation: string;
  departmentName: string;
  examPurpose: string;
  modeOfSubmission: string;
  signatoryName: string;
  signatoryDesignation: string;
}) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 20;
  const contentW = pageW - margin * 2;

  // Header centered (matching attached PDF sample)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 38, 86);
  doc.text(params.orgName, pageW / 2, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(60, 72, 88);
  doc.text(params.orgDept, pageW / 2, 27.5, { align: 'center' });
  doc.text(params.orgAddress, pageW / 2, 32.5, { align: 'center' });

  doc.setDrawColor(15, 38, 86);
  doc.setLineWidth(0.7);
  doc.line(margin, 38, pageW - margin, 38);

  // Ref No & Date
  let y = 47;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ref. No.:  ${params.refNo}`, margin, y);
  doc.text(`Date:  ${formatDateIN(params.referralDate)}`, pageW - margin, y, { align: 'right' });

  // Recipient block
  y += 12;
  doc.setFont('helvetica', 'bold');
  doc.text('To,', margin, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.text('The Medical Superintendent / Head – Corporate & Executive Health Checkup,', margin, y);
  y += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.text(`${params.hospitalName},`, margin, y);
  y += 5.5;
  doc.setFont('helvetica', 'normal');
  const addrLines = doc.splitTextToSize(`${params.hospitalAddress}, ${params.hospitalDistrict}, ${params.hospitalState}`, 110);
  doc.text(addrLines, margin, y);
  y += addrLines.length * 5.2 + 6;

  // Subject line (bold + underlined)
  const subjectText = `Subject: Referral for Staff Medical Examination on ${formatDateIN(params.examDate)} – ${params.employeeName} (Emp. No.: ${params.employeeNo})`;
  doc.setFont('helvetica', 'bold');
  const subjLines = doc.splitTextToSize(subjectText, contentW);
  doc.text(subjLines, margin, y);
  const subjW = Math.min(doc.getTextWidth(subjLines[0]), contentW);
  doc.setLineWidth(0.35);
  doc.line(margin, y + 1, margin + subjW, y + 1);
  y += subjLines.length * 5.5 + 6;

  doc.setFont('helvetica', 'normal');
  doc.text('Dear Sir/Madam,', margin, y);
  y += 8;

  const introText = `With reference to the corporate medical tie-up between Cochin International Airport Limited (CIAL) and ${params.hospitalName}, we request you to kindly conduct the medical examination for our staff member, ${params.employeeName} (Employee No.: ${params.employeeNo}), scheduled on ${formatDateIN(params.examDate)}. This referral letter is being handed over directly by the employee at the time of reporting.`;
  const introLines = doc.splitTextToSize(introText, contentW);
  doc.text(introLines, margin, y);
  y += introLines.length * 5.2 + 7;

  doc.setFont('helvetica', 'bold');
  doc.text('Employee & Examination Details:', margin, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    showHead: false,
    body: [
      ['Employee Name', params.employeeName],
      ['Employee No.', String(params.employeeNo)],
      ['Designation & Department', `${params.designation}, ${params.departmentName}`],
      ['Date of Medical Examination', formatDateIN(params.examDate)],
      ['Examination Package / Purpose', params.examPurpose],
      ['Mode of Submission', params.modeOfSubmission],
    ],
    columnStyles: {
      0: { cellWidth: 64, fontStyle: 'bold', textColor: [15, 23, 42], fillColor: [248, 250, 252] },
      1: { cellWidth: contentW - 64, textColor: [15, 23, 42] },
    },
    styles: {
      fontSize: 9.5,
      cellPadding: 3.4,
      lineColor: [71, 85, 105],
      lineWidth: 0.25,
    },
    margin: { left: margin, right: margin },
  });

  // @ts-expect-error jspdf-autotable attaches lastAutoTable dynamically
  y = (doc.lastAutoTable?.finalY ?? y + 60) + 10;

  const closing = `Kindly verify the employee’s CIAL Identity Card along with this referral letter and proceed with the prescribed medical tests. The medical fitness certificate / examination report and the corresponding bill may be forwarded directly to the HR & Administration Department, Cochin International Airport Limited, Nedumbassery.`;
  const closingLines = doc.splitTextToSize(closing, contentW);
  doc.setFont('helvetica', 'normal');
  doc.text(closingLines, margin, y);
  y += closingLines.length * 5.2 + 10;

  doc.text('Thanking you,', margin, y);
  y += 9;
  doc.text('Yours faithfully,', margin, y);
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.text('For Cochin International Airport Limited (CIAL)', margin, y);

  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.text(`${params.signatoryName} `, margin, y);
  const sigW = doc.getTextWidth(`${params.signatoryName} `);
  doc.setFont('helvetica', 'normal');
  doc.text(`[${params.signatoryDesignation}]`, margin + sigW, y);
  y += 5.5;
  doc.text('Official Seal / Stamp', margin, y);

  doc.save(`CIAL_Referral_${params.employeeName.replace(/[^a-zA-Z0-9]/g, '_')}_${params.refNo.replace(/\//g, '_')}.pdf`);
}
