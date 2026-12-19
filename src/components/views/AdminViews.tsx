import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCheck, DatabaseBackup, MailPlus, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatDateIN } from '../../lib/exportUtils';
import {
  ALERT_TYPE_OPTIONS,
  type AppUser,
  type AuditLogItem,
  type Department,
  type FinancialYear,
  type NotificationItem,
  type NotificationRecipient,
} from '../../types';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';
import { StatusText } from '../ui/StatusText';

/* ---------------- FINANCIAL YEARS ---------------- */
export function FinancialYearsView({
  user,
  onRefreshGlobal,
}: {
  user: AppUser;
  onRefreshGlobal: () => void;
}) {
  const isAdmin = user.roleCode === 'super_admin';
  const [rows, setRows] = useState<FinancialYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    label: '2028–2029',
    startDate: '2028-04-01',
    endDate: '2029-03-31',
    status: 'Open',
    remarks: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/financial-years');
      const json = await res.json();
      setRows(json.financialYears || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await authFetch('/api/financial-years', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Failed to create financial year.');
      return;
    }
    setModalOpen(false);
    await load();
    onRefreshGlobal();
  };

  const updateFy = async (id: number, payload: Record<string, unknown>) => {
    const res = await authFetch(`/api/financial-years/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const j = await res.json();
      setError(j.error || 'Update failed.');
      return;
    }
    await load();
    onRefreshGlobal();
  };

  const columns: ColumnDef<FinancialYear>[] = [
    { key: 'label', label: 'Financial Year', mono: true, render: (r) => <span className="font-semibold text-[#0B2545]">{r.label}{r.isDefault ? ' (Default)' : ''}</span> },
    { key: 'startDate', label: 'Start Date', mono: true, render: (r) => formatDateIN(r.startDate) },
    { key: 'endDate', label: 'End Date', mono: true, render: (r) => formatDateIN(r.endDate) },
    { key: 'approvedHospitalsCount', label: 'Approved Hospitals', align: 'right', mono: true, render: (r) => r.approvedHospitalsCount ?? 0 },
    { key: 'examinationCount', label: 'Examinations', align: 'right', mono: true, render: (r) => r.examinationCount ?? 0 },
    { key: 'status', label: 'Status', render: (r) => <StatusText value={r.status} /> },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) =>
        isAdmin ? (
          <div className="inline-flex items-center gap-1.5">
            {!r.isDefault && r.status !== 'Closed' && (
              <button type="button" onClick={() => updateFy(r.id, { isDefault: true, status: 'Active' })} className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#164E87] hover:bg-[#EAF2FA]">
                Set Default
              </button>
            )}
            {r.status !== 'Closed' ? (
              <button type="button" onClick={() => updateFy(r.id, { status: 'Closed' })} className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#B45309] hover:bg-[#FFFBEB]">
                Close Year
              </button>
            ) : (
              <button type="button" onClick={() => updateFy(r.id, { status: 'Open' })} className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] text-[#334155] hover:bg-[#F4F6F9]">
                Reopen
              </button>
            )}
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F1E33]">Financial Year Master</h2>
          <p className="text-xs text-[#52637A]">
            Creating a new year keeps Employee Master centralized without duplication and never auto-carries forward hospital empanelments.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545]">
            <Plus className="h-3.5 w-3.5" /> New Financial Year
          </button>
        )}
      </div>
      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      <DataTable rows={rows} columns={columns} loading={loading} exportTitle="Financial Year Master" exportFilename="CIAL_Financial_Years" />
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create New Financial Year"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="fy-form" className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545]">Create</button>
          </>
        }
      >
        <form id="fy-form" onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Label (e.g. 2028–2029) *</label>
            <input required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm font-mono" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">Start Date *</label>
              <input required type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#334155]">End Date *</label>
              <input required type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Remarks</label>
            <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ---------------- USERS & RBAC ---------------- */
interface ManagedUser {
  id: number;
  email: string;
  fullName: string;
  roleId: number;
  roleCode: string;
  roleName: string;
  departmentId: number | null;
  departmentName: string | null;
  hospitalId: number | null;
  hospitalName: string | null;
  active: boolean;
  lastLoginAt: string | null;
}
interface RoleRow {
  id: number;
  code: string;
  name: string;
  description: string | null;
}
interface HospitalOption {
  id: number;
  name: string;
  hospitalCode: string;
}

export function UsersView({ departments }: { departments: Department[] }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [hospitals, setHospitals] = useState<HospitalOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ email: '', fullName: '', roleId: 0, departmentId: '', hospitalId: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes, hRes] = await Promise.all([
        authFetch('/api/users'),
        authFetch('/api/roles'),
        authFetch('/api/hospitals'),
      ]);
      const uJson = await uRes.json();
      const rJson = await rRes.json();
      const hJson = await hRes.json();
      if (!uRes.ok) throw new Error(uJson.error || 'Access denied.');
      setUsers(uJson.users || []);
      setRoles(rJson.roles || []);
      setHospitals(hJson.hospitals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateUser = async (id: number, patch: Record<string, unknown>) => {
    setError(null);
    const res = await authFetch(`/api/users/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
    if (!res.ok) {
      const j = await res.json();
      setError(j.error || 'Failed to update user.');
      return;
    }
    setNotice('User role & access updated.');
    await load();
  };

  const selectedFormRole = roles.find((r) => r.id === Number(form.roleId));
  const isHospitalRoleSelected = selectedFormRole?.code === 'hospital_staff';

  const addUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isHospitalRoleSelected && !form.hospitalId) {
      setError('Please select the empaneled hospital assigned to this Hospital Staff login.');
      return;
    }
    const res = await authFetch('/api/users', {
      method: 'POST',
      body: JSON.stringify({
        email: form.email,
        fullName: form.fullName,
        roleId: Number(form.roleId),
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        hospitalId: form.hospitalId ? Number(form.hospitalId) : null,
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      setError(j.error || 'Failed to add user.');
      return;
    }
    setModalOpen(false);
    setNotice(
      isHospitalRoleSelected
        ? 'Hospital Staff login pre-authorized. They will land directly in the Hospital Portal upon Google Sign-In.'
        : 'User pre-authorized. They will receive this role upon Google Sign-In.',
    );
    await load();
  };

  const columns: ColumnDef<ManagedUser>[] = [
    { key: 'fullName', label: 'Name', render: (r) => <span className="font-medium text-[#0F1E33]">{r.fullName}</span> },
    { key: 'email', label: 'Email ID', mono: true, render: (r) => r.email },
    {
      key: 'roleName',
      label: 'Role',
      render: (r) => (
        <select
          value={r.roleId}
          onChange={(e) => updateUser(r.id, { roleId: Number(e.target.value) })}
          className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
        >
          {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
        </select>
      ),
    },
    {
      key: 'departmentName',
      label: 'Dept. / Hospital Scope',
      render: (r) =>
        r.roleCode === 'hospital_staff' ? (
          <select
            value={r.hospitalId ?? ''}
            onChange={(e) => updateUser(r.id, { hospitalId: e.target.value ? Number(e.target.value) : null })}
            className="rounded border border-[#164E87]/50 bg-[#F0F7FF] px-2 py-1 text-xs font-medium text-[#0B2545]"
          >
            <option value="">Select Hospital…</option>
            {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        ) : (
          <select
            value={r.departmentId ?? ''}
            onChange={(e) => updateUser(r.id, { departmentId: e.target.value ? Number(e.target.value) : null })}
            className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        ),
    },
    {
      key: 'active',
      label: 'Status',
      render: (r) => <StatusText value={r.active ? 'Active' : 'Inactive'} />,
    },
    {
      key: 'actions',
      label: 'Access',
      align: 'right',
      sortable: false,
      render: (r) => (
        <button
          type="button"
          onClick={() => updateUser(r.id, { active: !r.active })}
          className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] hover:bg-[#F4F6F9]"
        >
          {r.active ? 'Deactivate' : 'Activate'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F1E33]">User Management &amp; Role-Based Access Control</h2>
          <p className="text-xs text-[#52637A]">
            Manage authorized CIAL users, departmental scoping, and Hospital Staff coordinator logins linked to empaneled hospitals.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const hospRole = roles.find((r) => r.code === 'hospital_staff');
              setError(null);
              setForm({
                email: '',
                fullName: '',
                roleId: hospRole?.id ?? roles[0]?.id ?? 0,
                departmentId: '',
                hospitalId: hospitals[0]?.id ? String(hospitals[0].id) : '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#164E87] bg-white px-3 py-2 text-xs font-medium text-[#164E87] hover:bg-[#EAF2FA] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" /> Add Hospital Staff
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setForm({ email: '', fullName: '', roleId: roles[1]?.id ?? roles[0]?.id ?? 0, departmentId: '', hospitalId: '' });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" /> Pre-Authorize User
          </button>
        </div>
      </div>
      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}
      <DataTable rows={users} columns={columns} loading={loading} exportTitle="Authorized Users" exportFilename="CIAL_EMMS_Users" />
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={isHospitalRoleSelected ? 'Pre-Authorize Hospital Staff Login' : 'Pre-Authorize User'}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]">Cancel</button>
            <button type="submit" form="usr-form" className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white">Save</button>
          </>
        }
      >
        <form id="usr-form" onSubmit={addUser} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Full Name *</label>
            <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Google Email ID *</label>
            <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Role *</label>
            <select required value={form.roleId} onChange={(e) => setForm({ ...form, roleId: Number(e.target.value) })} className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          {isHospitalRoleSelected ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0B2545]">Assigned Empaneled Hospital *</label>
              <select required value={form.hospitalId} onChange={(e) => setForm({ ...form, hospitalId: e.target.value })} className="w-full rounded border border-[#164E87] bg-[#F0F7FF] px-3 py-1.5 text-sm">
                <option value="">Select Hospital…</option>
                {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.hospitalCode})</option>)}
              </select>
              <p className="mt-1 text-[11px] text-[#52637A]">
                This account will only see employees referred to this hospital and can mark visits and attach PDF reports.
              </p>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium">Department (for Department User role)</label>
              <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm">
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}

/* ---------------- NOTIFICATIONS & ALERT RECIPIENTS ---------------- */
interface PortalUserOption {
  id: number;
  fullName: string;
  email: string;
  roleName: string;
  departmentId: number | null;
}

const ALERT_LABEL_MAP = new Map<string, string>(ALERT_TYPE_OPTIONS.map((a) => [a.key, a.label]));
const ALL_ALERT_KEYS = ALERT_TYPE_OPTIONS.map((a) => a.key);

interface RecipientFormState {
  recipientType: 'user' | 'external';
  userId: string;
  name: string;
  email: string;
  designation: string;
  departmentId: string;
  alertTypes: string[];
  channels: string[];
  minSeverity: 'info' | 'warning' | 'critical';
  active: boolean;
}

const DEFAULT_RECIPIENT_FORM: RecipientFormState = {
  recipientType: 'external',
  userId: '',
  name: '',
  email: '',
  designation: '',
  departmentId: '',
  alertTypes: [...ALL_ALERT_KEYS],
  channels: ['in_app', 'email'],
  minSeverity: 'info',
  active: true,
};

export function NotificationsView({
  user,
  departments,
  onReadChange,
}: {
  user: AppUser;
  departments: Department[];
  onReadChange: () => void;
}) {
  const canManageRecipients = user.roleCode === 'super_admin' || user.roleCode === 'hr_admin';
  const [tab, setTab] = useState<'inbox' | 'recipients'>('inbox');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Recipients state
  const [recipients, setRecipients] = useState<NotificationRecipient[]>([]);
  const [portalUsers, setPortalUsers] = useState<PortalUserOption[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [recipientNotice, setRecipientNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecipient, setEditingRecipient] = useState<NotificationRecipient | null>(null);
  const [savingRecipient, setSavingRecipient] = useState(false);
  const [form, setForm] = useState<RecipientFormState>(DEFAULT_RECIPIENT_FORM);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/notifications');
      const json = await res.json();
      setItems(json.notifications || []);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecipients = useCallback(async () => {
    if (!canManageRecipients) return;
    setLoadingRecipients(true);
    setRecipientError(null);
    try {
      const res = await authFetch('/api/notification-recipients');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to load alert recipients.');
      setRecipients(json.recipients || []);
      setPortalUsers(json.portalUsers || []);
    } catch (err) {
      setRecipientError(err instanceof Error ? err.message : 'Unable to load alert recipients.');
    } finally {
      setLoadingRecipients(false);
    }
  }, [canManageRecipients]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (canManageRecipients && tab === 'recipients') {
      loadRecipients();
    }
  }, [canManageRecipients, tab, loadRecipients]);

  const markRead = async (id: number | 'all') => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PUT' });
    await loadNotifications();
    onReadChange();
  };

  const openAddRecipient = () => {
    setEditingRecipient(null);
    setRecipientError(null);
    setForm({ ...DEFAULT_RECIPIENT_FORM, alertTypes: [...ALL_ALERT_KEYS], channels: ['in_app', 'email'] });
    setModalOpen(true);
  };

  const openEditRecipient = (r: NotificationRecipient) => {
    setEditingRecipient(r);
    setRecipientError(null);
    setForm({
      recipientType: r.userId ? 'user' : 'external',
      userId: r.userId ? String(r.userId) : '',
      name: r.name,
      email: r.email,
      designation: r.designation ?? '',
      departmentId: r.departmentId ? String(r.departmentId) : '',
      alertTypes: Array.isArray(r.alertTypes) ? [...r.alertTypes] : [],
      channels: Array.isArray(r.channels) ? [...r.channels] : ['email'],
      minSeverity: (r.minSeverity as 'info' | 'warning' | 'critical') || 'info',
      active: r.active,
    });
    setModalOpen(true);
  };

  const handleSelectPortalUser = (userIdStr: string) => {
    if (!userIdStr) {
      setForm((prev) => ({ ...prev, recipientType: 'external', userId: '' }));
      return;
    }
    const u = portalUsers.find((p) => String(p.id) === userIdStr);
    if (u) {
      setForm((prev) => ({
        ...prev,
        recipientType: 'user',
        userId: String(u.id),
        name: u.fullName || u.email.split('@')[0],
        email: u.email,
        designation: prev.designation || u.roleName,
        departmentId: u.departmentId ? String(u.departmentId) : prev.departmentId,
      }));
    }
  };

  const toggleAlertType = (key: string) => {
    setForm((prev) => ({
      ...prev,
      alertTypes: prev.alertTypes.includes(key)
        ? prev.alertTypes.filter((k) => k !== key)
        : [...prev.alertTypes, key],
    }));
  };

  const toggleChannel = (channel: string) => {
    setForm((prev) => ({
      ...prev,
      channels: prev.channels.includes(channel)
        ? prev.channels.filter((c) => c !== channel)
        : [...prev.channels, channel],
    }));
  };

  const handleSaveRecipient = async (e: FormEvent) => {
    e.preventDefault();
    setRecipientError(null);
    setRecipientNotice(null);

    if (form.alertTypes.length === 0) {
      setRecipientError('Select at least one alert event for this recipient.');
      return;
    }
    if (form.channels.length === 0) {
      setRecipientError('Select at least one delivery channel.');
      return;
    }

    setSavingRecipient(true);
    try {
      const payload = {
        recipientType: form.userId ? 'user' : 'external',
        userId: form.userId ? Number(form.userId) : null,
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        designation: form.designation.trim() || null,
        departmentId: form.departmentId ? Number(form.departmentId) : null,
        alertTypes: form.alertTypes,
        channels: form.channels,
        minSeverity: form.minSeverity,
        active: form.active,
      };
      const url = editingRecipient
        ? `/api/notification-recipients/${editingRecipient.id}`
        : '/api/notification-recipients';
      const method = editingRecipient ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save alert recipient.');

      setModalOpen(false);
      setRecipientNotice(
        editingRecipient
          ? `Updated alert recipient ${payload.name} (${payload.email}).`
          : `Added ${payload.name} (${payload.email}) to alert notifications.`,
      );
      await loadRecipients();
    } catch (err) {
      setRecipientError(err instanceof Error ? err.message : 'Failed to save alert recipient.');
    } finally {
      setSavingRecipient(false);
    }
  };

  const handleToggleActive = async (r: NotificationRecipient) => {
    setRecipientError(null);
    setRecipientNotice(null);
    const res = await authFetch(`/api/notification-recipients/${r.id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: !r.active }),
    });
    const json = await res.json();
    if (!res.ok) {
      setRecipientError(json.error || 'Failed to update status.');
      return;
    }
    setRecipientNotice(`${r.name} is now ${!r.active ? 'active' : 'paused'} for alerts.`);
    await loadRecipients();
  };

  const handleDeleteRecipient = async (r: NotificationRecipient) => {
    setRecipientError(null);
    setRecipientNotice(null);
    const res = await authFetch(`/api/notification-recipients/${r.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      setRecipientError(json.error || 'Failed to remove recipient.');
      return;
    }
    setRecipientNotice(`Removed ${r.name} (${r.email}) from alert recipients.`);
    await loadRecipients();
  };

  const activeCount = recipients.filter((r) => r.active).length;
  const emailEnabledCount = recipients.filter((r) => r.active && r.channels?.includes('email')).length;
  const externalCount = recipients.filter((r) => !r.userId).length;

  const recipientColumns: ColumnDef<NotificationRecipient>[] = [
    {
      key: 'name',
      label: 'Recipient',
      render: (r) => (
        <div>
          <p className="font-medium text-[#0F1E33]">{r.name}</p>
          <p className="text-[11px] text-[#64748B]">
            {[r.designation || (r.userId ? 'Portal User' : 'External Contact'), r.departmentName].filter(Boolean).join(' · ')}
          </p>
        </div>
      ),
      exportValue: (r) => r.name,
    },
    { key: 'email', label: 'Email Address', mono: true, render: (r) => r.email },
    {
      key: 'alertTypes',
      label: 'Subscribed Alerts',
      sortable: false,
      render: (r) => {
        const list = Array.isArray(r.alertTypes) ? r.alertTypes : [];
        if (list.length === ALL_ALERT_KEYS.length) {
          return <span className="text-xs font-medium text-[#164E87]">All alert types ({list.length})</span>;
        }
        return (
          <p className="max-w-xs text-xs leading-relaxed text-[#334155]">
            {list.map((k) => ALERT_LABEL_MAP.get(k) || k).join(', ')}
          </p>
        );
      },
      exportValue: (r) => (r.alertTypes || []).map((k) => ALERT_LABEL_MAP.get(k) || k).join('; '),
    },
    {
      key: 'channels',
      label: 'Channels',
      sortable: false,
      render: (r) => (
        <span className="text-xs text-[#334155]">
          {(r.channels || []).map((c) => (c === 'email' ? 'Email' : 'In-App')).join(' · ')}
        </span>
      ),
      exportValue: (r) => (r.channels || []).join(', '),
    },
    {
      key: 'minSeverity',
      label: 'Min. Severity',
      render: (r) => (
        <span className="text-xs capitalize text-[#475569]">{r.minSeverity}</span>
      ),
    },
    {
      key: 'active',
      label: 'Status',
      render: (r) => <StatusText value={r.active ? 'Active' : 'Inactive'} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      sortable: false,
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openEditRecipient(r)}
            className="rounded border border-[#CBD5E1] bg-white p-1.5 text-[#334155] hover:bg-[#F4F6F9]"
            title="Edit recipient"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleToggleActive(r)}
            className="rounded border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#F4F6F9]"
          >
            {r.active ? 'Pause' : 'Enable'}
          </button>
          <button
            type="button"
            onClick={() => handleDeleteRecipient(r)}
            className="rounded border border-[#FECACA] bg-white p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2]"
            title="Remove recipient"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0F1E33]">Alerts &amp; Notification Recipients</h2>
          <p className="text-xs text-[#52637A]">
            Monitor operational alerts and configure who should be notified or alerted by email address.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {tab === 'inbox' && (
            <button
              type="button"
              onClick={() => markRead('all')}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#164E87] hover:bg-[#EAF2FA] whitespace-nowrap shrink-0"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
            </button>
          )}
          {canManageRecipients && tab === 'recipients' && (
            <button
              type="button"
              onClick={openAddRecipient}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2545] whitespace-nowrap shrink-0"
            >
              <MailPlus className="h-3.5 w-3.5" /> Add Recipient / Email
            </button>
          )}
        </div>
      </div>

      {canManageRecipients && (
        <div className="inline-flex items-center gap-1 rounded-lg border border-[#DDE3EC] bg-[#EEF2F6] p-1">
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'inbox' ? 'bg-white text-[#0B2545] shadow-xs' : 'text-[#52637A] hover:text-[#0F1E33]'
            }`}
          >
            Alert Inbox
          </button>
          <button
            type="button"
            onClick={() => setTab('recipients')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'recipients' ? 'bg-white text-[#0B2545] shadow-xs' : 'text-[#52637A] hover:text-[#0F1E33]'
            }`}
          >
            Recipients &amp; Email Alerts
          </button>
        </div>
      )}

      {tab === 'inbox' ? (
        <div className="divide-y divide-[#DDE3EC] rounded-lg border border-[#DDE3EC] bg-white">
          {loading ? (
            <p className="p-8 text-center text-xs text-[#64748B]">Loading alerts…</p>
          ) : items.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#64748B]">No notifications available.</p>
          ) : (
            items.map((n) => (
              <div key={n.id} className={`flex items-start justify-between gap-4 px-5 py-3.5 ${n.isRead ? 'bg-white' : 'bg-[#F0F7FF]'}`}>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[#0F1E33]">{n.title}</p>
                  <p className="mt-0.5 text-xs text-[#475569]">{n.message}</p>
                  <p className="mt-1 font-mono text-[10px] text-[#64748B]">
                    {n.severity.toUpperCase()} · {ALERT_LABEL_MAP.get(n.type) || n.type} · {new Date(n.createdAt).toLocaleString()}
                  </p>
                  {canManageRecipients && n.recipientEmails && n.recipientEmails.length > 0 && (
                    <p className="mt-1 text-[11px] text-[#164E87]">
                      Matched recipients: <span className="font-mono text-[#334155]">{n.recipientEmails.join(', ')}</span>
                    </p>
                  )}
                </div>
                {!n.isRead && (
                  <button type="button" onClick={() => markRead(n.id)} className="shrink-0 text-[11px] font-medium text-[#164E87] hover:underline whitespace-nowrap">
                    Mark read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {recipientError && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{recipientError}</div>}
          {recipientNotice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{recipientNotice}</div>}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
              <p className="text-[11px] text-[#64748B]">Configured Recipients</p>
              <p className="mt-0.5 font-mono text-xl font-semibold text-[#0B2545] tabular-nums">{recipients.length}</p>
            </div>
            <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
              <p className="text-[11px] text-[#64748B]">Active</p>
              <p className="mt-0.5 font-mono text-xl font-semibold text-[#15803D] tabular-nums">{activeCount}</p>
            </div>
            <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
              <p className="text-[11px] text-[#64748B]">Email Alert Subscribers</p>
              <p className="mt-0.5 font-mono text-xl font-semibold text-[#164E87] tabular-nums">{emailEnabledCount}</p>
            </div>
            <div className="rounded-lg border border-[#DDE3EC] bg-white px-4 py-3">
              <p className="text-[11px] text-[#64748B]">External Email Contacts</p>
              <p className="mt-0.5 font-mono text-xl font-semibold text-[#475569] tabular-nums">{externalCount}</p>
            </div>
          </div>

          <p className="text-xs text-[#52637A]">
            Every new alert automatically matches active recipients subscribed to that event type and severity level and records their email addresses in the Alert Inbox. Connect an SMTP or email gateway on the server to enable automatic outbound email delivery.
          </p>

          <DataTable
            rows={recipients}
            columns={recipientColumns}
            loading={loadingRecipients}
            exportTitle="Alert & Notification Recipients"
            exportFilename="CIAL_Alert_Recipients"
          />

          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title={editingRecipient ? 'Edit Alert Recipient' : 'Add Alert Recipient / Email'}
            maxWidthClass="max-w-lg"
            footer={
              <>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#334155]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="recipient-form"
                  disabled={savingRecipient}
                  className="rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-60"
                >
                  {savingRecipient ? 'Saving…' : editingRecipient ? 'Save Changes' : 'Add Recipient'}
                </button>
              </>
            }
          >
            <form id="recipient-form" onSubmit={handleSaveRecipient} className="space-y-4">
              {portalUsers.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">
                    Link Existing Portal User (optional)
                  </label>
                  <select
                    value={form.userId}
                    onChange={(e) => handleSelectPortalUser(e.target.value)}
                    className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">External / Custom Email Address</option>
                    {portalUsers.map((pu) => (
                      <option key={pu.id} value={pu.id}>
                        {pu.fullName || pu.email} ({pu.email}) — {pu.roleName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">Name / Group *</label>
                  <input
                    required
                    placeholder="e.g. HR Medical Desk"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">Email Address *</label>
                  <input
                    required
                    type="email"
                    placeholder="name@cial.aero"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">Designation / Role Note</label>
                  <input
                    placeholder="e.g. GM (HR) / Medical Officer"
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    className="w-full rounded border border-[#CBD5E1] px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">Department (optional)</label>
                  <select
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                    className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="">All / Not Specific</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-[#334155]">Notify For Events *</label>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, alertTypes: [...ALL_ALERT_KEYS] })}
                      className="text-[#164E87] hover:underline"
                    >
                      Select All
                    </button>
                    <span className="text-[#CBD5E1]">|</span>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, alertTypes: [] })}
                      className="text-[#64748B] hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 rounded-md border border-[#DDE3EC] bg-[#F8FAFC] p-3 sm:grid-cols-2">
                  {ALERT_TYPE_OPTIONS.map((opt) => (
                    <label key={opt.key} className="flex cursor-pointer items-center gap-2 text-xs text-[#0F1E33]">
                      <input
                        type="checkbox"
                        checked={form.alertTypes.includes(opt.key)}
                        onChange={() => toggleAlertType(opt.key)}
                        className="rounded border-[#94A3B8] accent-[#164E87]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#334155]">Delivery Channels *</label>
                  <div className="flex items-center gap-4 pt-1">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#0F1E33]">
                      <input
                        type="checkbox"
                        checked={form.channels.includes('in_app')}
                        onChange={() => toggleChannel('in_app')}
                        className="rounded border-[#94A3B8] accent-[#164E87]"
                      />
                      In-App Alert
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#0F1E33]">
                      <input
                        type="checkbox"
                        checked={form.channels.includes('email')}
                        onChange={() => toggleChannel('email')}
                        className="rounded border-[#94A3B8] accent-[#164E87]"
                      />
                      Email Alert
                    </label>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#334155]">Minimum Severity</label>
                  <select
                    value={form.minSeverity}
                    onChange={(e) => setForm({ ...form, minSeverity: e.target.value as 'info' | 'warning' | 'critical' })}
                    className="w-full rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-sm"
                  >
                    <option value="info">Info (All alerts)</option>
                    <option value="warning">Warning &amp; Critical only</option>
                    <option value="critical">Critical only</option>
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="rounded border-[#94A3B8] accent-[#164E87]"
                />
                Active (receive matching notifications &amp; alerts)
              </label>

              {recipientError && (
                <div className="rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
                  {recipientError}
                </div>
              )}
            </form>
          </Modal>
        </div>
      )}
    </div>
  );
}

/* ---------------- AUDIT LOGS ---------------- */
export function AuditLogsView() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/audit-logs?limit=250')
      .then((r) => r.json())
      .then((j) => setLogs(j.logs || []))
      .finally(() => setLoading(false));
  }, []);

  const columns: ColumnDef<AuditLogItem>[] = [
    { key: 'createdAt', label: 'Timestamp', mono: true, render: (r) => new Date(r.createdAt).toLocaleString(), exportValue: (r) => new Date(r.createdAt).toLocaleString() },
    { key: 'userEmail', label: 'User', render: (r) => <div><p className="font-medium text-[#0F1E33]">{r.userEmail}</p><p className="text-[10px] text-[#64748B]">{r.userRole}</p></div> },
    { key: 'action', label: 'Action', mono: true, render: (r) => <span className="font-semibold text-[#164E87]">{r.action}</span> },
    { key: 'entityType', label: 'Module', mono: true, render: (r) => r.entityType },
    { key: 'summary', label: 'Summary', render: (r) => r.summary },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0F1E33]">Audit Trail</h2>
        <p className="text-xs text-[#52637A]">Complete chronological record of allocations, reschedules, cancellations, uploads, role changes, and backups.</p>
      </div>
      <DataTable rows={logs} columns={columns} loading={loading} exportTitle="System Audit Trail" exportFilename="CIAL_EMMS_Audit_Trail" />
    </div>
  );
}

/* ---------------- SETTINGS & BACKUP ---------------- */
export function SettingsView({ user, onSaved }: { user: AppUser; onSaved: () => void }) {
  const isAdmin = user.roleCode === 'super_admin';
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/settings')
      .then((r) => r.json())
      .then((j) => setSettings(j.settings || {}));
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings }),
      });
      if (!res.ok) throw new Error('Failed to save settings.');
      setNotice('Organization and referral letter settings saved.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleBackup = async () => {
    setError(null);
    try {
      const res = await authFetch('/api/admin/backup');
      if (!res.ok) throw new Error('Backup failed.');
      const json = await res.json();
      const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CIAL_EMMS_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Full database JSON backup downloaded and logged in Audit Trail.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold text-[#0F1E33]">Organization Settings &amp; Database Backup</h2>
        <p className="text-xs text-[#52637A]">Configure letterhead metadata, default signatory, session timeout, and backup exports.</p>
      </div>
      {error && <div className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">{error}</div>}
      {notice && <div className="rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#15803D]">{notice}</div>}

      <form onSubmit={handleSave} className="space-y-4 rounded-lg border border-[#DDE3EC] bg-white p-6">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#334155]">Organization Name (Letterhead)</label>
          <input disabled={!isAdmin} value={settings.org_name ?? ''} onChange={(e) => setSettings({ ...settings, org_name: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC]" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[#334155]">Department Subtitle</label>
          <input disabled={!isAdmin} value={settings.org_department ?? ''} onChange={(e) => setSettings({ ...settings, org_department: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC]" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[#334155]">Postal Address</label>
          <input disabled={!isAdmin} value={settings.org_address ?? ''} onChange={(e) => setSettings({ ...settings, org_address: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC]" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Default Referral Signatory Name</label>
            <input disabled={!isAdmin} value={settings.referral_signatory_name ?? ''} onChange={(e) => setSettings({ ...settings, referral_signatory_name: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Signatory Designation</label>
            <input disabled={!isAdmin} value={settings.referral_signatory_designation ?? ''} onChange={(e) => setSettings({ ...settings, referral_signatory_designation: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm disabled:bg-[#F8FAFC]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Auto Session Timeout (Minutes)</label>
            <input disabled={!isAdmin} type="number" min={5} max={240} value={settings.session_timeout_minutes ?? '30'} onChange={(e) => setSettings({ ...settings, session_timeout_minutes: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono disabled:bg-[#F8FAFC]" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#334155]">Empanelment Expiry Alert (Days)</label>
            <input disabled={!isAdmin} type="number" min={7} max={180} value={settings.empanelment_expiry_alert_days ?? '45'} onChange={(e) => setSettings({ ...settings, empanelment_expiry_alert_days: e.target.value })} className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-sm font-mono disabled:bg-[#F8FAFC]" />
          </div>
        </div>
        {isAdmin && (
          <div className="pt-2">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-md bg-[#164E87] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2545] disabled:opacity-50">
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        )}
      </form>

      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#DDE3EC] bg-white p-6">
          <div>
            <h3 className="text-sm font-semibold text-[#0F1E33]">Database Backup Export</h3>
            <p className="mt-0.5 text-xs text-[#52637A]">Download a structured JSON snapshot of all master records, annual empanelments, allocations, examinations, and audit trails.</p>
          </div>
          <button type="button" onClick={handleBackup} className="inline-flex items-center gap-1.5 rounded-md border border-[#164E87] bg-[#EAF2FA] px-4 py-2 text-xs font-semibold text-[#164E87] hover:bg-[#164E87] hover:text-white whitespace-nowrap">
            <DatabaseBackup className="h-4 w-4" /> Export JSON Backup
          </button>
        </div>
      )}
    </div>
  );
}
