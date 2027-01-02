import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserCog,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { VA_CHANNEL_OPTIONS } from '../shared/settings.ts';
import {
  AdminUserFormModal,
  ConfirmDeleteModal,
  InvoiceFormModal,
  MemberFormModal,
  type AdminUserFormPayload,
  type InvoiceFormPayload,
  type MemberFormPayload,
} from './AdminCrudModals.tsx';
import type {
  AdminAccountPublic,
  AdminAuthStatus,
  AdminHomeworkSummary,
  AdminInvoiceRecord,
  AdminMemberRecord,
  AdminOverviewStats,
  AdminSecretStatus,
  AdminSettingsResponse,
  AppRuntimeSettings,
  CoinPackage,
  CoinTransaction,
  PaymentOrder,
  StudentProfile,
} from '../shared/types.ts';

type AdminTab = 'overview' | 'members' | 'invoices' | 'settings' | 'account';
type SettingsSection = 'binderpay' | 'whatsapp' | 'economy' | 'packages';

interface AdminDashboardProps {
  onBackToApp: () => void;
  onSettingsUpdated?: (settings: AppRuntimeSettings) => void;
}

interface OverviewResponse {
  stats: AdminOverviewStats;
  recentInvoices: AdminInvoiceRecord[];
  recentMembers: AdminMemberRecord[];
  paymentMode?: 'binderpay' | 'sandbox-preview';
  aiMode?: string;
}

interface MemberDetailResponse {
  member: StudentProfile;
  homeworkCount: number;
  homework?: AdminHomeworkSummary[];
  transactions: CoinTransaction[];
  invoices: PaymentOrder[];
}

