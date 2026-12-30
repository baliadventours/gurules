import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Coins,
  Eye,
  EyeOff,
  Sun,
} from 'lucide-react';
import { formatWhatsAppDisplay, normalizeWhatsApp } from '../shared/security.ts';
import type { StudentProfile } from '../shared/types.ts';
import { GradePickerModal } from './GradePickerModal.tsx';

export type StudentAuthMode = 'register' | 'login';

export interface RegisterPayload {
  name: string;
  grade: string;
  whatsapp: string;
  password: string;
}

export interface LoginPayload {
  whatsapp: string;
  password: string;
}

interface AuthIllustrationProps {
  src: string;
  alt: string;
  fallbackLabel: string;
  className?: string;
}

const AuthIllustration: React.FC<AuthIllustrationProps> = ({
  src,
  alt,
  fallbackLabel,
  className = '',
}) => {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <div
        className={`flex aspect-[4/3] w-full flex-col items-center justify-center rounded-[28px] bg-[#EDF6FC] px-6 text-center text-[#1D4ED8] ${className}`}
      >
        <Sun className="h-10 w-10 text-[#D97706]" aria-hidden="true" />
        <p className="mt-3 font-display text-lg font-bold">{fallbackLabel}</p>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-[28px] bg-[#EDF6FC] ring-1 ring-[#E7E2D8] ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        className="aspect-[4/3] h-full w-full object-cover"
        onError={() => setBroken(true)}
      />
    </div>
  );
};

interface StudentAuthViewProps {
  initialMode: StudentAuthMode;
  welcomeBonusCoins: number;
  illustrationSrc: string;
  onRegister: (payload: RegisterPayload) => Promise<void>;
  onLogin: (payload: LoginPayload) => Promise<void>;
  onOpenAdmin: () => void;
}

