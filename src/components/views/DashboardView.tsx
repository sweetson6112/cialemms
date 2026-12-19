import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  FileText,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import type { FinancialYear, ModuleKey } from '../../types';
import { StatusText } from '../ui/StatusText';

interface DashboardData {
  financialYear: FinancialYear | null;
  kpis: {
    totalEmployees: number;
    activeEmployees: number;
    empanelledHospitals: number;
    pendingEmpanelments: number;
    totalRequests: number;
    totalAllocated: number;
    scheduledCount: number;
    completedCount: number;
    pendingCount: number;
    overdueCount: number;
    reportsReceived: number;
    reportsAwaited: number;
    followUpCount: number;
  };
  monthlySchedule: Array<{ month: string; scheduled: number; completed: number }>;
  hospitalAllocation: Array<{
    hospitalName: string;
    allocated: number;
    completed: number;
    pending: number;
    reportsReceived: number;
    reportsAwaited: number;
  }>;
  completionSplit: Array<{ name: string; value: number; color: string }>;
  yearWiseTrend: Array<{ year: string; total: number; completed: number; reportsReceived: number }>;
  expiringEmpanelments: Array<{
    id: number;
    hospitalName: string;
    refNumber: string;
    validUpTo: string;
  }>;
  upcomingExams: Array<{
    id: number;
    employeeId: string;
    employeeName: string;
    departmentName: string;
    hospitalName: string;
    allocatedDate: string | null;
    requestedDate: string;
    examType: string;
    completionStatus: string;
  }>;
}

interface DashboardViewProps {
  financialYear: FinancialYear | null;
  onNavigate: (module: ModuleKey) => void;
}