function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount || 0).toLocaleString('id-ID')}`;
}

function formatNumber(n: number): string {
  return Math.round(n || 0).toLocaleString('id-ID');
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function formatTodayIndo(): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function paymentStatusMeta(status: PaymentOrder['status']): {
  label: string;
  textTone: string;
} {
  switch (status) {
    case 'paid':
      return { label: 'Lunas', textTone: 'text-emerald-700' };
    case 'pending':
      return { label: 'Menunggu', textTone: 'text-amber-700' };
    case 'expired':
      return { label: 'Kedaluwarsa', textTone: 'text-slate-500' };
    case 'failed':
      return { label: 'Gagal', textTone: 'text-rose-600' };
  }
}

function paymentMethodLabel(method: PaymentOrder['paymentMethod']): string {
  switch (method) {
    case 'qris':
      return 'QRIS';
    case 'gopay':
      return 'GoPay · QRIS';
    case 'dana':
      return 'DANA · QRIS';
    case 'ovo':
      return 'OVO · QRIS';
    case 'va':
      return 'Virtual Account';
    default:
      return method;
  }
}

function secretSourceMeta(source: 'env' | 'db' | 'none'): { label: string; tone: string } {
  if (source === 'env') return { label: 'Aktif dari Server Env', tone: 'text-emerald-700' };
  if (source === 'db') return { label: 'Tersimpan di Database', tone: 'text-orange-700' };
  return { label: 'Belum Diatur', tone: 'text-slate-400' };
}

const INPUT_CLASS =
  'w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15';

const TEXTAREA_CLASS =
  'w-full p-3 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onBackToApp,
  onSettingsUpdated,
}) => {
  // Admin bearer token lives strictly in React state/memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envOverrideActive, setEnvOverrideActive] = useState(false);
  const [admin, setAdmin] = useState<AdminAccountPublic | null>(null);

  // Auth form states
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authSetupSecret, setAuthSetupSecret] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation & UI
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('binderpay');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Overview state
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  // Members state
  const [members, setMembers] = useState<AdminMemberRecord[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStage, setMemberStage] = useState<string>('ALL');
  const [selectedMemberDetail, setSelectedMemberDetail] = useState<MemberDetailResponse | null>(null);
  const [memberDetailLoading, setMemberDetailLoading] = useState(false);

  // Coin adjust modal
  const [coinModalMember, setCoinModalMember] = useState<AdminMemberRecord | null>(null);
  const [coinDelta, setCoinDelta] = useState<string>('10');
  const [coinBucket, setCoinBucket] = useState<'paid' | 'free'>('paid');
  const [coinNote, setCoinNote] = useState<string>('Penyesuaian manual oleh Admin');
  const [coinSubmitting, setCoinSubmitting] = useState(false);

  // Reset password modal
  const [pwModalMember, setPwModalMember] = useState<AdminMemberRecord | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [pwSubmitting, setPwSubmitting] = useState(false);

  // Invoices state
  const [invoices, setInvoices] = useState<AdminInvoiceRecord[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>('all');
  const [selectedInvoice, setSelectedInvoice] = useState<AdminInvoiceRecord | null>(null);
  const [invoiceActionBusyId, setInvoiceActionBusyId] = useState<string | null>(null);

  // Settings state
  const [settingsForm, setSettingsForm] = useState<AppRuntimeSettings | null>(null);
  const [secretStatus, setSecretStatus] = useState<AdminSecretStatus | null>(null);
  const [paymentMode, setPaymentMode] = useState<'binderpay' | 'sandbox-preview'>('sandbox-preview');
  const [wautomationConfigured, setWautomationConfigured] = useState(false);
  const [defaultCallbackPath, setDefaultCallbackPath] = useState('/api/payments/binderpay/webhook');
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Write-only secret inputs
  const [binderpayPrivateKeyInput, setBinderpayPrivateKeyInput] = useState('');
  const [binderpayPublicKeyInput, setBinderpayPublicKeyInput] = useState('');
  const [adPostbackSecretInput, setAdPostbackSecretInput] = useState('');
  const [wautomationApiKeyInput, setWautomationApiKeyInput] = useState('');
  const [clearPrivateKey, setClearPrivateKey] = useState(false);
  const [clearPublicKey, setClearPublicKey] = useState(false);
  const [clearAdSecret, setClearAdSecret] = useState(false);
  const [clearWautomationKey, setClearWautomationKey] = useState(false);
  const [testWaNumber, setTestWaNumber] = useState('');
  const [testWaSending, setTestWaSending] = useState(false);
  const [testWaFeedback, setTestWaFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  // Account settings form
  const [acctName, setAcctName] = useState('');
  const [acctEmail, setAcctEmail] = useState('');
  const [acctCurrentPassword, setAcctCurrentPassword] = useState('');
  const [acctNewPassword, setAcctNewPassword] = useState('');
  const [acctSaving, setAcctSaving] = useState(false);

  // CRUD modals & multi-admin state
  const [memberFormModal, setMemberFormModal] = useState<{
    mode: 'create' | 'edit';
    member?: AdminMemberRecord | null;
  } | null>(null);
  const [memberFormSaving, setMemberFormSaving] = useState(false);

  const [invoiceFormModal, setInvoiceFormModal] = useState<{
    mode: 'create' | 'edit';
    invoice?: AdminInvoiceRecord | null;
  } | null>(null);
  const [invoiceFormSaving, setInvoiceFormSaving] = useState(false);

  const [adminUsers, setAdminUsers] = useState<AdminAccountPublic[]>([]);
  const [adminUsersLoading, setAdminUsersLoading] = useState(false);
  const [adminUserModal, setAdminUserModal] = useState<{
    mode: 'create' | 'edit';
    account?: AdminAccountPublic | null;
  } | null>(null);
  const [adminUserSaving, setAdminUserSaving] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState<{
    title: string;
    description: string;
    targetLabel?: string;
    confirmLabel?: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const adminFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers);
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      if (adminToken) {
        headers.set('Authorization', `Bearer ${adminToken}`);
      }
      const res = await fetch(url, {
        ...init,
        credentials: 'same-origin',
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (
          res.status === 401 &&
          url !== '/api/admin/auth/login' &&
          url !== '/api/admin/auth/setup'
        ) {
          setAdmin(null);
          setAdminToken(null);
        }
        throw new Error(
          typeof (data as { error?: unknown }).error === 'string'
            ? (data as { error: string }).error
            : `Permintaan gagal (${res.status}).`
        );
      }
      return data as T;
    },
    [adminToken]
  );

  const checkAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const data = await adminFetch<AdminAuthStatus>('/api/admin/auth/status');
      setNeedsSetup(data.needsSetup);
      setEnvOverrideActive(data.envOverrideActive);
      setAdmin(data.authenticated ? data.admin : null);
      if (data.admin) {
        setAcctName(data.admin.name);
        setAcctEmail(data.admin.email);
      }
    } catch {
      setAdmin(null);
    } finally {
      setAuthLoading(false);
    }
  }, [adminFetch]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const data = await adminFetch<OverviewResponse>('/api/admin/overview');
      setOverview(data);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
    } finally {
      setOverviewLoading(false);
    }
  }, [adminFetch, showToast]);

  const loadMembers = useCallback(
    async (search = memberSearch, stage = memberStage) => {
      setMembersLoading(true);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('q', search.trim());
        if (stage !== 'ALL') params.set('stage', stage);
        const data = await adminFetch<{ items: AdminMemberRecord[]; total: number }>(
          `/api/admin/members?${params.toString()}`
        );
        setMembers(data.items);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal memuat daftar member.');
      } finally {
        setMembersLoading(false);
      }
    },
    [adminFetch, memberSearch, memberStage, showToast]
  );

  const loadInvoices = useCallback(
    async (search = invoiceSearch, status = invoiceStatusFilter) => {
      setInvoicesLoading(true);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('q', search.trim());
        if (status !== 'all') params.set('status', status);
        const data = await adminFetch<{ items: AdminInvoiceRecord[]; total: number }>(
          `/api/admin/invoices?${params.toString()}`
        );
        setInvoices(data.items);
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Gagal memuat daftar invoice.');
      } finally {
        setInvoicesLoading(false);
      }
    },
    [adminFetch, invoiceSearch, invoiceStatusFilter, showToast]
  );

  const loadSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const data = await adminFetch<AdminSettingsResponse>('/api/admin/settings');
      setSettingsForm(data.settings);
      setSecretStatus(data.secrets);
      setPaymentMode(data.paymentMode);
      setWautomationConfigured(Boolean(data.wautomationConfigured));
      setDefaultCallbackPath(data.defaultCallbackPath || '/api/payments/binderpay/webhook');
      setBinderpayPrivateKeyInput('');
      setBinderpayPublicKeyInput('');
      setAdPostbackSecretInput('');
      setWautomationApiKeyInput('');
      setClearPrivateKey(false);
      setClearPublicKey(false);
      setClearAdSecret(false);
      setClearWautomationKey(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memuat pengaturan.');
    } finally {
      setSettingsLoading(false);
    }
  }, [adminFetch, showToast]);

  const loadAdminUsers = useCallback(async () => {
    setAdminUsersLoading(true);
    try {
      const data = await adminFetch<{ items: AdminAccountPublic[] }>('/api/admin/admins');
      setAdminUsers(data.items || []);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memuat daftar akun admin.');
    } finally {
      setAdminUsersLoading(false);
    }
  }, [adminFetch, showToast]);

  useEffect(() => {
    if (!admin) return;
    if (activeTab === 'overview') void loadOverview();
    if (activeTab === 'members') void loadMembers();
    if (activeTab === 'invoices') void loadInvoices();
    if (activeTab === 'settings') void loadSettings();
    if (activeTab === 'account') void loadAdminUsers();
  }, [admin, activeTab, loadOverview, loadMembers, loadInvoices, loadSettings, loadAdminUsers]);

  const handleRefreshCurrent = () => {
    if (activeTab === 'overview') void loadOverview();
    else if (activeTab === 'members') void loadMembers();
    else if (activeTab === 'invoices') void loadInvoices();
    else if (activeTab === 'settings') void loadSettings();
    else if (activeTab === 'account') void loadAdminUsers();
  };

  // Auth handlers
  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authPassword !== authConfirmPassword) {
      setAuthError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const setupHeaders: Record<string, string> = {};
      if (authSetupSecret.trim()) {
        setupHeaders['X-Admin-Setup-Secret'] = authSetupSecret.trim();
      }
      const res = await adminFetch<{ admin: AdminAccountPublic; adminToken: string }>(
        '/api/admin/auth/setup',
        {
          method: 'POST',
          headers: setupHeaders,
          body: JSON.stringify({
            name: authName.trim(),
            email: authEmail.trim(),
            password: authPassword,
          }),
        }
      );
      setAdminToken(res.adminToken);
      setAdmin(res.admin);
      setNeedsSetup(false);
      setAcctName(res.admin.name);
      setAcctEmail(res.admin.email);
      setAuthPassword('');
      setAuthConfirmPassword('');
      setAuthSetupSecret('');
      showToast('success', 'Akun admin berhasil dibuat dan langsung aktif.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal membuat akun admin.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const res = await adminFetch<{ admin: AdminAccountPublic; adminToken: string }>(
        '/api/admin/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email: authEmail.trim(),
            password: authPassword,
          }),
        }
      );
      setAdminToken(res.adminToken);
      setAdmin(res.admin);
      setAcctName(res.admin.name);
      setAcctEmail(res.admin.email);
      setAuthPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Email atau kata sandi salah.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await adminFetch('/api/admin/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAdmin(null);
    setAdminToken(null);
    setOverview(null);
    setMembers([]);
    setInvoices([]);
    setAdminUsers([]);
    setSettingsForm(null);
  };

  // Member actions
  const openMemberDetail = async (memberId: string) => {
    setMemberDetailLoading(true);
    setSelectedMemberDetail(null);
    try {
      const data = await adminFetch<MemberDetailResponse>(
        `/api/admin/members/${encodeURIComponent(memberId)}`
      );
      setSelectedMemberDetail(data);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memuat detail member.');
    } finally {
      setMemberDetailLoading(false);
    }
  };

  const handleCoinAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coinModalMember) return;
    const parsed = Number(coinDelta);
    if (!Number.isFinite(parsed) || parsed === 0) {
      showToast('error', 'Masukkan angka penyesuaian koin (positif atau negatif, bukan 0).');
      return;
    }
    setCoinSubmitting(true);
    try {
      await adminFetch(`/api/admin/members/${encodeURIComponent(coinModalMember.id)}/coins`, {
        method: 'POST',
        body: JSON.stringify({
          delta: Math.round(parsed),
          bucket: coinBucket,
          note: coinNote.trim() || 'Penyesuaian oleh Admin',
        }),
      });
      showToast(
        'success',
        `Saldo koin ${coinModalMember.name} berhasil disesuaikan (${parsed > 0 ? '+' : ''}${Math.round(parsed)} Koin).`
      );
      setCoinModalMember(null);
      void loadMembers();
      if (selectedMemberDetail?.member.id === coinModalMember.id) {
        void openMemberDetail(coinModalMember.id);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyesuaikan koin.');
    } finally {
      setCoinSubmitting(false);
    }
  };

  const handleResetMemberPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwModalMember) return;
    if (resetPasswordValue.length < 6) {
      showToast('error', 'Kata sandi baru minimal 6 karakter.');
      return;
    }
    setPwSubmitting(true);
    try {
      await adminFetch(`/api/admin/members/${encodeURIComponent(pwModalMember.id)}/password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPasswordValue }),
      });
      showToast('success', `Kata sandi ${pwModalMember.name} berhasil direset.`);
      setPwModalMember(null);
      setResetPasswordValue('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mereset kata sandi.');
    } finally {
      setPwSubmitting(false);
    }
  };

  // Invoice actions
  const handleSyncInvoice = async (inv: AdminInvoiceRecord) => {
    setInvoiceActionBusyId(inv.id);
    try {
      const res = await adminFetch<{
        order: PaymentOrder;
        remoteStatus: string;
        credited: boolean;
      }>(`/api/admin/invoices/${encodeURIComponent(inv.id)}/sync`, { method: 'POST' });
      showToast(
        'success',
        res.credited
          ? `Status BinderPay: LUNAS. +${inv.coins} Koin otomatis masuk ke ${inv.studentName}.`
          : `Status terbaru dari BinderPay: ${res.remoteStatus.toUpperCase()}.`
      );
      void loadInvoices();
      if (selectedInvoice?.id === inv.id) {
        setSelectedInvoice({ ...inv, ...res.order });
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengecek status ke BinderPay.');
    } finally {
      setInvoiceActionBusyId(null);
    }
  };

  const handleUpdateInvoiceStatus = async (
    inv: AdminInvoiceRecord,
    targetStatus: 'paid' | 'expired' | 'failed'
  ) => {
    setInvoiceActionBusyId(inv.id);
    try {
      const res = await adminFetch<{ order: PaymentOrder; credited: boolean }>(
        `/api/admin/invoices/${encodeURIComponent(inv.id)}/status`,
        {
          method: 'POST',
          body: JSON.stringify({ status: targetStatus }),
        }
      );
      showToast(
        'success',
        targetStatus === 'paid'
          ? res.credited
            ? `Invoice ditandai LUNAS dan +${inv.coins} Koin masuk ke ${inv.studentName}.`
            : 'Invoice sudah berstatus LUNAS.'
          : `Status invoice diperbarui menjadi ${targetStatus.toUpperCase()}.`
      );
      void loadInvoices();
      if (activeTab === 'overview') void loadOverview();
      if (selectedInvoice?.id === inv.id) {
        setSelectedInvoice({ ...inv, ...res.order });
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal mengubah status invoice.');
    } finally {
      setInvoiceActionBusyId(null);
    }
  };

  // ==================== CRUD HANDLERS ====================
  const executeConfirmedDelete = async () => {
    if (!deleteConfirm) return;
    setDeleteBusy(true);
    try {
      await deleteConfirm.onConfirm();
      setDeleteConfirm(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleSaveMember = async (payload: MemberFormPayload) => {
    if (!memberFormModal) return;
    setMemberFormSaving(true);
    try {
      if (memberFormModal.mode === 'create') {
        await adminFetch('/api/admin/members', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('success', `Pelanggan "${payload.name}" berhasil ditambahkan.`);
      } else if (memberFormModal.member) {
        const id = memberFormModal.member.id;
        await adminFetch(`/api/admin/members/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: payload.name,
            whatsapp: payload.whatsapp,
            grade: payload.grade,
          }),
        });
        showToast('success', `Data pelanggan "${payload.name}" berhasil diperbarui.`);
        if (selectedMemberDetail?.member.id === id) {
          void openMemberDetail(id);
        }
      }
      setMemberFormModal(null);
      void loadMembers();
      if (overview) void loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan data pelanggan.');
    } finally {
      setMemberFormSaving(false);
    }
  };

  const requestDeleteMember = (target: { id: string; name: string; whatsapp?: string | null }) => {
    setDeleteConfirm({
      title: 'Hapus Akun Pelanggan?',
      description:
        'Seluruh data akun siswa, riwayat soal PR, gambar soal, mutasi koin, dan invoice terkait akan dihapus permanen dari database.',
      targetLabel: `${target.name}${target.whatsapp ? ` · ${target.whatsapp}` : ''}`,
      confirmLabel: 'Hapus Pelanggan',
      onConfirm: async () => {
        await adminFetch(`/api/admin/members/${encodeURIComponent(target.id)}`, {
          method: 'DELETE',
        });
        if (selectedMemberDetail?.member.id === target.id) {
          setSelectedMemberDetail(null);
        }
        showToast('success', `Pelanggan "${target.name}" berhasil dihapus.`);
        void loadMembers();
        if (overview) void loadOverview();
      },
    });
  };

  const requestDeleteHomework = (hw: AdminHomeworkSummary) => {
    setDeleteConfirm({
      title: 'Hapus Riwayat Soal PR?',
      description: 'Riwayat pembahasan dan foto soal PR ini akan dihapus permanen dari database.',
      targetLabel: `${hw.subject} — ${(hw.questionText || 'Soal foto').slice(0, 90)}`,
      confirmLabel: 'Hapus Soal PR',
      onConfirm: async () => {
        await adminFetch(`/api/admin/homework/${encodeURIComponent(hw.id)}`, {
          method: 'DELETE',
        });
        showToast('success', 'Riwayat soal PR berhasil dihapus.');
        if (selectedMemberDetail?.member.id === hw.studentId) {
          void openMemberDetail(hw.studentId);
        }
        void loadMembers();
      },
    });
  };

  const openCreateInvoiceModal = () => {
    if (members.length === 0) {
      void loadMembers('', 'ALL');
    }
    if (!settingsForm) {
      void loadSettings();
    }
    setInvoiceFormModal({ mode: 'create', invoice: null });
  };

  const handleSaveInvoice = async (payload: InvoiceFormPayload) => {
    if (!invoiceFormModal) return;
    setInvoiceFormSaving(true);
    try {
      if (invoiceFormModal.mode === 'create') {
        const res = await adminFetch<{ order: PaymentOrder; credited: boolean }>(
          '/api/admin/invoices',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        showToast(
          'success',
          res.credited
            ? `Invoice ${res.order.partnerRef} dibuat LUNAS & +${res.order.coins} Koin masuk ke pelanggan.`
            : `Invoice ${res.order.partnerRef} berhasil dibuat.`
        );
      } else if (invoiceFormModal.invoice) {
        const inv = invoiceFormModal.invoice;
        const res = await adminFetch<{ order: PaymentOrder; credited: boolean }>(
          `/api/admin/invoices/${encodeURIComponent(inv.id)}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          }
        );
        showToast(
          'success',
          res.credited
            ? `Invoice ${inv.partnerRef} diperbarui menjadi LUNAS & +${res.order.coins} Koin masuk ke pelanggan.`
            : `Invoice ${inv.partnerRef} berhasil diperbarui.`
        );
        if (selectedInvoice?.id === inv.id) {
          setSelectedInvoice({ ...inv, ...res.order });
        }
      }
      setInvoiceFormModal(null);
      void loadInvoices();
      if (overview) void loadOverview();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan invoice.');
    } finally {
      setInvoiceFormSaving(false);
    }
  };

  const requestDeleteInvoice = (inv: AdminInvoiceRecord) => {
    setDeleteConfirm({
      title: 'Hapus Data Invoice?',
      description:
        'Catatan invoice ini akan dihapus permanen dari daftar transaksi. Saldo koin pelanggan yang sudah masuk tidak berubah otomatis.',
      targetLabel: `${inv.partnerRef} · ${inv.studentName} (${formatRupiah(inv.amountIdr)})`,
      confirmLabel: 'Hapus Invoice',
      onConfirm: async () => {
        await adminFetch(`/api/admin/invoices/${encodeURIComponent(inv.id)}`, {
          method: 'DELETE',
        });
        if (selectedInvoice?.id === inv.id) {
          setSelectedInvoice(null);
        }
        showToast('success', `Invoice ${inv.partnerRef} berhasil dihapus.`);
        void loadInvoices();
        if (overview) void loadOverview();
      },
    });
  };

  const handleSaveAdminUser = async (payload: AdminUserFormPayload) => {
    if (!adminUserModal) return;
    setAdminUserSaving(true);
    try {
      if (adminUserModal.mode === 'create') {
        await adminFetch('/api/admin/admins', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('success', `Akun admin "${payload.name}" berhasil ditambahkan.`);
      } else if (adminUserModal.account) {
        const res = await adminFetch<{ admin: AdminAccountPublic }>(
          `/api/admin/admins/${encodeURIComponent(adminUserModal.account.id)}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          }
        );
        if (admin?.id === res.admin.id) {
          setAdmin(res.admin);
          setAcctName(res.admin.name);
          setAcctEmail(res.admin.email);
        }
        showToast('success', `Akun admin "${res.admin.name}" berhasil diperbarui.`);
      }
      setAdminUserModal(null);
      void loadAdminUsers();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan akun admin.');
    } finally {
      setAdminUserSaving(false);
    }
  };

  const requestDeleteAdminUser = (acct: AdminAccountPublic) => {
    setDeleteConfirm({
      title: 'Hapus Akun Admin?',
      description:
        'Akses dashboard pengelola untuk akun ini akan langsung dicabut dan semua sesinya dikeluarkan.',
      targetLabel: `${acct.name} (${acct.email})`,
      confirmLabel: 'Hapus Admin',
      onConfirm: async () => {
        await adminFetch(`/api/admin/admins/${encodeURIComponent(acct.id)}`, {
          method: 'DELETE',
        });
        showToast('success', `Akun admin "${acct.name}" berhasil dihapus.`);
        void loadAdminUsers();
      },
    });
  };

  // Settings save
  const handleSaveSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!settingsForm) return;
    setSettingsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        ...settingsForm,
        ...(binderpayPrivateKeyInput.trim() ? { binderpayPrivateKey: binderpayPrivateKeyInput.trim() } : {}),
        ...(binderpayPublicKeyInput.trim() ? { binderpayPublicKey: binderpayPublicKeyInput.trim() } : {}),
        ...(adPostbackSecretInput.trim() ? { adPostbackSecret: adPostbackSecretInput.trim() } : {}),
        ...(wautomationApiKeyInput.trim() ? { wautomationApiKey: wautomationApiKeyInput.trim() } : {}),
        ...(clearPrivateKey ? { clearBinderpayPrivateKey: true } : {}),
        ...(clearPublicKey ? { clearBinderpayPublicKey: true } : {}),
        ...(clearAdSecret ? { clearAdPostbackSecret: true } : {}),
        ...(clearWautomationKey ? { clearWautomationApiKey: true } : {}),
      };
      const res = await adminFetch<AdminSettingsResponse>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setSettingsForm(res.settings);
      setSecretStatus(res.secrets);
      setPaymentMode(res.paymentMode);
      setWautomationConfigured(Boolean(res.wautomationConfigured));
      setBinderpayPrivateKeyInput('');
      setBinderpayPublicKeyInput('');
      setAdPostbackSecretInput('');
      setWautomationApiKeyInput('');
      setClearPrivateKey(false);
      setClearPublicKey(false);
      setClearAdSecret(false);
      setClearWautomationKey(false);
      onSettingsUpdated?.(res.settings);
      showToast('success', 'Pengaturan berhasil disimpan dan langsung aktif.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleTestWautomation = async () => {
    const trimmed = testWaNumber.trim();
    if (!trimmed) {
      const msg = 'Masukkan nomor WhatsApp tujuan terlebih dahulu (contoh: 081234567890).';
      setTestWaFeedback({ kind: 'error', message: msg });
      showToast('error', msg);
      return;
    }
    setTestWaFeedback(null);
    setTestWaSending(true);
    try {
      const res = await adminFetch<{ ok: boolean; to?: string; message?: string }>(
        '/api/admin/wautomation/test',
        {
          method: 'POST',
          body: JSON.stringify({ whatsapp: trimmed }),
        }
      );
      const okMsg = res.message || `Pesan tes berhasil dikirim ke ${res.to || trimmed}.`;
      setTestWaFeedback({ kind: 'success', message: okMsg });
      showToast('success', okMsg);
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Gagal mengirim pesan tes WhatsApp.';
      setTestWaFeedback({ kind: 'error', message: errMsg });
      showToast('error', errMsg);
    } finally {
      setTestWaSending(false);
    }
  };

  // Package editing helpers
  const updatePackageField = <K extends keyof CoinPackage>(
    index: number,
    field: K,
    value: CoinPackage[K]
  ) => {
    if (!settingsForm) return;
    const next = settingsForm.packages.map((p, idx) =>
      idx === index ? { ...p, [field]: value } : p
    );
    setSettingsForm({ ...settingsForm, packages: next });
  };

  const addPackageRow = () => {
    if (!settingsForm || settingsForm.packages.length >= 8) return;
    const nextNum = settingsForm.packages.length + 1;
    setSettingsForm({
      ...settingsForm,
      packages: [
        ...settingsForm.packages,
        {
          id: `paket_${nextNum}`,
          name: `Paket ${nextNum}`,
          tagline: 'Cocok untuk persiapan ulangan harian',
          coins: 50,
          priceIdr: 15000,
        },
      ],
    });
  };

  const removePackageRow = (index: number) => {
    if (!settingsForm || settingsForm.packages.length <= 1) return;
    setSettingsForm({
      ...settingsForm,
      packages: settingsForm.packages.filter((_, idx) => idx !== index),
    });
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acctCurrentPassword) {
      showToast('error', 'Masukkan kata sandi saat ini untuk konfirmasi perubahan.');
      return;
    }
    setAcctSaving(true);
    try {
      const res = await adminFetch<{ admin: AdminAccountPublic }>('/api/admin/auth/password', {
        method: 'POST',
        body: JSON.stringify({
          name: acctName.trim(),
          email: acctEmail.trim(),
          currentPassword: acctCurrentPassword,
          newPassword: acctNewPassword || undefined,
        }),
      });
      setAdmin(res.admin);
      setAcctCurrentPassword('');
      setAcctNewPassword('');
      showToast('success', 'Profil & kata sandi admin berhasil diperbarui.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Gagal memperbarui akun admin.');
    } finally {
      setAcctSaving(false);
    }
  };

  const copyToClipboard = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('error', 'Gagal menyalin ke clipboard.');
    }
  };

  const effectiveCallbackUrl = useMemo(() => {
    if (settingsForm?.binderpayCallbackUrl) return settingsForm.binderpayCallbackUrl;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}${defaultCallbackPath}`;
  }, [settingsForm?.binderpayCallbackUrl, defaultCallbackPath]);

  const navItems: {
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'members', label: 'Daftar Pelanggan', icon: Users },
    { id: 'invoices', label: 'Invoice & Pembayaran', icon: Receipt },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
    { id: 'account', label: 'Akun Admin', icon: UserCog },
  ];

  const activeTabLabel = navItems.find((n) => n.id === activeTab)?.label || 'Ringkasan';
  const adminInitials = (admin?.name || 'AD')
    .split(' ')
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  // Loading state
  if (authLoading) {
    return (
      <div className="admin-shell h-[100dvh] w-full overflow-y-auto bg-[#F6F8FB] flex items-center justify-center p-6 text-slate-900">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
          <span>Memeriksa sesi panel admin...</span>
        </div>
      </div>
    );
  }

  // Auth Gate (Scrollable h-[100dvh] container)
  if (!admin) {
    return (
      <div className="admin-shell h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[#F6F8FB] text-slate-900">
        <div className="min-h-full flex flex-col items-center justify-center p-5 sm:p-8">
          <div className="w-full max-w-[440px] bg-white border border-slate-200 rounded-2xl p-7 sm:p-8">
            <div className="flex items-center justify-between gap-3 mb-7">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Guru Les"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 ring-1 ring-orange-200"
                />
                <div>
                  <h1 className="text-lg font-bold text-slate-900 leading-tight">
                    Guru Les
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {needsSetup ? 'Inisialisasi Akun Super Admin' : 'Admin Console'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onBackToApp}
                className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                App Siswa
              </button>
            </div>

            {needsSetup ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600 leading-relaxed">
                  Belum ada akun admin terdaftar. Buat akun Super Admin pertama untuk mengelola
                  member, transaksi BinderPay, paket koin, dan aturan aplikasi. Formulir ini
                  otomatis terkunci setelah akun pertama aktif.
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Lengkap Admin
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Contoh: Admin Utama"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Admin
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="admin@gurules.web.id"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kata Sandi (minimal 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Konfirmasi Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang kata sandi"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Secret Setup Admin (wajib di produksi Cloudflare)
                  </label>
                  <input
                    type="password"
                    value={authSetupSecret}
                    onChange={(e) => setAuthSetupSecret(e.target.value)}
                    placeholder="Nilai secret ADMIN_SETUP_SECRET dari server"
                    className={INPUT_CLASS}
                  />
                </div>

                {authError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full h-11 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Buat Akun Admin & Masuk
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {envOverrideActive && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
                    Kredensial admin server aktif. Masuk menggunakan email dan kata sandi admin.
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Email Admin
                  </label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="admin@gurules.web.id"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className={INPUT_CLASS}
                  />
                </div>

                {authError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full h-11 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  Masuk ke Dashboard
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Authenticated Modern Admin Shell — h-[100dvh] flex with dedicated scrollable main pane
  return (
    <div className="admin-shell h-[100dvh] w-full overflow-hidden bg-[#F6F8FB] text-slate-900 flex">
      {/* Desktop Sleek Dark-Slate Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 h-full bg-[#0B1120] text-slate-200 border-r border-slate-800/80">
        {/* Brand Header */}
        <div className="h-16 px-5 border-b border-slate-800/80 flex items-center gap-3 shrink-0">
          <img
            src="/pwa-192x192.png"
            alt="Guru Les"
            className="w-9 h-9 rounded-xl object-cover shrink-0 ring-1 ring-white/15"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold text-white tracking-tight truncate">
              Guru Les
            </div>
            <div className="text-xs text-slate-400 truncate">Admin Console</div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full h-10 flex items-center gap-3 px-3 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-orange-500 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Admin Profile & Footer Actions */}
        <div className="p-3 border-t border-slate-800/80 space-y-2 shrink-0">
          <div className="px-3 py-2 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center shrink-0">
              {adminInitials || 'AD'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{admin.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{admin.email}</div>
            </div>
          </div>

          <div className="pt-1 border-t border-slate-800/80 space-y-0.5">
            <button
              type="button"
              onClick={onBackToApp}
              className="w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Kembali ke App Siswa</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-9 flex items-center gap-2.5 px-3 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Keluar Admin</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-[#0B1120] text-slate-200 h-full flex flex-col z-10 border-r border-slate-800">
            <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="Guru Les"
                  className="w-8 h-8 rounded-lg object-cover ring-1 ring-white/15"
                />
                <span className="text-sm font-bold text-white">Guru Les</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full h-11 flex items-center gap-3 px-3 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-orange-500 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800 space-y-1">
              <button
                type="button"
                onClick={onBackToApp}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>App Siswa</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full h-10 flex items-center gap-2.5 px-3 rounded-lg text-sm font-medium text-rose-400 hover:bg-rose-950/50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar Admin</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Right Workspace Column — fixed height with independently scrollable <main> */}
      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Top Bar (1-row, clean breadcrumb + 1-2 single-line actions) */}
        <header className="h-16 shrink-0 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-9 w-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Buka navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 font-medium hidden sm:inline">Console</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="text-base font-bold text-slate-900 truncate">{activeTabLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab === 'settings' && settingsForm ? (
              <button
                type="button"
                disabled={settingsSaving}
                onClick={() => void handleSaveSettings()}
                className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {settingsSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Simpan Pengaturan</span>
              </button>
            ) : activeTab !== 'account' ? (
              <button
                type="button"
                onClick={handleRefreshCurrent}
                className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Ulang</span>
              </button>
            ) : null}
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
            {/* Inline Toast Notification */}
            {toast && (
              <div
                className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${
                  toast.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
                role="status"
              >
                <span>{toast.message}</span>
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  className="p-1 hover:opacity-70 cursor-pointer"
                  aria-label="Tutup notifikasi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* ===================== TAB 1: OVERVIEW ===================== */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Executive Heading */}
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900">
                      Ringkasan Operasional
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">
                      {formatTodayIndo()} · Gateway{' '}
                      <span className="font-semibold text-slate-700">
                        {overview?.paymentMode === 'binderpay'
                          ? 'BinderPay Aktif'
                          : 'Simulasi Sandbox'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Atur BinderPay & Koin
                  </button>
                </div>

                {overviewLoading && !overview ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="space-y-2.5">
                        <div className="h-3 w-24 rounded bg-slate-100" />
                        <div className="h-8 w-32 rounded bg-slate-200" />
                        <div className="h-3 w-36 rounded bg-slate-100" />
                      </div>
                    ))}
                  </div>
                ) : overview ? (
                  <>
                    {/* Single-Elevation Unified 4-Column Metric Strip */}
                    <section className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                      <div className="p-5 sm:p-6">
                        <div className="text-xs font-medium text-slate-500">Total Member</div>
                        <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                          {formatNumber(overview.stats.totalMembers)}
                        </div>
                        <div className="mt-2 text-xs text-slate-500 tabular-nums">
                          +{formatNumber(overview.stats.newMembersToday)} pendaftaran hari ini
                        </div>
                      </div>

                      <div className="p-5 sm:p-6">
                        <div className="text-xs font-medium text-slate-500">Omset Lunas</div>
                        <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                          {formatRupiah(overview.stats.totalRevenueIdr)}
                        </div>
                        <div className="mt-2 text-xs font-medium text-emerald-700 tabular-nums">
                          Hari ini {formatRupiah(overview.stats.revenueTodayIdr)}
                        </div>
                      </div>

                      <div className="p-5 sm:p-6">
                        <div className="text-xs font-medium text-slate-500">Invoice Lunas</div>
                        <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                          {formatNumber(overview.stats.paidInvoices)}
                          <span className="text-base font-medium text-slate-400">
                            {' '}
                            / {formatNumber(overview.stats.totalInvoices)}
                          </span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 tabular-nums">
                          {formatNumber(overview.stats.pendingInvoices)} menunggu ·{' '}
                          {formatNumber(overview.stats.expiredOrFailedInvoices)} kedaluwarsa/gagal
                        </div>
                      </div>

                      <div className="p-5 sm:p-6">
                        <div className="text-xs font-medium text-slate-500">Soal & Koin Beredar</div>
                        <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums tracking-tight">
                          {formatNumber(overview.stats.totalHomeworkSolved)}
                          <span className="text-sm font-medium text-slate-400"> soal</span>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 tabular-nums">
                          {formatNumber(overview.stats.totalCoinsInCirculation)} koin ·{' '}
                          {formatNumber(overview.stats.adClaimsToday)} klaim iklan hari ini
                        </div>
                      </div>
                    </section>

                    {/* Coin Split Summary Line */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                        <span>
                          Koin Beli beredar:{' '}
                          <strong className="font-semibold text-slate-800">
                            {formatNumber(overview.stats.totalPaidCoins)}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Koin Gratis beredar:{' '}
                          <strong className="font-semibold text-slate-800">
                            {formatNumber(overview.stats.totalFreeCoins)}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('invoices')}
                        className="font-semibold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        Buka semua transaksi
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Recent Invoices & Members */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                          <h3 className="text-sm font-bold text-slate-900">Invoice Terbaru</h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab('invoices')}
                            className="text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                          >
                            Lihat semua
                          </button>
                        </div>
                        {overview.recentInvoices.length === 0 ? (
                          <div className="p-8 text-center text-sm text-slate-500">
                            Belum ada transaksi invoice. Invoice akan muncul di sini saat siswa
                            membeli paket koin.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {overview.recentInvoices.map((inv) => {
                              const st = paymentStatusMeta(inv.status);
                              return (
                                <button
                                  key={inv.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedInvoice(inv);
                                    setActiveTab('invoices');
                                  }}
                                  className="w-full text-left px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="text-sm font-semibold text-slate-900 truncate">
                                      {inv.studentName}
                                    </div>
                                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                                      {inv.packageName} ·{' '}
                                      <span className="font-mono text-[11px]">{inv.partnerRef}</span>
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="text-sm font-bold text-slate-900 tabular-nums">
                                      {formatRupiah(inv.amountIdr)}
                                    </div>
                                    <div className={`text-xs font-semibold mt-0.5 ${st.textTone}`}>
                                      {st.label}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                          <h3 className="text-sm font-bold text-slate-900">Member Terbaru</h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab('members')}
                            className="text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer"
                          >
                            Lihat semua
                          </button>
                        </div>
                        {overview.recentMembers.length === 0 ? (
                          <div className="p-8 text-center text-sm text-slate-500">
                            Belum ada member terdaftar. Akun siswa baru akan tampil otomatis di
                            sini.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {overview.recentMembers.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setActiveTab('members');
                                  void openMemberDetail(m.id);
                                }}
                                className="w-full text-left px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-slate-900 truncate">
                                    {m.name}
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5 truncate">
                                    {m.gradeLabel} · {m.whatsapp || 'Tanpa WA'}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="text-sm font-bold text-slate-900 tabular-nums">
                                    {formatNumber(m.coins)} Koin
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                    {formatNumber(m.homeworkCount)} soal selesai
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </section>
                    </div>
                  </>
                ) : null}
              </div>
            )}

            {/* ===================== TAB 2: MEMBERS ===================== */}
            {activeTab === 'members' && (
              <div className="space-y-5">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900">Daftar Pelanggan</h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Tambah, ubah, atau hapus akun siswa, kelola saldo koin beli & gratis, riwayat
                      PR, dan reset sandi.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 self-start md:self-auto">
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      Menampilkan <strong className="text-slate-900">{members.length}</strong>{' '}
                      pelanggan
                    </span>
                    <button
                      type="button"
                      onClick={() => setMemberFormModal({ mode: 'create', member: null })}
                      className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Pelanggan
                    </button>
                  </div>
                </div>

                {/* Search + Segmented Stage Filter */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadMembers(memberSearch, memberStage);
                    }}
                    className="flex items-center gap-2 flex-1 max-w-md"
                  >
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Cari nama, nomor WhatsApp, atau kelas..."
                        className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Cari
                    </button>
                  </form>

                  <div className="inline-flex rounded-lg bg-slate-100 p-1 self-start md:self-auto">
                    {(['ALL', 'SD', 'SMP', 'SMA', 'SMK'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setMemberStage(st);
                          void loadMembers(memberSearch, st);
                        }}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          memberStage === st
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {st === 'ALL' ? 'Semua' : st}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Members Table */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  {membersLoading ? (
                    <div className="p-6 space-y-3">
                      {[1, 2, 3, 4].map((r) => (
                        <div key={r} className="h-11 rounded-lg bg-slate-100" />
                      ))}
                    </div>
                  ) : members.length === 0 ? (
                    <div className="p-12 text-center space-y-3">
                      <p className="text-sm font-semibold text-slate-900">
                        Belum ada pelanggan yang cocok
                      </p>
                      <p className="text-xs text-slate-500">
                        Coba ubah kata kunci pencarian atau tambahkan pelanggan baru secara manual.
                      </p>
                      <button
                        type="button"
                        onClick={() => setMemberFormModal({ mode: 'create', member: null })}
                        className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Pelanggan
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                            <th className="py-3 px-4">Pelanggan</th>
                            <th className="py-3 px-4">Jenjang & Kelas</th>
                            <th className="py-3 px-4 text-right">Saldo Koin</th>
                            <th className="py-3 px-4 text-right">Soal</th>
                            <th className="py-3 px-4 text-right">Total Belanja</th>
                            <th className="py-3 px-4">Terdaftar</th>
                            <th className="py-3 px-4 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {members.map((m) => (
                            <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-slate-900">{m.name}</div>
                                <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                                  {m.whatsapp || '—'}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-medium text-slate-800">{m.gradeLabel}</div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {m.stage} · {m.fase}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                <div className="font-bold text-slate-900">
                                  {formatNumber(m.coins)}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {formatNumber(m.paidCoins)} beli · {formatNumber(m.freeCoins)}{' '}
                                  gratis
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums font-medium text-slate-700">
                                {formatNumber(m.homeworkCount)}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums">
                                <div className="font-semibold text-slate-900">
                                  {formatRupiah(m.totalSpentIdr)}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {formatNumber(m.paidOrderCount)} lunas
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                                {formatDateTime(m.createdAt)}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void openMemberDetail(m.id)}
                                    className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Detail
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCoinModalMember(m);
                                      setCoinDelta('10');
                                      setCoinBucket('paid');
                                      setCoinNote('Bonus / penyesuaian manual Admin');
                                    }}
                                    className="h-8 px-2.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-xs font-semibold text-orange-700 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Coins className="w-3.5 h-3.5" />
                                    Koin
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setMemberFormModal({ mode: 'edit', member: m })}
                                    className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                                    title="Edit data pelanggan"
                                    aria-label={`Edit ${m.name}`}
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPwModalMember(m);
                                      setResetPasswordValue('');
                                    }}
                                    className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                                    title="Reset kata sandi pelanggan"
                                    aria-label={`Reset sandi ${m.name}`}
                                  >
                                    <KeyRound className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteMember(m)}
                                    className="h-8 w-8 rounded-lg border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                    title="Hapus pelanggan"
                                    aria-label={`Hapus ${m.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ===================== TAB 3: INVOICES ===================== */}
            {activeTab === 'invoices' && (
              <div className="space-y-5">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900">Invoice & Pembayaran</h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Buat, ubah, hapus, pantau transaksi QRIS & Virtual Account, sinkronkan status
                      BinderPay, atau konfirmasi manual.
                    </p>
                  </div>
                  <div className="flex items-center gap-3 self-start md:self-auto">
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      Total ditampilkan:{' '}
                      <strong className="text-slate-900">{invoices.length}</strong> invoice
                    </span>
                    <button
                      type="button"
                      onClick={openCreateInvoiceModal}
                      className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Buat Invoice
                    </button>
                  </div>
                </div>

                {/* Search + Status Filter */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadInvoices(invoiceSearch, invoiceStatusFilter);
                    }}
                    className="flex items-center gap-2 flex-1 max-w-md"
                  >
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={invoiceSearch}
                        onChange={(e) => setInvoiceSearch(e.target.value)}
                        placeholder="Cari referensi, nama member, WA, atau paket..."
                        className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15"
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Cari
                    </button>
                  </form>

                  <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 self-start lg:self-auto">
                    {(
                      [
                        ['all', 'Semua'],
                        ['paid', 'Lunas'],
                        ['pending', 'Menunggu'],
                        ['expired', 'Kedaluwarsa'],
                        ['failed', 'Gagal'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setInvoiceStatusFilter(val);
                          void loadInvoices(invoiceSearch, val);
                        }}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          invoiceStatusFilter === val
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Invoices Table */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  {invoicesLoading ? (
                    <div className="p-6 space-y-3">
                      {[1, 2, 3, 4].map((r) => (
                        <div key={r} className="h-11 rounded-lg bg-slate-100" />
                      ))}
                    </div>
                  ) : invoices.length === 0 ? (
                    <div className="p-12 text-center space-y-3">
                      <p className="text-sm font-semibold text-slate-900">
                        Belum ada invoice ditemukan
                      </p>
                      <p className="text-xs text-slate-500">
                        Transaksi top-up koin dari siswa akan tercatat otomatis, atau kamu bisa buat
                        invoice manual.
                      </p>
                      <button
                        type="button"
                        onClick={openCreateInvoiceModal}
                        className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Buat Invoice Manual
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                            <th className="py-3 px-4">Referensi</th>
                            <th className="py-3 px-4">Pelanggan</th>
                            <th className="py-3 px-4">Paket</th>
                            <th className="py-3 px-4 text-right">Nominal</th>
                            <th className="py-3 px-4">Metode</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4">Waktu</th>
                            <th className="py-3 px-4 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {invoices.map((inv) => {
                            const st = paymentStatusMeta(inv.status);
                            const busy = invoiceActionBusyId === inv.id;
                            return (
                              <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-3.5 px-4">
                                  <div className="font-mono text-xs font-semibold text-slate-900">
                                    {inv.partnerRef}
                                  </div>
                                  {inv.externalRef && inv.externalRef !== inv.partnerRef && (
                                    <div className="font-mono text-[11px] text-slate-400 truncate max-w-[170px] mt-0.5">
                                      {inv.externalRef}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="font-semibold text-slate-900">
                                    {inv.studentName}
                                  </div>
                                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                                    {inv.studentWhatsApp || inv.studentGradeLabel}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="font-medium text-slate-800">
                                    {inv.packageName}
                                  </div>
                                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                                    +{formatNumber(inv.coins)} Koin
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                  {formatRupiah(inv.amountIdr)}
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="text-xs font-semibold text-slate-800">
                                    {paymentMethodLabel(inv.paymentMethod)}
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5">
                                    {inv.provider === 'binderpay'
                                      ? inv.isSandbox
                                        ? 'BinderPay Sandbox'
                                        : 'BinderPay Live'
                                      : 'Simulasi'}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <span className={`text-xs font-bold ${st.textTone}`}>
                                    {st.label}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                                  <div>{formatDateTime(inv.createdAt)}</div>
                                  {inv.paidAt && (
                                    <div className="text-[11px] text-emerald-700 mt-0.5">
                                      Lunas {formatDateTime(inv.paidAt)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedInvoice(inv)}
                                      className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                                    >
                                      Detail
                                    </button>
                                    {inv.status === 'pending' && inv.provider === 'binderpay' && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleSyncInvoice(inv)}
                                        className="h-8 px-2.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-xs font-semibold text-orange-700 inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                      >
                                        <RefreshCw
                                          className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`}
                                        />
                                        Cek
                                      </button>
                                    )}
                                    {inv.status !== 'paid' && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleUpdateInvoiceStatus(inv, 'paid')}
                                        className="h-8 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 disabled:opacity-50 cursor-pointer"
                                      >
                                        Lunas
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!settingsForm) void loadSettings();
                                        setInvoiceFormModal({ mode: 'edit', invoice: inv });
                                      }}
                                      className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                                      title="Edit invoice"
                                      aria-label={`Edit invoice ${inv.partnerRef}`}
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => requestDeleteInvoice(inv)}
                                      className="h-8 w-8 rounded-lg border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                      title="Hapus invoice"
                                      aria-label={`Hapus invoice ${inv.partnerRef}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ===================== TAB 4: SETTINGS ===================== */}
            {activeTab === 'settings' && (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900">Pengaturan Sistem</h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Semua perubahan disimpan langsung ke database dan langsung berlaku untuk
                      siswa.
                    </p>
                  </div>

                  {/* Interactive Section Tabs */}
                  <div className="inline-flex flex-wrap rounded-lg bg-slate-200/70 p-1 self-start sm:self-auto">
                    {(
                      [
                        ['binderpay', 'BinderPay'],
                        ['whatsapp', 'WhatsApp (Wautomation)'],
                        ['economy', 'Koin & Iklan'],
                        ['packages', 'Paket Koin'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSettingsSection(id)}
                        className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          settingsSection === id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {settingsLoading || !settingsForm ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4">
                    <div className="h-5 w-48 rounded bg-slate-200" />
                    <div className="h-10 w-full rounded bg-slate-100" />
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="h-10 rounded bg-slate-100" />
                      <div className="h-10 rounded bg-slate-100" />
                      <div className="h-10 rounded bg-slate-100" />
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSaveSettings} className="space-y-6">
                    {/* SUB-SECTION 1: BINDERPAY */}
                    {settingsSection === 'binderpay' && (
                      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <CreditCard className="w-4 h-4 text-orange-600" />
                            <div>
                              <h3 className="text-base font-bold text-slate-900">
                                Pembayaran BinderPay (QRIS & Virtual Account)
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Mode saat ini:{' '}
                                <span
                                  className={`font-semibold ${
                                    paymentMode === 'binderpay'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {paymentMode === 'binderpay'
                                    ? 'BinderPay Aktif'
                                    : 'Simulasi Sandbox (lengkapi Partner ID & Private Key)'}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="p-6 space-y-6">
                          {/* Callback URL */}
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                              URL Callback / Webhook (Tempel di Dashboard BinderPay → Pengaturan
                              Proyek)
                            </label>
                            <div className="flex items-center gap-2">
                              <code className="flex-1 h-10 flex items-center text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg px-3.5 text-slate-800 overflow-x-auto">
                                {effectiveCallbackUrl}
                              </code>
                              <button
                                type="button"
                                onClick={() => void copyToClipboard('cb', effectiveCallbackUrl)}
                                className="h-10 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                              >
                                {copiedKey === 'cb' ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    Disalin
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    Salin URL
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-5 border-t border-slate-100">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Mode Environment
                              </label>
                              <select
                                value={settingsForm.binderpayEnv}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    binderpayEnv:
                                      e.target.value === 'production' ? 'production' : 'sandbox',
                                  })
                                }
                                className={INPUT_CLASS}
                              >
                                <option value="sandbox">Sandbox (Uji Coba)</option>
                                <option value="production">Production (Live)</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Partner ID (X-PARTNER-ID)
                              </label>
                              <input
                                type="text"
                                value={settingsForm.binderpayPartnerId}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    binderpayPartnerId: e.target.value,
                                  })
                                }
                                placeholder="Contoh: partner_xxxxx"
                                className={`${INPUT_CLASS} font-mono`}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Default Channel Virtual Account
                              </label>
                              <select
                                value={settingsForm.binderpayVaChannel}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    binderpayVaChannel: e.target.value,
                                  })
                                }
                                className={INPUT_CLASS}
                              >
                                {VA_CHANNEL_OPTIONS.map((ch) => (
                                  <option key={ch} value={ch}>
                                    {ch}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Custom Callback URL (Opsional, HTTPS)
                              </label>
                              <input
                                type="url"
                                value={settingsForm.binderpayCallbackUrl}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    binderpayCallbackUrl: e.target.value,
                                  })
                                }
                                placeholder="Kosongkan untuk pakai domain otomatis"
                                className={INPUT_CLASS}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Custom Base URL API (Opsional, HTTPS)
                              </label>
                              <input
                                type="url"
                                value={settingsForm.binderpayBaseUrl}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    binderpayBaseUrl: e.target.value,
                                  })
                                }
                                placeholder="Default: api.binderpay.id / api-sandbox.binderpay.id"
                                className={INPUT_CLASS}
                              />
                            </div>
                          </div>

                          {/* Write-only RSA Keys */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-5 border-t border-slate-100">
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label className="text-xs font-semibold text-slate-700">
                                  Merchant RSA Private Key (PEM)
                                </label>
                                {secretStatus && (
                                  <span
                                    className={`text-xs font-semibold ${
                                      secretSourceMeta(secretStatus.binderpayPrivateKeySource).tone
                                    }`}
                                  >
                                    {secretSourceMeta(secretStatus.binderpayPrivateKeySource).label}
                                  </span>
                                )}
                              </div>
                              <textarea
                                rows={5}
                                value={binderpayPrivateKeyInput}
                                onChange={(e) => {
                                  setBinderpayPrivateKeyInput(e.target.value);
                                  setClearPrivateKey(false);
                                }}
                                placeholder={
                                  secretStatus?.hasBinderpayPrivateKey
                                    ? 'Private key sudah tersimpan aman. Tempel key baru jika ingin mengganti.'
                                    : '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----'
                                }
                                className={TEXTAREA_CLASS}
                              />
                              {secretStatus?.binderpayPrivateKeySource === 'db' && (
                                <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-rose-600 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={clearPrivateKey}
                                    onChange={(e) => setClearPrivateKey(e.target.checked)}
                                  />
                                  Hapus Private Key di database saat simpan
                                </label>
                              )}
                            </div>

                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label className="text-xs font-semibold text-slate-700">
                                  BinderPay Public Key Webhook (PEM)
                                </label>
                                {secretStatus && (
                                  <span
                                    className={`text-xs font-semibold ${
                                      secretSourceMeta(secretStatus.binderpayPublicKeySource).tone
                                    }`}
                                  >
                                    {secretSourceMeta(secretStatus.binderpayPublicKeySource).label}
                                  </span>
                                )}
                              </div>
                              <textarea
                                rows={5}
                                value={binderpayPublicKeyInput}
                                onChange={(e) => {
                                  setBinderpayPublicKeyInput(e.target.value);
                                  setClearPublicKey(false);
                                }}
                                placeholder={
                                  secretStatus?.hasBinderpayPublicKey
                                    ? 'Public key webhook sudah tersimpan aman. Tempel key baru jika ingin mengganti.'
                                    : '-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----'
                                }
                                className={TEXTAREA_CLASS}
                              />
                              {secretStatus?.binderpayPublicKeySource === 'db' && (
                                <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-rose-600 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={clearPublicKey}
                                    onChange={(e) => setClearPublicKey(e.target.checked)}
                                  />
                                  Hapus Public Key di database saat simpan
                                </label>
                              )}
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                    {/* SUB-SECTION 1B: WHATSAPP WAUTOMATION */}
                    {settingsSection === 'whatsapp' && (
                      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <MessageCircle className="w-4 h-4 text-orange-600" />
                            <div>
                              <h3 className="text-base font-bold text-slate-900">
                                Integrasi WhatsApp Wautomation (Reset Kata Sandi OTP)
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                Status saat ini:{' '}
                                <span
                                  className={`font-semibold ${
                                    wautomationConfigured ? 'text-emerald-700' : 'text-amber-700'
                                  }`}
                                >
                                  {wautomationConfigured
                                    ? 'Wautomation Aktif — Siswa dapat reset kata sandi via WA'
                                    : 'Belum Aktif — Masukkan API Key Wautomation terlebih dahulu'}
                                </span>
                              </p>
                            </div>
                          </div>
                          <a
                            href="https://wautomation.ai.studio/docs"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Dokumentasi Wautomation
                          </a>
                        </div>

                        <div className="p-6 space-y-6">
                          <div className="rounded-xl bg-orange-50/70 border border-orange-200/80 px-4 py-3 text-xs text-orange-950 leading-relaxed">
                            Kode OTP 6 digit dikirim otomatis dari server ke WhatsApp siswa melalui
                            endpoint <code className="font-mono font-semibold">POST /api/v1/messages/send</code>{' '}
                            saat siswa memilih <strong>Lupa kata sandi</strong> di halaman login.
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Base URL API Wautomation (HTTPS)
                              </label>
                              <input
                                type="url"
                                value={settingsForm.wautomationBaseUrl}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    wautomationBaseUrl: e.target.value,
                                  })
                                }
                                placeholder="https://wautomation.ai.studio"
                                className={INPUT_CLASS}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Instance ID (Opsional)
                              </label>
                              <input
                                type="text"
                                value={settingsForm.wautomationInstanceId}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    wautomationInstanceId: e.target.value,
                                  })
                                }
                                placeholder="Kosongkan untuk pakai instance default akun"
                                className={`${INPUT_CLASS} font-mono`}
                              />
                            </div>
                          </div>

                          <div className="pt-5 border-t border-slate-100">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <label className="text-xs font-semibold text-slate-700">
                                API Key Wautomation (Bearer Token)
                              </label>
                              {secretStatus && (
                                <span
                                  className={`text-xs font-semibold ${
                                    secretSourceMeta(secretStatus.wautomationApiKeySource).tone
                                  }`}
                                >
                                  {secretSourceMeta(secretStatus.wautomationApiKeySource).label}
                                </span>
                              )}
                            </div>
                            <input
                              type="password"
                              value={wautomationApiKeyInput}
                              onChange={(e) => {
                                setWautomationApiKeyInput(e.target.value);
                                setClearWautomationKey(false);
                              }}
                              placeholder={
                                secretStatus?.hasWautomationApiKey
                                  ? 'API Key tersimpan aman di server. Isi token baru jika ingin mengganti.'
                                  : 'wauto_live_...'
                              }
                              className={`${INPUT_CLASS} font-mono`}
                            />
                            {secretStatus?.wautomationApiKeySource === 'db' && (
                              <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-rose-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={clearWautomationKey}
                                  onChange={(e) => setClearWautomationKey(e.target.checked)}
                                />
                                Hapus API Key Wautomation dari database saat simpan
                              </label>
                            )}
                          </div>

                          {/* Inline test send */}
                          <div className="pt-5 border-t border-slate-100">
                            <h4 className="text-xs font-bold text-slate-800 mb-1">
                              Uji Coba Pengiriman WhatsApp
                            </h4>
                            <p className="text-xs text-slate-500 mb-3">
                              Simpan pengaturan terlebih dahulu jika kamu baru mengisi API Key, lalu
                              kirim pesan tes ke nomor WhatsApp kamu.
                            </p>
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 max-w-lg">
                              <input
                                type="tel"
                                value={testWaNumber}
                                onChange={(e) => setTestWaNumber(e.target.value)}
                                placeholder="Contoh: 081234567890"
                                className={`${INPUT_CLASS} flex-1 font-mono`}
                              />
                              <button
                                type="button"
                                disabled={testWaSending || !wautomationConfigured}
                                onClick={() => void handleTestWautomation()}
                                className="h-10 px-4 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 disabled:opacity-50 text-xs font-semibold text-orange-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {testWaSending ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" />
                                )}
                                {testWaSending ? 'Mengirim...' : 'Kirim Pesan Tes'}
                              </button>
                            </div>
                            {testWaFeedback && (
                              <div
                                className={`mt-3 max-w-lg rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                                  testWaFeedback.kind === 'success'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-rose-50 border-rose-200 text-rose-700'
                                }`}
                                role="status"
                              >
                                {testWaFeedback.message}
                              </div>
                            )}
                          </div>
                        </div>
                      </section>
                    )}

                    {/* SUB-SECTION 2: COIN ECONOMY & REWARDED ADS */}
                    {settingsSection === 'economy' && (
                      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-6 py-5 border-b border-slate-200 flex items-center gap-2.5">
                          <Coins className="w-4 h-4 text-orange-600" />
                          <div>
                            <h3 className="text-base font-bold text-slate-900">
                              Aturan Aplikasi, Koin & Koin Gratis (Iklan)
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Atur identitas aplikasi, biaya per soal, bonus daftar, dan batas
                              harian koin gratis dari iklan.
                            </p>
                          </div>
                        </div>

                        <div className="p-6 space-y-6">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Nama Aplikasi
                              </label>
                              <input
                                type="text"
                                maxLength={40}
                                value={settingsForm.appName}
                                onChange={(e) =>
                                  setSettingsForm({ ...settingsForm, appName: e.target.value })
                                }
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Bonus Daftar Baru (Koin)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={1000}
                                value={settingsForm.welcomeBonusCoins}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    welcomeBonusCoins: Number(e.target.value) || 0,
                                  })
                                }
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Biaya 1 Soal PR (Koin)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                value={settingsForm.solveCostCoins}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    solveCostCoins: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-5 border-t border-slate-100">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Reward per Iklan (Koin)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={settingsForm.adRewardCoins}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    adRewardCoins: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Batas Koin Gratis / Hari
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={settingsForm.adRewardDailyCap}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    adRewardDailyCap: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Cooldown Antar Iklan (detik)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={3600}
                                value={settingsForm.adRewardCooldownSeconds}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    adRewardCooldownSeconds: Math.max(
                                      0,
                                      Number(e.target.value) || 0
                                    ),
                                  })
                                }
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Durasi Tonton (detik)
                              </label>
                              <input
                                type="number"
                                min={5}
                                max={120}
                                value={settingsForm.adRewardWatchSeconds}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    adRewardWatchSeconds: Math.max(
                                      5,
                                      Number(e.target.value) || 5
                                    ),
                                  })
                                }
                                className={`${INPUT_CLASS} tabular-nums`}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5 border-t border-slate-100">
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                Direct Link Jaringan Iklan (HTTPS)
                              </label>
                              <input
                                type="url"
                                value={settingsForm.adRewardDirectLink}
                                onChange={(e) =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    adRewardDirectLink: e.target.value,
                                  })
                                }
                                placeholder="https://... (kosongkan untuk mode simulasi iklan)"
                                className={INPUT_CLASS}
                              />
                            </div>

                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label className="text-xs font-semibold text-slate-700">
                                  Ad Postback Secret (Opsional S2S)
                                </label>
                                {secretStatus && (
                                  <span
                                    className={`text-xs font-semibold ${
                                      secretSourceMeta(secretStatus.adPostbackSecretSource).tone
                                    }`}
                                  >
                                    {secretSourceMeta(secretStatus.adPostbackSecretSource).label}
                                  </span>
                                )}
                              </div>
                              <input
                                type="password"
                                value={adPostbackSecretInput}
                                onChange={(e) => {
                                  setAdPostbackSecretInput(e.target.value);
                                  setClearAdSecret(false);
                                }}
                                placeholder={
                                  secretStatus?.hasAdPostbackSecret
                                    ? 'Secret tersimpan (isi untuk mengganti)'
                                    : 'Masukkan secret postback S2S'
                                }
                                className={INPUT_CLASS}
                              />
                              {secretStatus?.adPostbackSecretSource === 'db' && (
                                <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-rose-600 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={clearAdSecret}
                                    onChange={(e) => setClearAdSecret(e.target.checked)}
                                  />
                                  Hapus Postback Secret dari database saat simpan
                                </label>
                              )}
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                    {/* SUB-SECTION 3: EDITABLE COIN PACKAGES */}
                    {settingsSection === 'packages' && (
                      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="text-base font-bold text-slate-900">
                              Paket Koin (Toko Koin Siswa)
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Kelola harga, jumlah koin, dan paket favorit yang ditampilkan saat
                              siswa top-up.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={addPackageRow}
                            disabled={settingsForm.packages.length >= 8}
                            className="h-9 px-3.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Tambah Paket
                          </button>
                        </div>

                        <div className="divide-y divide-slate-200">
                          {settingsForm.packages.map((pkg, idx) => (
                            <div
                              key={`${pkg.id}-${idx}`}
                              className="p-5 sm:px-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
                            >
                              <div className="md:col-span-3">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                  Nama Paket
                                </label>
                                <input
                                  type="text"
                                  value={pkg.name}
                                  onChange={(e) => updatePackageField(idx, 'name', e.target.value)}
                                  className={INPUT_CLASS}
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                  Jumlah Koin
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  value={pkg.coins}
                                  onChange={(e) =>
                                    updatePackageField(
                                      idx,
                                      'coins',
                                      Math.max(1, Number(e.target.value) || 1)
                                    )
                                  }
                                  className={`${INPUT_CLASS} tabular-nums`}
                                />
                              </div>
                              <div className="md:col-span-2">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                  Harga (Rp)
                                </label>
                                <input
                                  type="number"
                                  min={1000}
                                  step={500}
                                  value={pkg.priceIdr}
                                  onChange={(e) =>
                                    updatePackageField(
                                      idx,
                                      'priceIdr',
                                      Math.max(1000, Number(e.target.value) || 1000)
                                    )
                                  }
                                  className={`${INPUT_CLASS} tabular-nums`}
                                />
                              </div>
                              <div className="md:col-span-3">
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                  Keterangan / Tagline
                                </label>
                                <input
                                  type="text"
                                  value={pkg.tagline}
                                  onChange={(e) =>
                                    updatePackageField(idx, 'tagline', e.target.value)
                                  }
                                  className={INPUT_CLASS}
                                />
                              </div>
                              <div className="md:col-span-2 h-10 flex items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(pkg.featured)}
                                    onChange={(e) =>
                                      updatePackageField(idx, 'featured', e.target.checked)
                                    }
                                  />
                                  Favorit
                                </label>
                                <button
                                  type="button"
                                  disabled={settingsForm.packages.length <= 1}
                                  onClick={() => removePackageRow(idx)}
                                  className="h-9 w-9 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                  title="Hapus paket"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Bottom Action Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2 pb-6">
                      <p className="text-xs text-slate-500">
                        Perubahan di semua tab pengaturan disimpan sekaligus saat kamu menekan
                        Simpan.
                      </p>
                      <button
                        type="submit"
                        disabled={settingsSaving}
                        className="h-10 px-5 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        {settingsSaving ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        Simpan Semua Pengaturan
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* ===================== TAB 5: ADMIN ACCOUNT ===================== */}
            {activeTab === 'account' && (
              <div className="max-w-4xl space-y-6">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">Akun & Tim Admin</h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Kelola profil login kamu serta tambah, ubah, atau hapus akun pengelola lain.
                  </p>
                </div>

                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                    <div>
                      ID Admin:{' '}
                      <span className="font-mono font-semibold text-slate-900">{admin.id}</span>
                    </div>
                    <div className="tabular-nums">
                      Terdaftar: {formatDateTime(admin.createdAt)}
                    </div>
                  </div>

                  <form onSubmit={handleUpdateAccount} className="p-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Nama Admin
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          value={acctName}
                          onChange={(e) => setAcctName(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Email Admin
                        </label>
                        <input
                          type="email"
                          required
                          value={acctEmail}
                          onChange={(e) => setAcctEmail(e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Kata Sandi Saat Ini (wajib)
                        </label>
                        <input
                          type="password"
                          required
                          value={acctCurrentPassword}
                          onChange={(e) => setAcctCurrentPassword(e.target.value)}
                          placeholder="Verifikasi kata sandi lama"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Kata Sandi Baru (opsional, min. 8 karakter)
                        </label>
                        <input
                          type="password"
                          minLength={8}
                          value={acctNewPassword}
                          onChange={(e) => setAcctNewPassword(e.target.value)}
                          placeholder="Kosongkan jika tidak diubah"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="h-10 px-4 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Keluar Sesi Admin
                      </button>
                      <button
                        type="submit"
                        disabled={acctSaving}
                        className="h-10 px-5 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {acctSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Simpan Perubahan Akun
                      </button>
                    </div>
                  </form>
                </section>

                {/* Team Admin Accounts CRUD */}
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Shield className="w-4 h-4 text-orange-600" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">Daftar Tim Admin</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Kelola anggota pengelola yang memiliki akses masuk ke Admin Console.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAdminUserModal({ mode: 'create', account: null })}
                      className="h-9 px-3.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Admin
                    </button>
                  </div>

                  {adminUsersLoading ? (
                    <div className="p-6 space-y-3">
                      {[1, 2].map((r) => (
                        <div key={r} className="h-11 rounded-lg bg-slate-100" />
                      ))}
                    </div>
                  ) : adminUsers.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      Belum ada akun admin tersimpan di database. Klik Tambah Admin untuk membuat
                      akun pengelola baru.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                            <th className="py-3 px-5">Nama & Email</th>
                            <th className="py-3 px-4">Peran</th>
                            <th className="py-3 px-4">Terdaftar</th>
                            <th className="py-3 px-4">Login Terakhir</th>
                            <th className="py-3 px-5 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {adminUsers.map((acct) => {
                            const isSelf = acct.id === admin.id;
                            const isOnlyOne = adminUsers.length <= 1;
                            const canDelete = !isSelf && !isOnlyOne;
                            return (
                              <tr key={acct.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-3.5 px-5">
                                  <div className="font-semibold text-slate-900">
                                    {acct.name}{' '}
                                    {isSelf && (
                                      <span className="text-xs font-semibold text-orange-600">
                                        (Anda)
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 mt-0.5">{acct.email}</div>
                                </td>
                                <td className="py-3.5 px-4 text-xs font-semibold text-slate-700">
                                  {acct.role === 'superadmin' ? 'Super Admin' : 'Admin'}
                                </td>
                                <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                                  {formatDateTime(acct.createdAt)}
                                </td>
                                <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                                  {formatDateTime(acct.lastLoginAt)}
                                </td>
                                <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setAdminUserModal({ mode: 'edit', account: acct })
                                      }
                                      className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!canDelete}
                                      onClick={() => requestDeleteAdminUser(acct)}
                                      className="h-8 w-8 rounded-lg border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-600 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:border-slate-200 disabled:hover:text-slate-500 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                                      title={
                                        isSelf
                                          ? 'Tidak bisa menghapus akun yang sedang digunakan'
                                          : isOnlyOne
                                            ? 'Minimal harus ada 1 akun admin aktif'
                                            : 'Hapus akun admin'
                                      }
                                      aria-label={`Hapus admin ${acct.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* ===================== MODAL: ADJUST MEMBER COINS ===================== */}
      {coinModalMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Atur Saldo Koin Member</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {coinModalMember.name} · Saldo saat ini {formatNumber(coinModalMember.coins)} Koin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCoinModalMember(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCoinAdjustSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Jumlah Penyesuaian (angka negatif untuk mengurangi)
                </label>
                <input
                  type="number"
                  required
                  value={coinDelta}
                  onChange={(e) => setCoinDelta(e.target.value)}
                  placeholder="Contoh: 25 atau -5"
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Jenis Kantong Koin
                </label>
                <select
                  value={coinBucket}
                  onChange={(e) => setCoinBucket(e.target.value === 'free' ? 'free' : 'paid')}
                  className={INPUT_CLASS}
                >
                  <option value="paid">Koin Beli (Otomatis Bebas Iklan)</option>
                  <option value="free">Koin Gratis (Promo / Kompensasi)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Catatan Mutasi
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={coinNote}
                  onChange={(e) => setCoinNote(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCoinModalMember(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={coinSubmitting}
                  className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {coinSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Simpan Penyesuaian
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: RESET MEMBER PASSWORD ===================== */}
      {pwModalMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Reset Kata Sandi Member</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {pwModalMember.name} · {pwModalMember.whatsapp || 'Tanpa WA'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwModalMember(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetMemberPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kata Sandi Baru (minimal 6 karakter)
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  placeholder="Masukkan kata sandi baru"
                  className={INPUT_CLASS}
                />
                <p className="mt-2 text-xs text-slate-500">
                  Sesi login siswa yang aktif akan otomatis keluar setelah kata sandi diperbarui.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalMember(null)}
                  className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={pwSubmitting}
                  className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {pwSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Reset Kata Sandi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: MEMBER DETAIL ===================== */}
      {(memberDetailLoading || selectedMemberDetail) && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[88dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-base font-bold text-slate-900">Detail Pelanggan</h3>
              <div className="flex items-center gap-1.5">
                {selectedMemberDetail && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const m = selectedMemberDetail.member;
                        const existing = members.find((row) => row.id === m.id);
                        setMemberFormModal({
                          mode: 'edit',
                          member:
                            existing || {
                              id: m.id,
                              name: m.name,
                              whatsapp: m.whatsapp ?? null,
                              gradeRaw: m.gradeRaw,
                              gradeLabel: m.gradeLabel,
                              stage: m.stage,
                              fase: m.fase,
                              coins: m.coins,
                              freeCoins: m.freeCoins ?? 0,
                              paidCoins: m.paidCoins ?? 0,
                              isAdFree: Boolean(m.isAdFree),
                              homeworkCount: selectedMemberDetail.homeworkCount,
                              paidOrderCount: 0,
                              totalSpentIdr: 0,
                              createdAt: m.createdAt,
                              updatedAt: m.updatedAt,
                            },
                        });
                      }}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDeleteMember(selectedMemberDetail.member)}
                      className="h-8 px-2.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMemberDetail(null);
                    setMemberDetailLoading(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                  aria-label="Tutup detail pelanggan"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {memberDetailLoading || !selectedMemberDetail ? (
              <div className="p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                <span>Memuat profil member...</span>
              </div>
            ) : (
              <div className="p-6 overflow-y-auto space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200">
                  <div>
                    <div className="text-xs text-slate-500">Nama</div>
                    <div className="text-sm font-bold text-slate-900 mt-1">
                      {selectedMemberDetail.member.name}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">WhatsApp</div>
                    <div className="text-sm font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                      {selectedMemberDetail.member.whatsapp || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Kelas</div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">
                      {selectedMemberDetail.member.gradeLabel}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Saldo Koin</div>
                    <div className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                      {formatNumber(selectedMemberDetail.member.coins)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({formatNumber(selectedMemberDetail.member.paidCoins ?? 0)}B /{' '}
                        {formatNumber(selectedMemberDetail.member.freeCoins ?? 0)}G)
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-bold text-slate-700 mb-2.5">
                    Riwayat Invoice ({selectedMemberDetail.invoices.length})
                  </h4>
                  {selectedMemberDetail.invoices.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">
                      Belum pernah melakukan pembelian koin.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                      {selectedMemberDetail.invoices.map((inv) => {
                        const st = paymentStatusMeta(inv.status);
                        return (
                          <div
                            key={inv.id}
                            className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <div className="font-semibold text-slate-900">
                                {inv.packageName} (+{inv.coins} Koin)
                              </div>
                              <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                                {inv.partnerRef} · {formatDateTime(inv.createdAt)}
                              </div>
                            </div>
                            <div className="text-right">
                              <div className="font-bold text-slate-900 tabular-nums">
                                {formatRupiah(inv.amountIdr)}
                              </div>
                              <div className={`font-semibold mt-0.5 ${st.textTone}`}>
                                {st.label}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-bold text-slate-700 mb-2.5">
                    Mutasi Koin Terbaru ({selectedMemberDetail.transactions.length})
                  </h4>
                  {selectedMemberDetail.transactions.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">Belum ada riwayat mutasi koin.</p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
                      {selectedMemberDetail.transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {tx.description}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              {formatDateTime(tx.createdAt)} · Saldo akhir{' '}
                              {formatNumber(tx.balanceAfter)}
                            </div>
                          </div>
                          <div
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-bold text-slate-700 mb-2.5 inline-flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                    Riwayat Soal PR ({selectedMemberDetail.homework?.length ?? 0} dari{' '}
                    {selectedMemberDetail.homeworkCount})
                  </h4>
                  {!selectedMemberDetail.homework || selectedMemberDetail.homework.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">Belum ada riwayat soal PR.</p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto">
                      {selectedMemberDetail.homework.map((hw) => (
                        <div
                          key={hw.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {hw.subject} ·{' '}
                              <span className="font-normal text-slate-600">
                                {hw.questionText || '(Soal berupa foto)'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              {formatDateTime(hw.createdAt)} · {hw.coinsSpent} Koin ·{' '}
                              {hw.status === 'done'
                                ? 'Selesai'
                                : hw.status === 'error'
                                  ? 'Gagal'
                                  : 'Diproses'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => requestDeleteHomework(hw)}
                            className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center shrink-0 cursor-pointer"
                            title="Hapus riwayat PR ini"
                            aria-label="Hapus riwayat PR"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== MODAL: INVOICE DETAIL ===================== */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">Detail Invoice</h3>
                <p className="font-mono text-xs text-slate-500 mt-0.5">
                  {selectedInvoice.partnerRef}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <span className="text-xs font-medium text-slate-500">Status Pembayaran</span>
                <span
                  className={`text-sm font-bold ${paymentStatusMeta(selectedInvoice.status).textTone}`}
                >
                  {paymentStatusMeta(selectedInvoice.status).label}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Member</div>
                  <div className="font-bold text-slate-900 mt-1">
                    {selectedInvoice.studentName}
                  </div>
                  <div className="text-slate-500 font-mono mt-0.5">
                    {selectedInvoice.studentWhatsApp || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Paket & Nominal</div>
                  <div className="font-bold text-slate-900 mt-1 tabular-nums">
                    {formatRupiah(selectedInvoice.amountIdr)}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {selectedInvoice.packageName} (+{selectedInvoice.coins} Koin)
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Metode & Provider</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {paymentMethodLabel(selectedInvoice.paymentMethod)} ·{' '}
                    {selectedInvoice.provider}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Contract / External Ref</div>
                  <div className="font-mono text-slate-900 mt-1 break-all">
                    {selectedInvoice.externalRef || '—'}
                  </div>
                </div>
                {selectedInvoice.vaNumber && (
                  <div className="col-span-2 pt-3 border-t border-slate-100">
                    <div className="text-slate-500">
                      Virtual Account ({selectedInvoice.vaBank})
                    </div>
                    <div className="font-mono font-bold text-slate-900 mt-1">
                      {selectedInvoice.vaNumber}
                    </div>
                  </div>
                )}
                <div>
                  <div className="text-slate-500">Dibuat</div>
                  <div className="text-slate-900 mt-1 tabular-nums">
                    {formatDateTime(selectedInvoice.createdAt)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">
                    {selectedInvoice.paidAt ? 'Waktu Lunas' : 'Kedaluwarsa'}
                  </div>
                  <div className="text-slate-900 mt-1 tabular-nums">
                    {formatDateTime(selectedInvoice.paidAt || selectedInvoice.expiresAt)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!settingsForm) void loadSettings();
                      setInvoiceFormModal({ mode: 'edit', invoice: selectedInvoice });
                    }}
                    className="h-9 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteInvoice(selectedInvoice)}
                    className="h-9 px-3 rounded-lg border border-rose-200 hover:bg-rose-50 text-xs font-semibold text-rose-600 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {selectedInvoice.status === 'pending' &&
                    selectedInvoice.provider === 'binderpay' && (
                      <button
                        type="button"
                        disabled={invoiceActionBusyId === selectedInvoice.id}
                        onClick={() => void handleSyncInvoice(selectedInvoice)}
                        className="h-9 px-3.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-xs font-semibold text-orange-700 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            invoiceActionBusyId === selectedInvoice.id ? 'animate-spin' : ''
                          }`}
                        />
                        Cek Status BinderPay
                      </button>
                    )}

                  {selectedInvoice.status !== 'paid' && (
                    <>
                      <button
                        type="button"
                        disabled={invoiceActionBusyId === selectedInvoice.id}
                        onClick={() => void handleUpdateInvoiceStatus(selectedInvoice, 'failed')}
                        className="h-9 px-3.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Tandai Gagal
                      </button>
                      <button
                        type="button"
                        disabled={invoiceActionBusyId === selectedInvoice.id}
                        onClick={() => void handleUpdateInvoiceStatus(selectedInvoice, 'paid')}
                        className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Tandai Lunas Manual
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== CRUD MODALS ===================== */}
      {memberFormModal && (
        <MemberFormModal
          mode={memberFormModal.mode}
          initial={memberFormModal.member}
          defaultFreeCoins={settingsForm?.welcomeBonusCoins ?? 10}
          saving={memberFormSaving}
          onClose={() => setMemberFormModal(null)}
          onSubmit={handleSaveMember}
        />
      )}

      {invoiceFormModal && (
        <InvoiceFormModal
          mode={invoiceFormModal.mode}
          initial={invoiceFormModal.invoice}
          members={members}
          packages={settingsForm?.packages}
          saving={invoiceFormSaving}
          onClose={() => setInvoiceFormModal(null)}
          onSubmit={handleSaveInvoice}
        />
      )}

      {adminUserModal && (
        <AdminUserFormModal
          mode={adminUserModal.mode}
          initial={adminUserModal.account}
          saving={adminUserSaving}
          onClose={() => setAdminUserModal(null)}
          onSubmit={handleSaveAdminUser}
        />
      )}

      {deleteConfirm && (
        <ConfirmDeleteModal
          title={deleteConfirm.title}
          description={deleteConfirm.description}
          targetLabel={deleteConfirm.targetLabel}
          confirmLabel={deleteConfirm.confirmLabel}
          busy={deleteBusy}
          onCancel={() => {
            if (!deleteBusy) setDeleteConfirm(null);
          }}
          onConfirm={executeConfirmedDelete}
        />
      )}
    </div>
  );
};
