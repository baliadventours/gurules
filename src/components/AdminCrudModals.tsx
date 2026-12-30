import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { COIN_PACKAGES, PAYMENT_METHODS } from '../shared/coins.ts';
import { GRADE_PICKER_GROUPS } from '../shared/curriculum.ts';
import type {
  AdminAccountPublic,
  AdminInvoiceRecord,
  AdminMemberRecord,
  CoinPackage,
  PaymentMethodId,
  PaymentOrderStatus,
} from '../shared/types.ts';

const INPUT_CLASS =
  'w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 disabled:bg-slate-50 disabled:text-slate-500';

const ALL_PRESET_GRADES = GRADE_PICKER_GROUPS.flatMap((g) => g.options);

/* ============================================================================
 * 1. Member Create / Edit Modal
 * ========================================================================== */

export interface MemberFormPayload {
  name: string;
  whatsapp: string;
  grade: string;
  password?: string;
  paidCoins?: number;
  freeCoins?: number;
}

interface MemberFormModalProps {
  mode: 'create' | 'edit';
  initial?: AdminMemberRecord | null;
  defaultFreeCoins?: number;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: MemberFormPayload) => Promise<void> | void;
}

export const MemberFormModal: React.FC<MemberFormModalProps> = ({
  mode,
  initial,
  defaultFreeCoins = 10,
  saving,
  onClose,
  onSubmit,
}) => {
  const initialGradeRaw = initial?.gradeRaw || initial?.gradeLabel || 'Kelas 7 SMP';
  const initialIsPreset = ALL_PRESET_GRADES.includes(initialGradeRaw);

  const [name, setName] = useState(initial?.name || '');
  const [whatsapp, setWhatsapp] = useState(initial?.whatsapp || '');
  const [gradeSelect, setGradeSelect] = useState(initialIsPreset ? initialGradeRaw : '__custom__');
  const [customGrade, setCustomGrade] = useState(initialIsPreset ? '' : initialGradeRaw);
  const [password, setPassword] = useState('');
  const [paidCoins, setPaidCoins] = useState('0');
  const [freeCoins, setFreeCoins] = useState(String(defaultFreeCoins));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const raw = initial?.gradeRaw || initial?.gradeLabel || 'Kelas 7 SMP';
    const isPreset = ALL_PRESET_GRADES.includes(raw);
    setName(initial?.name || '');
    setWhatsapp(initial?.whatsapp || '');
    setGradeSelect(isPreset ? raw : '__custom__');
    setCustomGrade(isPreset ? '' : raw);
    setPassword('');
    setPaidCoins('0');
    setFreeCoins(String(defaultFreeCoins));
    setError(null);
  }, [initial, mode, defaultFreeCoins]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    const trimmedWa = whatsapp.trim();
    const resolvedGrade = (gradeSelect === '__custom__' ? customGrade : gradeSelect).trim();

    if (trimmedName.length < 2) {
      setError('Nama pelanggan minimal 2 karakter.');
      return;
    }
    if (trimmedWa.replace(/\D+/g, '').length < 8) {
      setError('Masukkan nomor WhatsApp yang valid (minimal 8 digit).');
      return;
    }
    if (!resolvedGrade) {
      setError('Pilih atau tulis kelas pelanggan terlebih dahulu.');
      return;
    }
    if (mode === 'create' && password.length < 6) {
      setError('Kata sandi awal minimal 6 karakter.');
      return;
    }

    await onSubmit({
      name: trimmedName,
      whatsapp: trimmedWa,
      grade: resolvedGrade,
      ...(mode === 'create'
        ? {
            password,
            paidCoins: Math.max(0, Math.round(Number(paidCoins) || 0)),
            freeCoins: Math.max(0, Math.round(Number(freeCoins) || 0)),
          }
        : {}),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {mode === 'create' ? 'Tambah Pelanggan Baru' : 'Edit Data Pelanggan'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'create'
                ? 'Buat akun siswa secara manual lengkap dengan saldo koin awal.'
                : 'Perbarui nama, nomor WhatsApp, atau jenjang kelas siswa.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Pelanggan / Siswa
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Nadia Putri"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nomor WhatsApp
            </label>
            <input
              type="tel"
              required
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="Contoh: 081234567890"
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Jenjang & Kelas
            </label>
            <select
              value={gradeSelect}
              onChange={(e) => setGradeSelect(e.target.value)}
              className={INPUT_CLASS}
            >
              {GRADE_PICKER_GROUPS.map((group) => (
                <optgroup key={group.stage} label={`${group.title} (${group.subtitle})`}>
                  {group.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="__custom__">Lainnya / Jurusan SMK Khusus...</option>
            </select>
            {gradeSelect === '__custom__' && (
              <input
                type="text"
                required
                value={customGrade}
                onChange={(e) => setCustomGrade(e.target.value)}
                placeholder="Contoh: Kelas 11 SMK TKJ"
                className={`${INPUT_CLASS} mt-2`}
              />
            )}
          </div>

          {mode === 'create' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Kata Sandi Awal (min. 6 karakter)
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Buat kata sandi login siswa"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Koin Gratis Awal
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={freeCoins}
                    onChange={(e) => setFreeCoins(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Koin Beli Awal
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={paidCoins}
                    onChange={(e) => setPaidCoins(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {mode === 'create' ? 'Simpan Pelanggan' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. Invoice Create / Edit Modal
 * ========================================================================== */

export interface InvoiceFormPayload {
  studentId?: string;
  packageId?: string;
  packageName: string;
  coins: number;
  amountIdr: number;
  paymentMethod: PaymentMethodId;
  status: PaymentOrderStatus;
  externalRef: string;
}

interface InvoiceFormModalProps {
  mode: 'create' | 'edit';
  initial?: AdminInvoiceRecord | null;
  members: AdminMemberRecord[];
  packages?: CoinPackage[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: InvoiceFormPayload) => Promise<void> | void;
}

export const InvoiceFormModal: React.FC<InvoiceFormModalProps> = ({
  mode,
  initial,
  members,
  packages,
  saving,
  onClose,
  onSubmit,
}) => {
  const availablePackages = useMemo(
    () => (packages && packages.length > 0 ? packages : COIN_PACKAGES),
    [packages]
  );

  const defaultPkg = availablePackages[0];
  const isAlreadyPaid = mode === 'edit' && initial?.status === 'paid';

  const [studentId, setStudentId] = useState(initial?.studentId || members[0]?.id || '');
  const [selectedPkgId, setSelectedPkgId] = useState(
    initial?.packageId || defaultPkg?.id || 'manual'
  );
  const [packageName, setPackageName] = useState(
    initial?.packageName || defaultPkg?.name || 'Top-Up Manual'
  );
  const [coins, setCoins] = useState(String(initial?.coins ?? defaultPkg?.coins ?? 20));
  const [amountIdr, setAmountIdr] = useState(
    String(initial?.amountIdr ?? defaultPkg?.priceIdr ?? 5000)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>(
    initial?.paymentMethod || 'qris'
  );
  const [status, setStatus] = useState<PaymentOrderStatus>(initial?.status || 'pending');
  const [externalRef, setExternalRef] = useState(initial?.externalRef || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'create' && !studentId && members.length > 0) {
      setStudentId(members[0].id);
    }
  }, [members, mode, studentId]);

  const handlePackagePresetChange = (pkgId: string) => {
    setSelectedPkgId(pkgId);
    const found = availablePackages.find((p) => p.id === pkgId);
    if (found) {
      setPackageName(found.name);
      if (!isAlreadyPaid) {
        setCoins(String(found.coins));
      }
      setAmountIdr(String(found.priceIdr));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedCoins = Math.round(Number(coins));
    const parsedAmount = Math.round(Number(amountIdr));

    if (mode === 'create' && !studentId) {
      setError('Pilih pelanggan terlebih dahulu.');
      return;
    }
    if (!packageName.trim()) {
      setError('Nama paket / keterangan invoice wajib diisi.');
      return;
    }
    if (!Number.isFinite(parsedCoins) || parsedCoins < 1) {
      setError('Jumlah koin minimal 1.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Nominal pembayaran tidak valid.');
      return;
    }

    await onSubmit({
      ...(mode === 'create' ? { studentId, packageId: selectedPkgId || 'manual' } : {}),
      packageName: packageName.trim(),
      coins: parsedCoins,
      amountIdr: parsedAmount,
      paymentMethod,
      status,
      externalRef: externalRef.trim(),
    });
  };

  const willCreditCoins =
    (mode === 'create' && status === 'paid') ||
    (mode === 'edit' && !isAlreadyPaid && status === 'paid');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {mode === 'create' ? 'Buat Invoice Manual' : 'Edit Invoice'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'create'
                ? 'Catat transaksi manual untuk pelanggan dan kreditkan koin jika sudah lunas.'
                : `Ref ${initial?.partnerRef || '—'} · ${initial?.studentName || ''}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'create' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pelanggan
              </label>
              {members.length === 0 ? (
                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
                  Belum ada data pelanggan. Tambahkan pelanggan terlebih dahulu di menu Daftar
                  Pelanggan.
                </div>
              ) : (
                <select
                  required
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.whatsapp ? `· ${m.whatsapp}` : ''} ({m.gradeLabel})
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : null}

          {!isAlreadyPaid && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pilih Preset Paket Koin
              </label>
              <select
                value={
                  availablePackages.some((p) => p.id === selectedPkgId)
                    ? selectedPkgId
                    : 'manual'
                }
                onChange={(e) => handlePackagePresetChange(e.target.value)}
                className={INPUT_CLASS}
              >
                {availablePackages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.name} — {pkg.coins} Koin (Rp {pkg.priceIdr.toLocaleString('id-ID')})
                  </option>
                ))}
                <option value="manual">Kustom / Manual</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Paket / Keterangan
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              placeholder="Contoh: Paket Rajin"
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Jumlah Koin
              </label>
              <input
                type="number"
                required
                min={1}
                max={1000000}
                disabled={isAlreadyPaid}
                value={coins}
                onChange={(e) => setCoins(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nominal (Rp)
              </label>
              <input
                type="number"
                required
                min={0}
                step={500}
                value={amountIdr}
                onChange={(e) => setAmountIdr(e.target.value)}
                className={`${INPUT_CLASS} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Metode Pembayaran
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodId)}
                className={INPUT_CLASS}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm.id} value={pm.id}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Status Invoice
              </label>
              <select
                value={status}
                disabled={isAlreadyPaid}
                onChange={(e) => setStatus(e.target.value as PaymentOrderStatus)}
                className={INPUT_CLASS}
              >
                <option value="pending">Menunggu</option>
                <option value="paid">Lunas</option>
                <option value="expired">Kedaluwarsa</option>
                <option value="failed">Gagal</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Referensi Eksternal / Catatan Transfer (Opsional)
            </label>
            <input
              type="text"
              maxLength={120}
              value={externalRef}
              onChange={(e) => setExternalRef(e.target.value)}
              placeholder="Contoh: Transfer BCA manual / No. referensi"
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>

          {isAlreadyPaid && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
              Invoice sudah berstatus <strong>Lunas</strong> sehingga jumlah koin dan status tidak
              dapat dikembalikan ke belum lunas. Gunakan menu <strong>Koin</strong> di Daftar
              Pelanggan jika perlu menyesuaikan saldo.
            </div>
          )}

          {willCreditCoins && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
              Status <strong>Lunas</strong> dipilih — sebanyak{' '}
              <strong className="tabular-nums">+{Number(coins) || 0} Koin Beli</strong> akan
              otomatis ditambahkan ke saldo pelanggan saat disimpan.
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || (mode === 'create' && members.length === 0)}
              className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {mode === 'create' ? 'Buat Invoice' : 'Simpan Invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. Admin Account Create / Edit Modal
 * ========================================================================== */

export interface AdminUserFormPayload {
  name: string;
  email: string;
  role: 'superadmin' | 'admin';
  password?: string;
  newPassword?: string;
}

interface AdminUserFormModalProps {
  mode: 'create' | 'edit';
  initial?: AdminAccountPublic | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (payload: AdminUserFormPayload) => Promise<void> | void;
}

export const AdminUserFormModal: React.FC<AdminUserFormModalProps> = ({
  mode,
  initial,
  saving,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState(initial?.name || '');
  const [email, setEmail] = useState(initial?.email || '');
  const [role, setRole] = useState<'superadmin' | 'admin'>(initial?.role || 'admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(initial?.name || '');
    setEmail(initial?.email || '');
    setRole(initial?.role || 'admin');
    setPassword('');
    setError(null);
  }, [initial, mode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Nama admin minimal 2 karakter.');
      return;
    }
    if (!email.includes('@')) {
      setError('Masukkan alamat email yang valid.');
      return;
    }
    if (mode === 'create' && password.length < 8) {
      setError('Kata sandi admin baru minimal 8 karakter.');
      return;
    }
    if (mode === 'edit' && password.length > 0 && password.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }

    await onSubmit({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
      ...(mode === 'create' ? { password } : password ? { newPassword: password } : {}),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {mode === 'create' ? 'Tambah Akun Admin' : 'Edit Akun Admin'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'create'
                ? 'Berikan akses dashboard pengelola kepada anggota tim baru.'
                : 'Perbarui profil, peran, atau atur ulang kata sandi admin.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Lengkap
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Admin Operasional"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Login
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tim@gurules.web.id"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Peran Akses
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value === 'superadmin' ? 'superadmin' : 'admin')}
              className={INPUT_CLASS}
            >
              <option value="admin">Admin Operasional</option>
              <option value="superadmin">Super Admin</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {mode === 'create'
                ? 'Kata Sandi (min. 8 karakter)'
                : 'Kata Sandi Baru (opsional, min. 8 karakter)'}
            </label>
            <input
              type="password"
              required={mode === 'create'}
              minLength={mode === 'create' ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === 'create' ? 'Minimal 8 karakter' : 'Kosongkan jika tidak ingin mengubah'
              }
              className={INPUT_CLASS}
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {mode === 'create' ? 'Tambah Admin' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. Reusable Confirm Delete Modal (never uses window.confirm)
 * ========================================================================== */

interface ConfirmDeleteModalProps {
  title: string;
  description: string;
  targetLabel?: string;
  confirmLabel?: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  title,
  description,
  targetLabel,
  confirmLabel = 'Hapus Permanen',
  busy,
  onCancel,
  onConfirm,
}) => {
  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/55 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 shadow-xl">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{description}</p>
            {targetLabel && (
              <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 break-words">
                {targetLabel}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-9 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
