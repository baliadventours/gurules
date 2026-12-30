import React, { useEffect, useState } from 'react';
import { ChevronDown, Coins, LogOut, Phone, Shield, X } from 'lucide-react';
import { formatWhatsAppDisplay } from '../shared/security.ts';
import { GradePickerModal } from './GradePickerModal.tsx';
import type { StudentProfile } from '../shared/types.ts';

interface ProfileModalProps {
  isOpen: boolean;
  student: StudentProfile;
  onClose: () => void;
  onSave: (name: string, grade: string) => Promise<void>;
  onOpenCoins: () => void;
  onOpenAdmin?: () => void;
  onLogout: () => Promise<void>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  student,
  onClose,
  onSave,
  onOpenCoins,
  onOpenAdmin,
  onLogout,
}) => {
  const [name, setName] = useState(student.name);
  const [grade, setGrade] = useState(student.gradeRaw);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setName(student.name);
      setGrade(student.gradeRaw);
      setError(null);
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

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#182233]/45 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="Profil dan kelas kamu"
      >
        <div className="w-full max-w-md rounded-[28px] bg-white p-6 shadow-2xl ring-1 ring-[#E7E2D8]">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold text-[#182233]">
              Profil Kamu
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[#5B6472] hover:bg-[#F5F2EB]"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-5 flex items-center justify-between rounded-2xl bg-[#FFFBEB] px-4 py-3 ring-1 ring-[#FDE68A]">
            <div className="flex items-center gap-2.5">
              <Coins className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold text-[#92400E]">Saldo Koin</p>
                <p className="font-display text-lg font-bold text-[#78350F] tabular-nums">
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
              className="playful-press min-h-[40px] rounded-xl bg-[#D97706] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#B45309] whitespace-nowrap shrink-0"
            >
              Isi Koin
            </button>
          </div>

          {student.whatsapp && (
            <div className="mb-4 flex items-center gap-2.5 rounded-2xl bg-[#F4F8FD] px-4 py-2.5 ring-1 ring-[#D9E8F7]">
              <Phone className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#526581]">WhatsApp Terdaftar</p>
                <p className="font-mono text-sm font-bold text-[#17253B] tabular-nums">
                  {formatWhatsAppDisplay(student.whatsapp)}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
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
              <span className="block text-sm font-bold text-[#334155]">
                Kelas kamu
              </span>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="inline-underline-input mt-1 flex min-h-[46px] w-full items-center justify-between py-2 text-left font-display text-xl font-bold"
              >
                <span className={grade ? 'text-[#1D4ED8]' : 'text-[#94A3B8]'}>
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

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={async () => {
                  setSaving(true);
                  await onLogout();
                  onClose();
                }}
                className="playful-press inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold text-[#DC2626] hover:bg-[#FEF2F2] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" />
                Ganti akun
              </button>

              <button
                type="submit"
                disabled={saving}
                className="playful-press inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#2563EB] px-6 py-2 font-display text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>

          {onOpenAdmin && (
            <div className="mt-4 border-t border-[#ECE8DE] pt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#1D4ED8] transition-colors cursor-pointer"
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Buka Panel Admin
              </button>
            </div>
          )}
        </div>
      </div>

      <GradePickerModal
        isOpen={pickerOpen}
        selectedGrade={grade}
        onSelect={(val) => setGrade(val)}
        onClose={() => setPickerOpen(false)}
      />
    </>
  );
};