export function DashboardView({ financialYear, onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!financialYear) return;
    let active = true;
    setLoading(true);
    setError(null);
    authFetch(`/api/dashboard?financialYearId=${financialYear.id}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to load dashboard.');
        return json;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [financialYear]);

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg border border-[#DDE3EC] bg-white p-4" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="h-72 animate-pulse rounded-lg border border-[#DDE3EC] bg-white" />
          <div className="h-72 animate-pulse rounded-lg border border-[#DDE3EC] bg-white" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-5 text-sm text-[#B91C1C]">
        {error || 'Dashboard metrics unavailable.'}
      </div>
    );
  }

  const { kpis } = data;
  const kpiCards = [
    { label: 'Total Employees', value: kpis.totalEmployees, sub: `${kpis.activeEmployees} active`, module: 'employees' as ModuleKey },
    { label: 'Empanelled Hospitals', value: kpis.empanelledHospitals, sub: `${kpis.pendingEmpanelments} pending approval`, module: 'empanelments' as ModuleKey },
    { label: 'Examination Requests', value: kpis.totalRequests, sub: `FY ${financialYear?.label ?? ''}`, module: 'requests' as ModuleKey },
    { label: 'Employees Scheduled', value: kpis.scheduledCount, sub: `${kpis.totalAllocated} active slots`, module: 'allocations' as ModuleKey },
    { label: 'Examinations Completed', value: kpis.completedCount, sub: `${kpis.followUpCount} follow-up required`, tone: 'text-[#15803D]', module: 'examinations' as ModuleKey },
    { label: 'Examinations Pending', value: kpis.pendingCount, sub: 'Awaiting completion', tone: 'text-[#164E87]', module: 'examinations' as ModuleKey },
    { label: 'Examinations Overdue', value: kpis.overdueCount, sub: 'Past confirmed date', tone: kpis.overdueCount > 0 ? 'text-[#B91C1C]' : undefined, module: 'examinations' as ModuleKey },
    { label: 'Reports Received', value: kpis.reportsReceived, sub: 'Filed & logged', tone: 'text-[#15803D]', module: 'reports' as ModuleKey },
    { label: 'Reports Awaited', value: kpis.reportsAwaited, sub: 'Pending from hospitals', tone: kpis.reportsAwaited > 0 ? 'text-[#B45309]' : undefined, module: 'reports' as ModuleKey },
    { label: 'Follow-up Cases', value: kpis.followUpCount, sub: 'Medical review flagged', tone: kpis.followUpCount > 0 ? 'text-[#C2410C]' : undefined, module: 'examinations' as ModuleKey },
  ];

  return (
    <div className="space-y-6">
      {/* Alert Banner for Empanelment Expiry */}
      {data.expiringEmpanelments.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
            <div>
              <span className="font-semibold">Empanelment Expiry Alert:</span>{' '}
              {data.expiringEmpanelments.map((e, i) => (
                <span key={e.id}>
                  {i > 0 ? ', ' : ''}
                  <strong>{e.hospitalName}</strong> (valid up to {formatDateIN(e.validUpTo)})
                </span>
              ))}
              . Initiate renewal before expiry to prevent allocation interruptions.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('empanelments')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#92400E] underline underline-offset-2 hover:text-[#78350F] whitespace-nowrap"
          >
            Review Empanelments <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Closed Year Notice */}
      {financialYear?.status === 'Closed' && (
        <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2.5 text-xs text-[#475569]">
          Viewing archived financial year <strong>{financialYear.label}</strong> (Closed). Historical records are preserved in read-only mode.
        </div>
      )}

      {/* No Empanelments Notice for New Year */}
      {kpis.empanelledHospitals === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1E3A8A]">
          <span>
            No hospitals are approved for <strong>FY {financialYear?.label}</strong> yet. Hospital empanelments do not carry forward automatically across years.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('empanelments')}
            className="font-semibold underline underline-offset-2 whitespace-nowrap"
          >
            Add Annual Empanelment
          </button>
        </div>
      )}

      {/* 10 KPI Summary Grid (Clean flat single-elevation cards) */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-5">
        {kpiCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onNavigate(c.module)}
            className="group rounded-lg border border-[#DDE3EC] bg-white px-4 py-3.5 text-left transition-colors hover:border-[#164E87]/50 hover:bg-[#F8FAFC]"
          >
            <p className="text-[11px] font-medium text-[#52637A] leading-tight">{c.label}</p>
            <p className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${c.tone ?? 'text-[#0F1E33]'}`}>
              {c.value}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B] truncate">{c.sub}</p>
          </button>
        ))}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Monthly Examination Schedule */}
        <div className="rounded-lg border border-[#DDE3EC] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#0F1E33]">Monthly Examination Schedule</h3>
              <p className="text-xs text-[#64748B]">Scheduled vs completed examinations · FY {financialYear?.label}</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlySchedule} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#52637A' }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#52637A' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 6, border: '1px solid #DDE3EC', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="scheduled" name="Scheduled" fill="#164E87" radius={[3, 3, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#16A34A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Hospital-wise Employee Allocation */}
        <div className="rounded-lg border border-[#DDE3EC] bg-white p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-[#0F1E33]">Hospital-wise Employee Allocation</h3>
            <p className="text-xs text-[#64748B]">Allocated vs completed across empaneled hospitals</p>
          </div>
          <div className="h-64 w-full">
            {data.hospitalAllocation.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                No hospital allocations recorded for this financial year.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.hospitalAllocation.map((h) => ({
                    ...h,
                    shortName: h.hospitalName.split(' ').slice(0, 2).join(' '),
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#52637A' }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                  <YAxis type="category" dataKey="shortName" width={115} tick={{ fontSize: 11, fill: '#334155' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #DDE3EC', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="allocated" name="Allocated" fill="#1D5FA7" radius={[0, 3, 3, 0]} />
                  <Bar dataKey="completed" name="Completed" fill="#15803D" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Completed vs Pending Donut */}
        <div className="rounded-lg border border-[#DDE3EC] bg-white p-5">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-[#0F1E33]">Completed vs Pending</h3>
            <p className="text-xs text-[#64748B]">Overall examination distribution</p>
          </div>
          <div className="h-56 w-full">
            {data.completionSplit.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
                No examinations recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.completionSplit}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={2}
                  >
                    {data.completionSplit.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #DDE3EC', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Year-wise Trends */}
        <div className="rounded-lg border border-[#DDE3EC] bg-white p-5 lg:col-span-2">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-[#0F1E33]">Year-wise Medical Examination Trends</h3>
            <p className="text-xs text-[#64748B]">Multi-year comparison of total examinations, completions, and reports received</p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.yearWiseTrend} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#52637A' }} axisLine={{ stroke: '#CBD5E1' }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#52637A' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 6, border: '1px solid #DDE3EC', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="total" name="Total Exams" stroke="#0B2545" strokeWidth={2} dot={{ r: 3.5 }} />
                <Line type="monotone" dataKey="completed" name="Completed" stroke="#164E87" strokeWidth={2} dot={{ r: 3.5 }} />
                <Line type="monotone" dataKey="reportsReceived" name="Reports Received" stroke="#16A34A" strokeWidth={2} dot={{ r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tables Row: Hospital Stats + Upcoming Examinations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-lg border border-[#DDE3EC] bg-white">
          <div className="flex items-center justify-between border-b border-[#DDE3EC] px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#0F1E33]">Hospital-wise Examination Summary</h3>
              <p className="text-xs text-[#64748B]">FY {financialYear?.label}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-[#164E87] hover:underline"
            >
              View Reports
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[#475569]">
                  <th className="px-4 py-2.5 font-semibold">Hospital</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Allocated</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Done</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Pending</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Reports Awaited</th>
                </tr>
              </thead>
              <tbody>
                {data.hospitalAllocation.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                      No hospital statistics for this financial year.
                    </td>
                  </tr>
                ) : (
                  data.hospitalAllocation.map((h) => (
                    <tr key={h.hospitalName} className="border-b border-[#EEF2F6] last:border-b-0 hover:bg-[#F5F8FC]">
                      <td className="px-4 py-2.5 font-medium text-[#0F1E33]">{h.hospitalName}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{h.allocated}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#15803D]">{h.completed}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#164E87]">{h.pending}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#B45309]">{h.reportsAwaited}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-[#DDE3EC] bg-white">
          <div className="flex items-center justify-between border-b border-[#DDE3EC] px-5 py-3.5">
            <div>
              <h3 className="text-sm font-semibold text-[#0F1E33]">Upcoming Scheduled Examinations</h3>
              <p className="text-xs text-[#64748B]">Confirmed and pending hospital slots</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('allocations')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#164E87] hover:underline"
            >
              <Calendar className="h-3.5 w-3.5" /> Open Scheduler
            </button>
          </div>
          <div className="divide-y divide-[#EEF2F6]">
            {data.upcomingExams.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-[#64748B]">
                No upcoming scheduled examinations in FY {financialYear?.label}.
              </div>
            ) : (
              data.upcomingExams.map((ex) => (
                <div key={ex.id} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#F5F8FC]">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#0F1E33]">
                      {ex.employeeName} <span className="font-mono text-[11px] text-[#64748B]">· Emp. {ex.employeeId}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[#52637A]">
                      {ex.hospitalName} · {ex.departmentName}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-xs font-semibold text-[#0F1E33] tabular-nums">
                      {formatDateIN(ex.allocatedDate ?? ex.requestedDate)}
                    </p>
                    <StatusText value={ex.completionStatus} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Action Links */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#DDE3EC] bg-white px-5 py-3.5 text-xs">
        <span className="font-semibold text-[#475569]">Quick Access:</span>
        <button
          type="button"
          onClick={() => onNavigate('allocations')}
          className="inline-flex items-center gap-1.5 font-medium text-[#164E87] hover:underline"
        >
          <FileText className="h-3.5 w-3.5" /> Generate Hospital Referral Letter
        </button>
        <span className="text-[#CBD5E1]">·</span>
        <button type="button" onClick={() => onNavigate('requests')} className="font-medium text-[#164E87] hover:underline">
          New Examination Request
        </button>
        <span className="text-[#CBD5E1]">·</span>
        <button type="button" onClick={() => onNavigate('registers')} className="font-medium text-[#164E87] hover:underline">
          Open Year-wise Registers (12)
        </button>
      </div>
    </div>
  );
}
