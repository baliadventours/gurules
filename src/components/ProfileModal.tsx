import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Coins,
  Eye,
  EyeOff,
  FileText,
  LogOut,
  Phone,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatWhatsAppDisplay } from '../shared/security.ts';
import type { StudentProfile } from '../shared/types.ts';
import { GradePickerModal } from './GradePickerModal.tsx';
import { LegalDocumentModal, type LegalDocTab } from './LegalDocumentModal.tsx';

interface ProfileModalProps {
  isOpen: boolean;
  appName?: string;
  student: StudentProfile;
  onClose: () => void;
  onSave: (name: string, grade: string) => Promise<void>;
  onOpenCoins: () => void;
  onLogout: () => Promise<void>;
  onDeleteAccount: (password: string) => Promise<void>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  appName = 'Guru Les',
  student,
  onClose,
  onSave,
  onOpenCoins,
  onLogout,
  onDeleteAccount,
}) => {
  const [name, setName] = useState(student.name);
  const [grade, setGrade] = useState(student.gradeRaw);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Legal docs modal
  const [legalTab, setLegalTab] = useState<LegalDocTab | null>(null);

  // Permanent account deletion flow
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(student.name);
      setGrade(student.gradeRaw);
      setError(null);
      setDeleteOpen(false);
      setDeletePassword('');
      setShowDeletePassword(false);
      setDeleteError(null);
    }
  }, [isOpen, student.name, student.gradeRaw]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Nama minimal 2 huruf ya.');
      return;
    }
    if (!grade.trim()) {
      setError('Pilih kelas kamu dulu ya.');
      return;
    }
    setSaving(true);
    try {
      await onSave(name.trim(), grade.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError('Masukkan kata sandi kamu dulu untuk konfirmasi ya.');
      return;
    }
    setDeleting(true);
    try {
      await onDeleteAccount(deletePassword);
      onClose();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-[#182233]/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Profil dan pengaturan akun"
        onClick={onClose}
      >
        <div
          className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl ring-1 ring-[#FED7AA] sm:rounded-[28px]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Sticky modal header */}
          <div className="flex shrink-0 items-center justify-between border-b border-[#F3EAE0] px-6 py-4">
            <h2 className="font-display text-2xl font-bold text-[#182233]">
              Profil &amp; Pengaturan
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[#5B6472] hover:bg-[#FFF7ED] hover:text-[#EA580C] cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Scrollable modal body */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-5">
            {/* Coin balance strip */}
            <div className="flex items-center justify-between rounded-2xl bg-[#FFF7ED] px-4 py-3 ring-1 ring-[#FED7AA]">
              <div className="flex items-center gap-2.5">
                <Coins className="h-5 w-5 text-[#EA580C]" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[#9A3412]">Saldo Koin</p>
                  <p className="font-display text-lg font-bold text-[#7C2D12] tabular-nums">
                    {student.coins} Koin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCoins();
                }}
                className="playful-press min-h-[40px] rounded-xl bg-[#F97316] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Isi Koin
              </button>
            </div>

            {student.whatsapp && (
              <div className="flex items-center gap-2.5 rounded-2xl bg-[#FFFBF7] px-4 py-2.5 ring-1 ring-[#F3E5D5]">
                <Phone className="h-4 w-4 shrink-0 text-[#EA580C]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#7C5A3E]">WhatsApp Terdaftar</p>
                  <p className="font-mono text-sm font-bold text-[#182233] tabular-nums">
                    {formatWhatsAppDisplay(student.whatsapp)}
                  </p>
                </div>
              </div>
            )}

            {/* Edit profile form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="profile-name" className="block text-sm font-bold text-[#334155]">
                  Nama kamu
                </label>
                <input
                  id="profile-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  className="inline-underline-input mt-1 w-full py-2 font-display text-xl font-bold"
                />
              </div>

              <div>
                <span className="block text-sm font-bold text-[#334155]">Kelas kamu</span>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="inline-underline-input mt-1 flex min-h-[46px] w-full items-center justify-between py-2 text-left font-display text-xl font-bold cursor-pointer"
                >
                  <span className={grade ? 'text-[#D94E00]' : 'text-[#94A3B8]'}>
                    {grade || 'Pilih kelas'}
                  </span>
                  <ChevronDown className="h-5 w-5 text-[#5B6472]" />
                </button>
              </div>

              {error && (
                <p className="text-sm font-semibold text-[#B91C1C]" role="alert">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    setSaving(true);
                    await onLogout();
                    onClose();
                  }}
                  className="playful-press inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold text-[#C2410C] hover:bg-[#FFF7ED] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  Ganti akun
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="playful-press inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#F97316] px-6 py-2 font-display text-sm font-bold text-white hover:bg-[#EA580C] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>

            {/* Legal & Info links (Privacy Policy & Terms & Conditions) */}
            <div className="border-t border-[#F1EAE0] pt-4">
              <p className="mb-2 text-xs font-bold text-[#64748B]">Legal &amp; Ketentuan</p>
              <div className="divide-y divide-[#F3EAE0] overflow-hidden rounded-2xl border border-[#EFE5D8] bg-[#FFFDFB]">
                <button
                  type="button"
                  onClick={() => setLegalTab('privacy')}
                  className="flex min-h-[46px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-bold text-[#182233] transition-colors hover:bg-[#FFF7ED] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#EA580C]" aria-hidden="true" />
                    <span>Kebijakan Privasi (Privacy Policy)</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setLegalTab('terms')}
                  className="flex min-h-[46px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-bold text-[#182233] transition-colors hover:bg-[#FFF7ED] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0 text-[#EA580C]" aria-hidden="true" />
                    <span>Syarat &amp; Ketentuan (Terms &amp; Conditions)</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Account Deletion Setting */}
            <div className="border-t border-[#F1EAE0] pt-4">
              {!deleteOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteOpen(true);
                    setDeleteError(null);
                    setDeletePassword('');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2]/70 px-4 py-2.5 text-left text-sm font-bold text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Hapus Akun Permanen</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
                </button>
              ) : (
                <form
                  onSubmit={handleConfirmDelete}
                  className="space-y-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]"
                      aria-hidden="true"
                    />
                    <div className="text-xs leading-relaxed text-[#7F1D1D]">
                      <p className="font-extrabold text-[#991B1B]">
                        Yakin mau hapus akun permanen?
                      </p>
                      <p className="mt-0.5">
                        Profil, saldo {student.coins} koin, dan seluruh riwayat PR kamu akan
                        terhapus selamanya dan tidak bisa dikembalikan.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="delete-account-password"
                      className="block text-xs font-bold text-[#991B1B]"
                    >
                      Masukkan kata sandi kamu untuk konfirmasi:
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="delete-account-password"
                        type={showDeletePassword ? 'text' : 'password'}
                        value={deletePassword}
                        onChange={(e) => {
                          setDeletePassword(e.target.value);
                          if (deleteError) setDeleteError(null);
                        }}
                        autoComplete="current-password"
                        placeholder="Kata sandi akunmu"
                        className="h-11 w-full rounded-xl border border-[#FCA5A5] bg-white px-3.5 pr-10 text-sm font-semibold text-[#182233] outline-none focus:border-[#DC2626]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDeletePassword((v) => !v)}
                        aria-label={
                          showDeletePassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
                        }
                        className="absolute right-1 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center text-[#64748B] hover:text-[#182233] cursor-pointer"
                      >
                        {showDeletePassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {deleteError && (
                    <p className="text-xs font-bold text-[#B91C1C]" role="alert">
                      {deleteError}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteOpen(false);
                        setDeletePassword('');
                        setDeleteError(null);
                      }}
                      className="min-h-[40px] rounded-xl border border-[#E7DED2] bg-white px-3.5 py-1.5 text-xs font-bold text-[#475569] hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={deleting}
                      className="playful-press min-h-[40px] rounded-xl bg-[#DC2626] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-50 cursor-pointer"
                    >
                      {deleting ? 'Menghapus...' : 'Ya, Hapus Akun'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      <GradePickerModal
        isOpen={pickerOpen}
        selectedGrade={grade}
        onSelect={(val) => setGrade(val)}
        onClose={() => setPickerOpen(false)}
      />

      <LegalDocumentModal
        isOpen={legalTab !== null}
        initialTab={legalTab ?? 'privacy'}
        appName={appName}
        onClose={() => setLegalTab(null)}
      />
    </>
  );
};
