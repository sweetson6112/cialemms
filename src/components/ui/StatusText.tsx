import React from 'react';

const STATUS_STYLES: Record<string, string> = {
  // Positive / Active / Completed
  Active: 'text-[#15803D] font-semibold',
  Approved: 'text-[#15803D] font-semibold',
  Confirmed: 'text-[#15803D] font-semibold',
  'Hospital Confirmed': 'text-[#164E87] font-semibold',
  'Examination Completed': 'text-[#15803D] font-semibold',
  'Report Received': 'text-[#15803D] font-semibold',
  Received: 'text-[#15803D] font-semibold',
  Fit: 'text-[#15803D] font-semibold',

  // Attention / Pending / In-progress
  Open: 'text-[#164E87] font-medium',
  Pending: 'text-[#B45309] font-semibold',
  'Pending Confirmation': 'text-[#B45309] font-medium',
  'New Request': 'text-[#1D5FA7] font-semibold',
  'Under Verification': 'text-[#B45309] font-medium',
  'Awaiting Hospital Allocation': 'text-[#B45309] font-semibold',
  Scheduled: 'text-[#164E87] font-medium',
  Rescheduled: 'text-[#B45309] font-semibold',
  'Report Awaited': 'text-[#B45309] font-semibold',
  Awaited: 'text-[#B45309] font-semibold',
  'Follow-up Required': 'text-[#C2410C] font-semibold',
  'Fit with Remarks': 'text-[#B45309] font-semibold',
  'Review Required': 'text-[#C2410C] font-semibold',
  Urgent: 'text-[#B91C1C] font-semibold',
  Executive: 'text-[#164E87] font-medium',

  // Alert / Overdue / Rejected
  Overdue: 'text-[#B91C1C] font-semibold',
  Rejected: 'text-[#B91C1C] font-semibold',
  'Temporarily Unfit': 'text-[#B91C1C] font-semibold',

  // Neutral / Closed / Cancelled
  Closed: 'text-[#52637A] font-medium',
  Expired: 'text-[#64748B] font-medium',
  Cancelled: 'text-[#64748B] line-through',
  Retired: 'text-[#52637A]',
  Transferred: 'text-[#52637A]',
  Resigned: 'text-[#52637A]',
  Inactive: 'text-[#64748B]',
  'Not Scheduled': 'text-[#64748B]',
  'Not Due': 'text-[#64748B]',
  Confidential: 'text-[#475569] italic',
};

/**
 * Clean unboxed typographic status indicator (no pill capsules, high contrast).
 */
export const StatusText: React.FC<{ value?: string | null; className?: string }> = ({
  value,
  className = '',
}) => {
  const label = value || '—';
  const style = STATUS_STYLES[label] ?? 'text-[#334155]';
  return <span className={`text-xs whitespace-nowrap ${style} ${className}`}>{label}</span>;
};