export const StudentAuthView: React.FC<StudentAuthViewProps> = ({
  initialMode,
  welcomeBonusCoins,
  illustrationSrc,
  onRegister,
  onLogin,
  onOpenAdmin,
}) => {
  const [mode, setMode] = useState<StudentAuthMode>(initialMode);
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);

  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [gradePickerOpen, setGradePickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const whatsappInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
    if (initialMode === 'register') {
      setRegisterStep(1);
    }
  }, [initialMode]);

  useEffect(() => {
    if (mode === 'register' && registerStep === 2) {
      const timer = window.setTimeout(() => {
        passwordInputRef.current?.focus();
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [mode, registerStep]);

  const switchMode = (nextMode: StudentAuthMode) => {
    setMode(nextMode);
    setError(null);
    setErrorCode(null);
    setShowPassword(false);
    if (nextMode === 'register') {
      setRegisterStep(1);
    } else {
      setPassword('');
    }
  };

  const handleStep1Continue = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);

    if (name.trim().length < 2) {
      setError('Isi nama kamu minimal 2 huruf dulu ya!');
      return;
    }
    if (!grade.trim()) {
      setError('Pilih kelas kamu dulu ya!');
      setGradePickerOpen(true);
      return;
    }
    if (!normalizeWhatsApp(whatsapp)) {
      setError('Nomor WA belum valid nih. Contoh: 081234567890');
      whatsappInputRef.current?.focus();
      return;
    }

    setRegisterStep(2);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);

    if (password.length < 6) {
      setError('Buat kata sandi minimal 6 karakter biar akunmu aman ya!');
      passwordInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await onRegister({
        name: name.trim(),
        grade: grade.trim(),
        whatsapp: whatsapp.trim(),
        password,
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : null;
      setErrorCode(code);
      setError(err instanceof Error ? err.message : 'Gagal mendaftar. Coba lagi sebentar ya!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);

    if (!normalizeWhatsApp(whatsapp)) {
      setError('Isi nomor WA kamu yang terdaftar dulu ya. Contoh: 081234567890');
      return;
    }
    if (password.length < 6) {
      setError('Masukkan kata sandi kamu minimal 6 karakter ya.');
      return;
    }

    setSubmitting(true);
    try {
      await onLogin({
        whatsapp: whatsapp.trim(),
        password,
      });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : null;
      setErrorCode(code);
      setError(err instanceof Error ? err.message : 'Gagal masuk ke akun kamu.');
    } finally {
      setSubmitting(false);
    }
  };

  const formattedWa = formatWhatsAppDisplay(normalizeWhatsApp(whatsapp) ?? whatsapp);

  return (
    <>
      <section className="animate-calm-enter grid items-center gap-6 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          {/* Interactive mode switcher (Daftar Baru / Masuk) */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Pilih mode akun"
              className="inline-flex rounded-2xl bg-white p-1 ring-1 ring-[#E7E2D8]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`playful-press min-h-[40px] rounded-xl px-4 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#5B6472] hover:text-[#182233]'
                }`}
              >
                Daftar Baru
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`playful-press min-h-[40px] rounded-xl px-4 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#5B6472] hover:text-[#182233]'
                }`}
              >
                Masuk
              </button>
            </div>

            {mode === 'register' && (
              <p className="text-xs font-bold text-[#64748B] tabular-nums">
                Langkah {registerStep} dari 2
              </p>
            )}
          </div>

          {mode === 'register' && registerStep === 1 && (
            <form
              key="register-step-1"
              onSubmit={handleStep1Continue}
              className="animate-calm-enter space-y-6"
              noValidate
            >
              <p className="text-sm font-extrabold text-[#1D4ED8] sm:text-base">
                Baru download aplikasi Guru Les ya? Daftar dulu yuk!
              </p>

              <h1 className="font-display text-[1.4rem] leading-[1.78] text-[#182233] sm:text-[1.85rem] lg:text-[2rem]">
                Nama kamu siapa?{' '}
                <label htmlFor="reg-name" className="sr-only">
                  Nama kamu
                </label>
                <input
                  id="reg-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  maxLength={60}
                  autoComplete="given-name"
                  placeholder="tulis namamu"
                  className="inline-underline-input mx-1 inline-block w-36 max-w-full align-baseline font-display text-[1.4rem] placeholder:text-[#BDB6A8] sm:w-48 sm:text-[1.85rem]"
                />{' '}
                dan kelas berapa?{' '}
                <button
                  type="button"
                  onClick={() => setGradePickerOpen(true)}
                  aria-label="Pilih kelas kamu"
                  className="inline-underline-input mx-1 inline-flex min-w-[8rem] max-w-full items-center justify-between gap-1.5 align-baseline text-left font-display text-[1.4rem] cursor-pointer sm:min-w-[10.5rem] sm:text-[1.85rem]"
                >
                  <span className={grade ? 'text-[#1D4ED8]' : 'text-[#BDB6A8]'}>
                    {grade || 'Pilih kelas'}
                  </span>
                  <ChevronDown className="h-5 w-5 shrink-0 text-[#5B6472]" aria-hidden="true" />
                </button>
                <span className="mt-3 block">
                  No WA kamu?{' '}
                  <label htmlFor="reg-whatsapp" className="sr-only">
                    Nomor WhatsApp kamu
                  </label>
                  <input
                    ref={whatsappInputRef}
                    id="reg-whatsapp"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={whatsapp}
                    onChange={(e) => {
                      setWhatsapp(e.target.value);
                      if (error) setError(null);
                    }}
                    maxLength={20}
                    placeholder="0812xxxxxxxx"
                    className="inline-underline-input mx-1 inline-block w-44 max-w-full align-baseline font-display text-[1.4rem] placeholder:text-[#BDB6A8] sm:w-56 sm:text-[1.85rem]"
                  />
                </span>
              </h1>

              {error && (
                <div
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-bold text-[#B91C1C]"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <button
                  type="submit"
                  className="playful-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-7 py-2.5 font-display text-base text-white shadow-[0_8px_20px_-8px_rgba(37,99,235,0.5)] hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Lanjut</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="text-xs font-semibold text-[#64748B] transition-colors hover:text-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Panel Admin
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && registerStep === 2 && (
            <form
              key="register-step-2"
              onSubmit={handleRegisterSubmit}
              className="animate-calm-enter space-y-5"
              noValidate
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-[#64748B]">
                <button
                  type="button"
                  onClick={() => {
                    setRegisterStep(1);
                    setError(null);
                    setErrorCode(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ubah data</span>
                </button>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {name.trim()} · {grade} · {formattedWa}
                </span>
              </div>

              <h1 className="font-display text-[1.35rem] leading-[1.78] text-[#182233] sm:text-[1.8rem] lg:text-[1.95rem]">
                Hai, <span className="text-[#1D4ED8]">{name.trim()}</span>, selamat datang di Guru
                Les, sekarang kamu buat kata sandi kamu ya:{' '}
                <label htmlFor="reg-password" className="sr-only">
                  Buat kata sandi kamu
                </label>
                <span className="relative mx-1 inline-flex w-52 max-w-full items-center align-baseline sm:w-64">
                  <input
                    ref={passwordInputRef}
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    maxLength={100}
                    placeholder="min. 6 karakter"
                    className="inline-underline-input w-full pr-10 font-display text-[1.35rem] placeholder:text-[#BDB6A8] sm:text-[1.8rem]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-0 flex h-10 w-10 items-center justify-center text-[#5B6472] hover:text-[#182233] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </span>
              </h1>

              <p className="flex items-center gap-2 text-sm font-bold text-[#92400E]">
                <Coins className="h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                <span>Kamu akan dapat {welcomeBonusCoins} koin setelah daftar, lho!</span>
              </p>

              {error && (
                <div
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-bold text-[#B91C1C]"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                  {errorCode === 'WHATSAPP_EXISTS' && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="underline decoration-2 underline-offset-2 hover:text-[#991B1B] cursor-pointer"
                    >
                      Masuk sekarang
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="playful-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-8 py-2.5 font-display text-base text-white shadow-[0_8px_20px_-8px_rgba(37,99,235,0.5)] hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{submitting ? 'Mendaftarkan...' : 'Lanjut'}</span>
                  {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="text-xs font-semibold text-[#64748B] transition-colors hover:text-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Panel Admin
                </button>
              </div>
            </form>
          )}

          {mode === 'login' && (
            <form
              key="login-form"
              onSubmit={handleLoginSubmit}
              className="animate-calm-enter space-y-6"
              noValidate
            >
              <h1 className="font-display text-[1.4rem] leading-[1.78] text-[#182233] sm:text-[1.85rem] lg:text-[2rem]">
                Hai, selamat datang kembali. Untuk masuk, ketik no WA kamu di sini{' '}
                <label htmlFor="login-whatsapp" className="sr-only">
                  Nomor WhatsApp
                </label>
                <input
                  id="login-whatsapp"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={whatsapp}
                  onChange={(e) => {
                    setWhatsapp(e.target.value);
                    if (error) setError(null);
                  }}
                  maxLength={20}
                  placeholder="0812xxxxxxxx"
                  className="inline-underline-input mx-1 inline-block w-44 max-w-full align-baseline font-display text-[1.4rem] placeholder:text-[#BDB6A8] sm:w-56 sm:text-[1.85rem]"
                />{' '}
                dan kata sandi kamu{' '}
                <label htmlFor="login-password" className="sr-only">
                  Kata sandi kamu
                </label>
                <span className="relative mx-1 inline-flex w-48 max-w-full items-center align-baseline sm:w-60">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    maxLength={100}
                    placeholder="kata sandi"
                    className="inline-underline-input w-full pr-10 font-display text-[1.4rem] placeholder:text-[#BDB6A8] sm:text-[1.85rem]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-0 flex h-10 w-10 items-center justify-center text-[#5B6472] hover:text-[#182233] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </span>
                .
              </h1>

              {error && (
                <div
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-bold text-[#B91C1C]"
                  role="alert"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="playful-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-8 py-2.5 font-display text-base text-white shadow-[0_8px_20px_-8px_rgba(37,99,235,0.5)] hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{submitting ? 'Masuk...' : 'Masuk'}</span>
                  {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="text-xs font-semibold text-[#64748B] transition-colors hover:text-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Panel Admin
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="hidden lg:col-span-5 lg:block">
          <AuthIllustration
            src={illustrationSrc}
            alt="Pelajar SD, SMP, dan SMA Indonesia tersenyum ceria di depan sekolah"
            fallbackLabel="Siap belajar bareng hari ini!"
            className="mx-auto"
          />
        </div>

        <div className="lg:hidden">
          <AuthIllustration
            src={illustrationSrc}
            alt="Pelajar SD, SMP, dan SMA Indonesia tersenyum ceria di depan sekolah"
            fallbackLabel="Siap belajar bareng hari ini!"
            className="mx-auto max-h-[168px] sm:max-h-[220px]"
          />
        </div>
      </section>

      <GradePickerModal
        isOpen={gradePickerOpen}
        selectedGrade={grade}
        onSelect={(val) => {
          setGrade(val);
          if (error) setError(null);
        }}
        onClose={() => setGradePickerOpen(false)}
      />
    </>
  );
};

interface RegistrationWelcomeViewProps {
  student: StudentProfile;
  illustrationSrc: string;
  onStartHomework: () => void;
}

export const RegistrationWelcomeView: React.FC<RegistrationWelcomeViewProps> = ({
  student,
  illustrationSrc,
  onStartHomework,
}) => {
  const formattedWa = formatWhatsAppDisplay(student.whatsapp);

  return (
    <section className="animate-calm-enter grid items-center gap-6 lg:grid-cols-12 lg:gap-10">
      <div className="space-y-5 lg:col-span-7">
        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#059669]">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Pendaftaran berhasil</span>
          <span className="text-[#CBD5E1]" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1 text-[#B45309] tabular-nums">
            <Coins className="h-4 w-4 text-[#D97706]" aria-hidden="true" />+{student.coins} Koin
          </span>
        </div>

        <h1 className="font-display text-[1.45rem] leading-[1.55] text-[#182233] sm:text-[1.95rem] lg:text-[2.1rem]">
          Selamat <span className="text-[#1D4ED8]">{student.name}</span>, kamu sekarang sudah
          terdaftar di Guru Les, dan kamu baru aja dapetin{' '}
          <span className="text-[#B45309] tabular-nums">{student.coins} koin</span> untuk bikin PR
          pertama kamu.
        </h1>

        <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 sm:p-5">
          <p className="text-sm font-extrabold text-[#92400E]">Penting:</p>
          <p className="mt-1 text-sm font-semibold leading-relaxed text-[#78350F]">
            Inget no WA sama kata sandi yang kamu daftarin tadi ya, buat masuk kembali ke akun Guru
            Les kalo mau bikin PR lagi!
          </p>
          {formattedWa && (
            <p className="mt-3 border-t border-[#FDE68A] pt-2.5 text-xs font-bold text-[#92400E] tabular-nums">
              No. WA terdaftar: {formattedWa} · {student.gradeLabel}
            </p>
          )}
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={onStartHomework}
            className="playful-press inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-8 py-3 font-display text-base text-white shadow-[0_8px_20px_-8px_rgba(37,99,235,0.5)] hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Bikin PR sekarang</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="hidden lg:col-span-5 lg:block">
        <AuthIllustration
          src={illustrationSrc}
          alt="Pelajar Indonesia siap mengerjakan PR bersama Guru Les"
          fallbackLabel="Yuk mulai bikin PR pertama kamu!"
          className="mx-auto"
        />
      </div>

      <div className="lg:hidden">
        <AuthIllustration
          src={illustrationSrc}
          alt="Pelajar Indonesia siap mengerjakan PR bersama Guru Les"
          fallbackLabel="Yuk mulai bikin PR pertama kamu!"
          className="mx-auto max-h-[168px] sm:max-h-[220px]"
        />
      </div>
    </section>
  );
};
