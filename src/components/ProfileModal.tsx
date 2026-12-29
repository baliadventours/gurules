import React, { useEffect, useState } from 'react';
import { Coins, LogOut, X } from 'lucide-react';
import { QUICK_GRADE_PRESETS, resolveCurriculum } from '../shared/curriculum.ts';
import type { StudentProfile } from '../shared/types.ts';

interface ProfileModalProps {
  isOpen: boolean;
  student: StudentProfile;
  onClose: () => void;
  onSave: (name: string, grade: string) => Promise<void>;
  onOpenCoins: () => void;
  onLogout: () => Promise<void>;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  student,
  onClose,
  onSave,
  onOpenCoins,
  onLogout,
}) => {
  const [name, setName] = useState(student.name);
  const [grade, setGrade] = useState(student.gradeRaw);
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

  const preview = grade.trim() ? resolveCurriculum(grade) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Nama minimal 2 huruf ya!');
      return;
    }
    if (!grade.trim()) {
      setError('Isi kelas kamu dulu ya!');
      return;
    }
    setSaving(true);
    try {
      await onSave(name.trim(), grade.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yah, gagal menyimpan profil.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Profil dan kelas kamu"
    >
      <div className="w-full max-w-md rounded-[28px] bg-white p-6 shadow-2xl ring-1 ring-[#D9E8F7]">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-[#17253B]">
            Profil Kamu
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[#526581] hover:bg-[#EAF3FF]"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick coin balance strip */}
        <div className="mb-5 flex items-center justify-between rounded-2xl bg-[#FFFBEB] px-4 py-3 ring-1 ring-[#FDE68A]">
          <div className="flex items-center gap-2.5">
            <Coins className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold text-[#92400E]">Saldo Koin Kamu</p>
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

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="profile-name" className="block text-sm font-bold text-[#334155]">
              Nama panggilan kamu
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              className="inline-underline-input mt-1 w-full py-2 font-display text-xl font-bold"
              placeholder="Contoh: Didi"
            />
          </div>

          <div>
            <label htmlFor="profile-grade" className="block text-sm font-bold text-[#334155]">
              Kamu kelas berapa?
            </label>
            <input
              id="profile-grade"
              type="text"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              maxLength={60}
              className="inline-underline-input mt-1 w-full py-2 font-display text-xl font-bold"
              placeholder="Contoh: 8 SMP"
            />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_GRADE_PRESETS.slice(0, 6).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGrade(preset)}
                  className={`playful-press min-h-[36px] rounded-xl px-2.5 py-1 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    grade.trim().toLowerCase() === preset.toLowerCase()
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#EEF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            {preview && (
              <p className="mt-2.5 text-xs font-medium text-[#526581]">
                {preview.gradeLabel} · Kurikulum Merdeka ({preview.fase}) · {preview.subjects.length} mapel
              </p>
            )}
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
      </div>
    </div>
  );
};
