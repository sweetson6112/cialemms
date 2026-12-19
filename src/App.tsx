import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSpreadsheet,
  FolderLock,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Stethoscope,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type { AppUser, Department, FinancialYear, ModuleKey } from './types';
import { WinterLakeCanvas } from './components/WinterLakeCanvas';
import { DashboardView } from './components/views/DashboardView';
import { EmployeesView } from './components/views/EmployeesView';
import { HospitalsView } from './components/views/HospitalsView';
import { EmpanelmentsView } from './components/views/EmpanelmentsView';
import { RequestsView } from './components/views/RequestsView';
import { AllocationsView } from './components/views/AllocationsView';
import { ExaminationsView } from './components/views/ExaminationsView';
import { MedicalReportsView } from './components/views/MedicalReportsView';
import { HospitalPortalView } from './components/views/HospitalPortalView';
import { RegistersView } from './components/views/RegistersView';
import { AnalyticsView } from './components/views/AnalyticsView';
import {
  AuditLogsView,
  FinancialYearsView,
  NotificationsView,
  SettingsView,
  UsersView,
} from './components/views/AdminViews';

interface NavGroup {
  heading: string;
  items: Array<{
    key: ModuleKey;
    label: string;
    icon: typeof LayoutDashboard;
    roles?: string[];
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['super_admin', 'hr_admin', 'medical_officer', 'department_user', 'viewer'] },
      { key: 'hospital-portal', label: 'Hospital Portal', icon: ClipboardCheck, roles: ['super_admin', 'hr_admin', 'medical_officer', 'hospital_staff'] },
      { key: 'notifications', label: 'Alerts & Notices', icon: Bell, roles: ['super_admin', 'hr_admin', 'medical_officer', 'department_user', 'viewer'] },
    ],
  },
  {
    heading: 'Masters',
    items: [
      { key: 'employees', label: 'Employee Master', icon: Users, roles: ['super_admin', 'hr_admin', 'medical_officer', 'department_user', 'viewer'] },
      { key: 'hospitals', label: 'Hospital Master', icon: Building2, roles: ['super_admin', 'hr_admin', 'medical_officer', 'department_user', 'viewer'] },
      { key: 'empanelments', label: 'Year-wise Empanelment', icon: FileCheck2, roles: ['super_admin', 'hr_admin', 'medical_officer', 'viewer'] },
    ],
  },
  {
    heading: 'Medical Operations',
    items: [
      { key: 'requests', label: 'Exam Requests', icon: ClipboardList, roles: ['super_admin', 'hr_admin', 'medical_officer', 'department_user', 'viewer'] },
      { key: 'allocations', label: 'Allocation & Scheduling', icon: CalendarClock, roles: ['super_admin', 'hr_admin', 'medical_officer', 'viewer'] },
      { key: 'examinations', label: 'Examination Register', icon: Stethoscope, roles: ['super_admin', 'hr_admin', 'medical_officer', 'department_user', 'viewer'] },
      { key: 'reports', label: 'Medical Reports', icon: FolderLock, roles: ['super_admin', 'medical_officer', 'hr_admin'] },
    ],
  },
  {
    heading: 'Registers & Reports',
    items: [
      { key: 'registers', label: 'Year-wise Registers', icon: FileSpreadsheet, roles: ['super_admin', 'hr_admin', 'medical_officer', 'viewer'] },
      { key: 'analytics', label: 'Reports & Analytics', icon: BarChart3, roles: ['super_admin', 'hr_admin', 'medical_officer', 'viewer'] },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { key: 'financial-years', label: 'Financial Years', icon: CalendarRange, roles: ['super_admin', 'hr_admin', 'viewer'] },
      { key: 'users', label: 'Users & Roles', icon: UserCog, roles: ['super_admin'] },
      { key: 'audit', label: 'Audit Trail', icon: History, roles: ['super_admin', 'hr_admin', 'medical_officer'] },
      { key: 'settings', label: 'Settings & Backup', icon: Settings, roles: ['super_admin', 'hr_admin'] },
    ],
  },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [user, setUser] = useState<AppUser | null>(null);
  const [financialYears, setFinancialYears] = useState<FinancialYear[]>([]);
  const [selectedFyId, setSelectedFyId] = useState<number | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [unreadAlerts, setUnreadAlerts] = useState(0);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [preselectRequestId, setPreselectRequestId] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const timeoutRef = useRef<number | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to verify account.');
      setUser(json.user);
      if (json.user?.roleCode === 'hospital_staff') {
        setActiveModule('hospital-portal');
      }
      setFinancialYears(json.financialYears || []);
      setDepartments(json.departments || []);
      setSettings(json.settings || {});
      setSelectedFyId((prev) => {
        if (prev && json.financialYears?.some((f: FinancialYear) => f.id === prev)) return prev;
        const def = json.financialYears?.find((f: FinancialYear) => f.isDefault) ?? json.financialYears?.[0];
        return def?.id ?? null;
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in verification failed.');
      setUser(null);
    }
  }, []);

  const refreshAlerts = useCallback(async () => {
    if (!selectedFyId) return;
    try {
      const res = await authFetch(`/api/alerts/summary?financialYearId=${selectedFyId}`);
      if (!res.ok) return;
      const json = await res.json();
      setUnreadAlerts(json.unreadNotifications ?? 0);
    } catch {
      // silent
    }
  }, [selectedFyId]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        setAuthError(null);
        await loadProfile();
      } else {
        setUser(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [loadProfile]);

  useEffect(() => {
    if (user && selectedFyId && user.roleCode !== 'hospital_staff') refreshAlerts();
  }, [user, selectedFyId, refreshAlerts]);

  // Automatic inactivity session timeout for medical confidentiality
  useEffect(() => {
    if (!user) return;
    const minutes = Math.max(5, Number(settings.session_timeout_minutes ?? 30));
    const resetTimer = () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => {
        logOut();
      }, minutes * 60 * 1000);
    };
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, settings.session_timeout_minutes]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  };

  const selectedFy = financialYears.find((f) => f.id === selectedFyId) ?? null;

  const navigate = (mod: ModuleKey) => {
    setActiveModule(mod);
    setSidebarOpen(false);
  };

  // Boot loading screen
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6F9]">
        <div className="text-center">
          <p className="font-semibold text-[#0B2545]">CIAL EMMS</p>
          <p className="mt-1 text-xs text-[#64748B]">Initializing portal…</p>
        </div>
      </div>
    );
  }

  // Secure Sign-In Screen
  if (!user) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B142C] px-4 py-12">
        <WinterLakeCanvas />

        <div className="relative z-10 flex w-full max-w-md flex-col items-center">
          <div
            data-login-card
            className="relative w-full overflow-hidden rounded-xl border border-white/75 bg-white/80 p-8 backdrop-blur-xl shadow-[0_24px_60px_-16px_rgba(9,19,42,0.58),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(186,220,255,0.6),inset_1px_0_0_rgba(255,255,255,0.7),inset_-1px_0_0_rgba(186,220,255,0.45)]"
          >
            {/* Subtle crystalline specular rim highlight along top and diagonal */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-br from-white/55 via-transparent to-[#B8D8F8]/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 bottom-0 h-px bg-gradient-to-r from-transparent via-[#B8DCFF]/80 to-transparent"
            />

            <div className="relative">
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-14 shrink-0 overflow-hidden rounded-lg border border-white/80 bg-white p-1 shadow-xs">
                  <img
                    src="/assets/aistudio/59-591190_cial-cochin-international-airport-hd-png-download__2__9e165cb0.png"
                    alt="Cochin International Airport Limited (CIAL) logo"
                    className="h-full w-full object-contain object-top scale-105 brightness-105 contrast-105"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="text-lg font-bold tracking-tight text-[#0B2545]">CIAL EMMS</h1>
                  <div className="relative py-1">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 320 32"
                      preserveAspectRatio="none"
                      className="pointer-events-none absolute inset-x-0 top-1/2 h-8 w-full -translate-y-1/2 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
                    >
                      <defs>
                        <linearGradient id="cial-lifeline-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#164E87" stopOpacity="0.2" />
                          <stop offset="45%" stopColor="#0284C7" stopOpacity="0.85" />
                          <stop offset="85%" stopColor="#0D9488" stopOpacity="0.95" />
                          <stop offset="100%" stopColor="#10B981" stopOpacity="1" />
                        </linearGradient>
                        <filter id="cial-lifeline-glow" x="-10%" y="-40%" width="120%" height="180%">
                          <feGaussianBlur stdDeviation="1.4" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                      </defs>
                      {/* Subtle resting baseline trace */}
                      <path
                        d="M0 16 L86 16 Q92 10 98 16 L112 16 L117 20 L124 2 L131 29 L137 16 L150 16 Q160 6 170 16 L216 16 Q221 12 226 16 L236 16 L240 19 L245 6 L250 25 L255 16 L265 16 Q273 9 281 16 L320 16"
                        fill="none"
                        stroke="#164E87"
                        strokeOpacity="0.16"
                        strokeWidth="1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Animated glowing pulse trail */}
                      <path
                        d="M0 16 L86 16 Q92 10 98 16 L112 16 L117 20 L124 2 L131 29 L137 16 L150 16 Q160 6 170 16 L216 16 Q221 12 226 16 L236 16 L240 19 L245 6 L250 25 L255 16 L265 16 Q273 9 281 16 L320 16"
                        pathLength={100}
                        fill="none"
                        stroke="url(#cial-lifeline-grad)"
                        strokeOpacity="0.72"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        filter="url(#cial-lifeline-glow)"
                        className="lifeline-trace"
                      />
                      {/* Crisp synchronized leading spark */}
                      <path
                        d="M0 16 L86 16 Q92 10 98 16 L112 16 L117 20 L124 2 L131 29 L137 16 L150 16 Q160 6 170 16 L216 16 Q221 12 226 16 L236 16 L240 19 L245 6 L250 25 L255 16 L265 16 Q273 9 281 16 L320 16"
                        pathLength={100}
                        fill="none"
                        stroke="#34D399"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        filter="url(#cial-lifeline-glow)"
                        className="lifeline-tip"
                      />
                    </svg>
                    <p className="relative z-10 text-xs text-[#334E68]">
                      Employee Medical Examination Management System
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 border-t border-[#0B2545]/10 pt-6">
                <h2 className="text-sm font-semibold text-[#0F1E33]">
                  Cochin International Airport Limited
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#334E68]">
                  Authorized CIAL personnel and empaneled hospital coordinators can sign in with
                  their registered Google account to manage medical examinations, acknowledge
                  visits, issue referral letters, and attach confidential PDF reports.
                </p>

                {authError && (
                  <div className="mt-4 rounded-md border border-[#FECACA] bg-[#FEF2F2]/95 px-3 py-2.5 text-xs text-[#B91C1C]">
                    {authError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleGoogleSignIn}
                  className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-md bg-[#164E87] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#0B2545] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#164E87] disabled:opacity-60"
                >
                  {signingIn ? 'Signing in…' : 'Sign in with Google'}
                </button>

                <p className="mt-5 text-[11px] leading-relaxed text-[#475569]">
                  Access is protected by role-based authorization, document access logs, and automatic
                  session timeout to safeguard confidential employee medical records.
                </p>
              </div>
            </div>
          </div>

          <div
            data-login-card
            className="mt-5 text-center text-xs text-white/90 drop-shadow-[0_1px_4px_rgba(9,19,42,0.85)]"
          >
            <p>
              Fully developed and hosted by <span className="font-semibold text-white">Sweetson Joseph</span>
            </p>
            <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-white/85">
              <span className="font-medium text-white/95">Support &amp; Contact:</span>
              <span>Sweetson Joseph</span>
              <span aria-hidden="true" className="text-white/45">&middot;</span>
              <a
                href="tel:+919847771898"
                className="underline decoration-white/40 underline-offset-2 transition-colors hover:text-white hover:decoration-white"
              >
                +919847771898
              </a>
              <span aria-hidden="true" className="text-white/45">&middot;</span>
              <a
                href="mailto:sweetson@gmail.com"
                className="underline decoration-white/40 underline-offset-2 transition-colors hover:text-white hover:decoration-white"
              >
                sweetson@gmail.com
              </a>
              <span aria-hidden="true" className="text-white/45">&middot;</span>
              <a
                href="https://sweetson.online"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-white/40 underline-offset-2 transition-colors hover:text-white hover:decoration-white"
              >
                https://sweetson.online
              </a>
            </p>
          </div>
        </div>
      </div>
    );
  }

  const activeLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.key === activeModule)?.label ?? 'Dashboard';

  return (
    <div className="flex min-h-screen bg-[#F4F6F9]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0B2545]/50 lg:hidden no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[252px] shrink-0 flex-col bg-[#0B2545] text-[#CBD5E1] transition-transform lg:static lg:translate-x-0 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="h-9 w-11 shrink-0 overflow-hidden rounded-md bg-white p-0.5">
              <img
                src="/assets/aistudio/59-591190_cial-cochin-international-airport-hd-png-download__2__9e165cb0.png"
                alt="CIAL logo"
                className="h-full w-full object-contain object-top scale-105 brightness-105 contrast-105"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold tracking-tight text-white">CIAL EMMS</p>
              <p className="truncate text-[10px] text-[#93B4D8]">HR &amp; Medical Portal</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded p-1 text-[#CBD5E1] hover:bg-white/10 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.roles || item.roles.includes(user.roleCode),
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.heading}>
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-wider text-[#7FA0C4]">
                  {group.heading}
                </p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeModule === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => navigate(item.key)}
                        className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors ${
                          active
                            ? 'bg-[#164E87] text-white'
                            : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="h-4 w-4 shrink-0 opacity-85" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.key === 'notifications' && unreadAlerts > 0 && (
                          <span className="ml-2 font-mono text-[11px] font-semibold text-[#FCD34D] tabular-nums">
                            {unreadAlerts}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3.5">
          <div className="mb-2.5 px-1">
            <p className="truncate text-xs font-semibold text-white">{user.fullName}</p>
            <p className="truncate text-[11px] text-[#93B4D8]">{user.roleName}</p>
          </div>
          <button
            type="button"
            onClick={() => logOut()}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/15"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#DDE3EC] bg-white px-4 lg:px-6 no-print">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-1.5 text-[#334155] hover:bg-[#F4F6F9] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-[#64748B] sm:inline whitespace-nowrap">EMMS</span>
              <span className="hidden text-[#CBD5E1] sm:inline">/</span>
              <h1 className="truncate font-semibold text-[#0F1E33]">{activeLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <label htmlFor="fy-select" className="hidden text-xs font-medium text-[#52637A] sm:inline whitespace-nowrap">
                Financial Year
              </label>
              <select
                id="fy-select"
                value={selectedFyId ?? ''}
                onChange={(e) => setSelectedFyId(Number(e.target.value))}
                className="rounded-md border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#0B2545]"
              >
                {financialYears.map((fy) => (
                  <option key={fy.id} value={fy.id}>
                    {fy.label} ({fy.status})
                  </option>
                ))}
              </select>
            </div>

            {user.roleCode !== 'hospital_staff' && (
              <button
                type="button"
                onClick={() => navigate('notifications')}
                className="relative rounded-md border border-[#CBD5E1] bg-white p-1.5 text-[#334155] hover:bg-[#F4F6F9]"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B91C1C] px-1 font-mono text-[9px] font-bold text-white">
                    {unreadAlerts}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'hospital-portal' && (
            <HospitalPortalView user={user} financialYear={selectedFy} />
          )}
          {activeModule === 'dashboard' && user.roleCode !== 'hospital_staff' && (
            <DashboardView financialYear={selectedFy} onNavigate={navigate} />
          )}
          {activeModule === 'employees' && (
            <EmployeesView user={user} departments={departments} />
          )}
          {activeModule === 'hospitals' && <HospitalsView user={user} />}
          {activeModule === 'empanelments' && (
            <EmpanelmentsView user={user} financialYear={selectedFy} />
          )}
          {activeModule === 'requests' && (
            <RequestsView
              user={user}
              financialYear={selectedFy}
              onGoToAllocate={(reqId) => {
                setPreselectRequestId(reqId);
                navigate('allocations');
              }}
            />
          )}
          {activeModule === 'allocations' && (
            <AllocationsView
              user={user}
              financialYear={selectedFy}
              preselectedRequestId={preselectRequestId}
              onClearPreselect={() => setPreselectRequestId(null)}
            />
          )}
          {activeModule === 'examinations' && (
            <ExaminationsView user={user} financialYear={selectedFy} />
          )}
          {activeModule === 'reports' && (
            <MedicalReportsView user={user} financialYear={selectedFy} />
          )}
          {activeModule === 'registers' && (
            <RegistersView financialYear={selectedFy} />
          )}
          {activeModule === 'analytics' && (
            <AnalyticsView
              financialYears={financialYears}
              departments={departments}
              defaultFyId={selectedFyId ?? undefined}
            />
          )}
          {activeModule === 'financial-years' && (
            <FinancialYearsView user={user} onRefreshGlobal={loadProfile} />
          )}
          {activeModule === 'users' && <UsersView departments={departments} />}
          {activeModule === 'notifications' && (
            <NotificationsView user={user} departments={departments} onReadChange={refreshAlerts} />
          )}
          {activeModule === 'audit' && <AuditLogsView />}
          {activeModule === 'settings' && (
            <SettingsView user={user} onSaved={loadProfile} />
          )}
        </main>
        <footer className="border-t border-[#DDE3EC] bg-white px-4 py-3 text-center text-xs text-[#64748B] lg:px-6 no-print">
          <p>
            Fully developed and hosted by <span className="font-semibold text-[#0B2545]">Sweetson Joseph</span>
          </p>
          <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] text-[#52637A]">
            <span className="font-medium text-[#0B2545]">Support &amp; Contact Details:</span>
            <span>Sweetson Joseph</span>
            <span aria-hidden="true" className="text-[#CBD5E1]">&middot;</span>
            <a href="tel:+919847771898" className="hover:text-[#164E87] hover:underline">
              Phone: +919847771898
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1]">&middot;</span>
            <a href="mailto:sweetson@gmail.com" className="hover:text-[#164E87] hover:underline">
              Email: sweetson@gmail.com
            </a>
            <span aria-hidden="true" className="text-[#CBD5E1]">&middot;</span>
            <a
              href="https://sweetson.online"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#164E87] hover:underline"
            >
              Portal: https://sweetson.online
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
