import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar,
  FileText,
  History,
  List,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type {
  AppUser,
  ExaminationRequest,
  FinancialYear,
  HospitalAllocation,
  HospitalEmpanelment,
  ScheduleHistoryItem,
} from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';
import { ReferralLetterModal } from '../ReferralLetterModal';

interface AllocationsViewProps {
  user: AppUser;
  financialYear: FinancialYear | null;
  preselectedRequestId?: number | null;
  onClearPreselect?: () => void;
}

export function AllocationsView({
  user,
  financialYear,
  preselectedRequestId,
  onClearPreselect,
}: AllocationsViewProps) {
  const canWrite =
    ['super_admin', 'hr_admin'].includes(user.roleCode) && financialYear?.status !== 'Closed';

  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [allocations, setAllocations] = useState<HospitalAllocation[]>([]);
  const [requests, setRequests] = useState<ExaminationRequest[]>([]);
  const [approvedEmpns, setApprovedEmpns] = useState<HospitalEmpanelment[]>([]);
  const [historyItems, setHistoryItems] = useState<ScheduleHistoryItem[]>([]);
  const [hospitalFilter, setHospitalFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [reschedTarget, setReschedTarget] = useState<HospitalAllocation | null>(null);
  const [cancelTarget, setCancelTarget] = useState<HospitalAllocation | null>(null);
  const [historyTarget, setHistoryTarget] = useState<HospitalAllocation | null>(null);
  const [referralId, setReferralId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const [capacityInfo, setCapacityInfo] = useState<{
    booked: number;
    capacity: number;
    conflict: boolean;
  } | null>(null);

  const [form, setForm] = useState({
    requestId: 0,
    hospitalId: 0,
    confirmedDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    examTime: '09:00 AM',
    appointmentRef: '',
    confirmationStatus: 'Confirmed',
    remarks: '',
  });
  const [reschedForm, setReschedForm] = useState({ newDate: '', newTime: '09:00 AM', reason: '' });
  const [cancelReason, setCancelReason] = useState('');

  // Calendar month navigation
  const [calMonth, setCalMonth] = useState('2026-12');

  const loadData = useCallback(async () => {
    if (!financialYear) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ financialYearId: String(financialYear.id) });
      if (hospitalFilter) qs.set('hospitalId', hospitalFilter);
      const [aRes, rRes, eRes] = await Promise.all([
        authFetch(`/api/allocations?${qs.toString()}`),
        authFetch(`/api/requests?financialYearId=${financialYear.id}`),
        authFetch(`/api/empanelments?financialYearId=${financialYear.id}&approvedOnly=true`),
      ]);
      const aJson = await aRes.json();
      const rJson = await rRes.json();
      const eJson = await eRes.json();
      if (!aRes.ok) throw new Error(aJson.error || 'Failed to load allocations.');
      setAllocations(aJson.allocations || []);
      setRequests(rJson.requests || []);
      setApprovedEmpns(eJson.empanelments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load allocations.');
    } finally {
      setLoading(false);
    }
  }, [financialYear, hospitalFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Open allocation modal automatically when routed from Requests view
  useEffect(() => {
    if (preselectedRequestId && requests.length > 0 && approvedEmpns.length > 0) {
      const req = requests.find((r) => r.id === preselectedRequestId);
      if (req) {
        setForm({
          requestId: req.id,
          hospitalId: req.preferredHospitalId && approvedEmpns.some((e) => e.hospitalId === req.preferredHospitalId)
            ? req.preferredHospitalId
            : approvedEmpns[0]?.hospitalId ?? 0,
          confirmedDate: req.requestedDate,
          examTime: '09:00 AM',
          appointmentRef: '',
          confirmationStatus: 'Confirmed',
          remarks: '',
        });
        setAllocModalOpen(true);
        onClearPreselect?.();
      }
    }
  }, [preselectedRequestId, requests, approvedEmpns, onClearPreselect]);

  // Live capacity & conflict check
  useEffect(() => {
    if (!allocModalOpen || !financialYear || !form.hospitalId || !form.confirmedDate) {
      setCapacityInfo(null);
      return;
    }
    let active = true;
    authFetch(
      `/api/allocations/check-capacity?financialYearId=${financialYear.id}&hospitalId=${form.hospitalId}&date=${form.confirmedDate}`,
    )
      .then((res) => res.json())
      .then((data) => {
        if (active && typeof data.booked === 'number') setCapacityInfo(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allocModalOpen, financialYear, form.hospitalId, form.confirmedDate]);

  const unallocatedRequests = requests.filter(
    (r) => !r.hasActiveAllocation && r.status !== 'Cancelled',
  );

  const handleAllocate = async (e: FormEvent) => {
    e.preventDefault();
    if (!financialYear) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/allocations', {
        method: 'POST',
        body: JSON.stringify({
          financialYearId: financialYear.id,
          requestId: Number(form.requestId),
          hospitalId: Number(form.hospitalId),
          confirmedDate: form.confirmedDate,
          examTime: form.examTime,
          appointmentRef: form.appointmentRef || null,
          confirmationStatus: form.confirmationStatus,
          remarks: form.remarks || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Allocation failed.');
      setAllocModalOpen(false);
      setNotice(`Hospital allocated under ref ${json.allocation.allocationRef}. Referral letter is ready to print.`);
      await loadData();
      setReferralId(json.allocation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allocation failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!reschedTarget) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/allocations/${reschedTarget.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify(reschedForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Reschedule failed.');
      setReschedTarget(null);
      setNotice(`Rescheduled ${reschedTarget.allocationRef} to ${formatDateIN(reschedForm.newDate)}. Previous date preserved in history.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reschedule failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch(`/api/allocations/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Cancellation failed.');
      setCancelTarget(null);
      setCancelReason('');
      setNotice(`Allocation ${cancelTarget.allocationRef} cancelled and retained in historical register.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed.');
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (row: HospitalAllocation) => {
    setHistoryTarget(row);
    try {
      const res = await authFetch(`/api/schedules?allocationId=${row.id}`);
      const json = await res.json();
      setHistoryItems(json.schedules || []);
    } catch {
      setHistoryItems([]);
    }
  };

  // Build calendar grid for calMonth (YYYY-MM)
  const calendarDays = useMemo(() => {
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const startPad = first.getDay();
    const totalDays = new Date(y, m, 0).getDate();
    const cells: Array<{ date: string | null; day: number | null; items: HospitalAllocation[] }> = [];
    for (let i = 0; i < startPad; i++) cells.push({ date: null, day: null, items: [] });
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({
        date: dateStr,
        day: d,
        items: allocations.filter((a) => (a.confirmedDate ?? a.requestedDate) === dateStr),
      });
    }
    return cells;
  }, [calMonth, allocations]);

  const columns: ColumnDef<HospitalAllocation>[] = [
    {
      key: 'allocationRef',
      label: 'Referral / Alloc. Ref.',
      mono: true,
      render: (r) => <span className="font-semibold text-[#0B2545]">{r.allocationRef}</span>,
    },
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
    { key: 'hospitalName', label: 'Allocated Hospital', render: (r) => r.hospitalName },
    { key: 'requestedDate', label: 'Requested', mono: true, render: (r) => formatDateIN(r.requestedDate), exportValue: (r) => formatDateIN(r.requestedDate) },
    {
      key: 'confirmedDate',
      label: 'Confirmed Date',
      mono: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-[#0F1E33]">{formatDateIN(r.confirmedDate)}</p>
          <p className="text-[10px] text-[#64748B]">{r.examTime || '09:00 AM'}</p>
        </div>
      ),
      exportValue: (r) => formatDateIN(r.confirmedDate),
    },
    { key: 'confirmationStatus', label: 'Hospital Status', render: (r) => <StatusText value={r.confirmationStatus} /> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex flex-wrap items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setReferralId(r.id)}
            className="inline-flex items-center gap-1 rounded border border-[#164E87] bg-[#EAF2FA] px-2 py-1 text-[11px] font-semibold text-[#164E87] hover:bg-[#164E87] hover:text-white whitespace-nowrap"
            title="View & print CIAL Referral Letter"
          >
            <FileText className="h-3 w-3" /> Letter
          </button>
          <button
            type="button"
            onClick={() => openHistory(r)}
            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#334155] hover:bg-[#F4F6F9]"
            title="View scheduling & reschedule history"
          >
            <History className="h-3 w-3" />
          </button>
          {canWrite && r.isActive && (
            <>
              <button
                type="button"
                onClick={() => {
                  setReschedTarget(r);
                  setReschedForm({
                    newDate: r.confirmedDate ?? r.requestedDate,
                    newTime: r.examTime ?? '09:00 AM',
                    reason: '',
                  });
                }}
                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#B45309] hover:bg-[#FFFBEB]"
                title="Reschedule appointment"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelTarget(r);
                  setCancelReason('');
                }}
                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#B91C1C] hover:bg-[#FEF2F2]"
                title="Cancel allocation"
              >
                <Ban className="h-3 w-3" />
              </button>
            </>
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
            Hospital Allocation &amp; Examination Scheduling · FY {financialYear?.label}
          </h2>
          <p className="text-xs text-[#52637A]">
            Only hospitals approved for FY {financialYear?.label} appear for allocation. Generate official CIAL referral letters directly from any allocation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border border-[#CBD5E1] bg-[#F1F5F9] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${viewMode === 'table' ? 'bg-white text-[#0F1E33] shadow-sm' : 'text-[#52637A]'}`}
            >
              <List className="h-3.5 w-3.5" /> Register
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${viewMode === 'calendar' ? 'bg-white text-[#0F1E33] shadow-sm' : 'text-[#52637A]'}`}
            >
              <Calendar className="h-3.5 w-3.5" /> Calendar
            </button>
          </div>
          {canWrite && (
            <button
              type="button"
              disabled={unallocatedRequests.length === 0 || approvedEmpns.length === 0}
              onClick={() => {
                const firstReq = unallocatedRequests[0];
                setForm({
                  requestId: firstReq?.id ?? 0,
                  hospitalId: approvedEmpns[0]?.hospitalId ?? 0,
                  confirmedDate: firstReq?.requestedDate ?? new Date().toISOString().slice(0, 10),
                  examTime: '09:00 AM',
                  appointmentRef: '',
                  confirmationStatus: 'Confirmed',
                  remarks: '',
                });
                setAllocModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-45 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Allocate Hospital
            </button>
          )}
        </div>
      </div>

      {approvedEmpns.length === 0 && (
        <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E3A8A]">
          No hospitals are approved/empanelled for <strong>FY {financialYear?.label}</strong>. Approve at least one hospital in Annual Hospital Empanelment to enable allocations.
        </div>
      )}

      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      {viewMode === 'table' ? (
        <DataTable
          rows={allocations}
          columns={columns}
          loading={loading}
          searchPlaceholder="Search referral ref, employee, hospital or department…"
          exportTitle={`Hospital Allocation Register (${financialYear?.label})`}
          exportFilename={`CIAL_Allocations_${financialYear?.label}`}
          extraFilters={
            <select
              value={hospitalFilter}
              onChange={(e) => setHospitalFilter(e.target.value)}
              className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs text-[#0F1E33]"
            >
              <option value="">All Hospitals</option>
              {approvedEmpns.map((h) => (
                <option key={h.hospitalId} value={h.hospitalId}>{h.hospitalName}</option>
              ))}
            </select>
          }
        />
      ) : (
        <div className="rounded-lg border border-[#DDE3EC] bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#0F1E33]">Date-wise Appointment Calendar</h3>
            <input
              type="month"
              value={calMonth}
              onChange={(e) => setCalMonth(e.target.value)}
              className="rounded-md border border-[#CBD5E1] px-2.5 py-1 text-xs font-mono"
            />
          </div>
          <div className="grid grid-cols-7 border-t border-l border-[#DDE3EC] text-xs">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="border-r border-b border-[#DDE3EC] bg-[#F8FAFC] px-2 py-2 text-center font-semibold text-[#475569]">
                {d}
              </div>
            ))}
            {calendarDays.map((cell, idx) => (
              <div key={idx} className={`min-h-[96px] border-r border-b border-[#DDE3EC] p-1.5 ${cell.date ? 'bg-white' : 'bg-[#F8FAFC]'}`}>
                {cell.day && <p className="mb-1 font-mono text-[11px] font-medium text-[#475569] tabular-nums">{cell.day}</p>}
                <div className="space-y-1">
                  {cell.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setReferralId(item.id)}
                      className={`block w-full rounded px-1.5 py-1 text-left text-[10px] leading-tight transition-colors ${
                        item.isActive
                          ? 'bg-[#EAF2FA] text-[#0B2545] hover:bg-[#DBEAFE]'
                          : 'bg-[#F1F5F9] text-[#64748B] line-through'
                      }`}
                    >
                      <span className="font-semibold block truncate">{item.employeeName}</span>
                      <span className="truncate block opacity-80">{item.hospitalName.split(' ')[0]} · {item.examTime}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Allocate Modal */}
      <Modal
        open={allocModalOpen}
        onClose={() => setAllocModalOpen(false)}
        title={`Allocate Employee to Empanelled Hospital · FY ${financialYear?.label}`}
        subtitle="Creates a unique CIAL referral reference number and blocks duplicate active allocations."
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setAllocModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="alloc-form" disabled={saving} className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              {saving ? 'Allocating…' : 'Confirm Allocation & Generate Letter'}
            </button>
          </>
        }
      >
        <form id="alloc-form" onSubmit={handleAllocate} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Pending Medical Examination Request *</label>
            <select required value={form.requestId} onChange={(e) => setForm({ ...form, requestId: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {unallocatedRequests.map((req) => (
                <option key={req.id} value={req.id}>
                  {req.requestNumber} — {req.employeeName} (Emp. {req.employeeId}, {req.departmentName}) · Req: {formatDateIN(req.requestedDate)}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Approved Empanelled Hospital (FY {financialYear?.label}) *</label>
            <select required value={form.hospitalId} onChange={(e) => setForm({ ...form, hospitalId: Number(e.target.value) })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {approvedEmpns.map((empn) => (
                <option key={empn.hospitalId} value={empn.hospitalId}>
                  {empn.hospitalName} (Cap: {empn.dailyCapacity}/day · Valid to {formatDateIN(empn.validUpTo)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Confirmed Examination Date *</label>
            <input required type="date" value={form.confirmedDate} onChange={(e) => setForm({ ...form, confirmedDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Reporting Time</label>
            <input value={form.examTime} onChange={(e) => setForm({ ...form, examTime: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>

          {capacityInfo && (
            <div className={`sm:col-span-2 flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${capacityInfo.conflict ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]' : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'}`}>
              {capacityInfo.conflict && <AlertTriangle className="h-4 w-4 shrink-0" />}
              <span>
                Hospital capacity on {formatDateIN(form.confirmedDate)}: <strong>{capacityInfo.booked} / {capacityInfo.capacity}</strong> slots booked.
                {capacityInfo.conflict ? ' Daily capacity reached — consider selecting another date or hospital.' : ' Slot available.'}
              </span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Hospital Confirmation Status</label>
            <select value={form.confirmationStatus} onChange={(e) => setForm({ ...form, confirmationStatus: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              <option>Confirmed</option><option>Pending Confirmation</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Hospital Appointment Ref. (Optional)</label>
            <input value={form.appointmentRef} onChange={(e) => setForm({ ...form, appointmentRef: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-[#334155]">Remarks</label>
            <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={Boolean(reschedTarget)}
        onClose={() => setReschedTarget(null)}
        title={`Reschedule Appointment — ${reschedTarget?.allocationRef ?? ''}`}
        subtitle="The previous scheduled date will be preserved in the scheduling audit history."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button type="button" onClick={() => setReschedTarget(null)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="resched-form" disabled={saving} className="rounded-md bg-[#B45309] px-4 py-2 text-xs font-medium text-white hover:bg-[#92400E] disabled:opacity-50">
              {saving ? 'Updating…' : 'Confirm Reschedule'}
            </button>
          </>
        }
      >
        <form id="resched-form" onSubmit={handleReschedule} className="space-y-4">
          <p className="rounded bg-[#F8FAFC] px-3 py-2 text-xs text-[#475569]">
            Current scheduled date: <strong>{formatDateIN(reschedTarget?.confirmedDate)}</strong> · {reschedTarget?.hospitalName}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">New Date *</label>
              <input required type="date" value={reschedForm.newDate} onChange={(e) => setReschedForm({ ...reschedForm, newDate: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">New Time</label>
              <input value={reschedForm.newTime} onChange={(e) => setReschedForm({ ...reschedForm, newTime: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Reason for Rescheduling *</label>
            <textarea required rows={3} value={reschedForm.reason} onChange={(e) => setReschedForm({ ...reschedForm, reason: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" placeholder="e.g., Shift duty conflict or hospital slot revision" />
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Allocation — ${cancelTarget?.allocationRef ?? ''}`}
        subtitle="Cancelled appointments remain permanently in the historical register."
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button type="button" onClick={() => setCancelTarget(null)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Keep Allocation</button>
            <button type="submit" form="cancel-form" disabled={saving} className="rounded-md bg-[#B91C1C] px-4 py-2 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-50">
              {saving ? 'Cancelling…' : 'Confirm Cancellation'}
            </button>
          </>
        }
      >
        <form id="cancel-form" onSubmit={handleCancel} className="space-y-3">
          <label className="block text-xs font-medium text-[#334155]">Cancellation Reason *</label>
          <textarea required rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="w-full rounded-md border border-[#CBD5E1] px-3 py-1.5 text-sm" placeholder="Record official reason for cancelling this hospital appointment…" />
        </form>
      </Modal>

      {/* History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={`Allocation & Reschedule History — ${historyTarget?.allocationRef ?? ''}`}
        subtitle={historyTarget ? `${historyTarget.employeeName} · ${historyTarget.hospitalName}` : undefined}
        maxWidthClass="max-w-2xl"
      >
        {historyItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">No scheduling events recorded.</p>
        ) : (
          <div className="space-y-2.5">
            {historyItems.map((h) => (
              <div key={h.id} className="flex items-start justify-between gap-3 rounded-md border border-[#DDE3EC] bg-[#F8FAFC] px-3.5 py-2.5 text-xs">
                <div>
                  <StatusText value={h.actionType} />
                  <p className="mt-1 text-[#0F1E33]">
                    {h.previousDate ? (
                      <>Moved from <strong className="font-mono">{formatDateIN(h.previousDate)}</strong> to <strong className="font-mono">{formatDateIN(h.scheduledDate)}</strong></>
                    ) : (
                      <>Date: <strong className="font-mono">{formatDateIN(h.scheduledDate)}</strong> {h.scheduledTime && `(${h.scheduledTime})`}</>
                    )}
                  </p>
                  {h.reason && <p className="mt-0.5 text-[#52637A]">{h.reason}</p>}
                </div>
                <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                  {formatDateIN(h.createdAt.slice(0, 10))}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Official CIAL Referral Letter Modal */}
      <ReferralLetterModal allocationId={referralId} onClose={() => setReferralId(null)} />
    </div>
  );
}
