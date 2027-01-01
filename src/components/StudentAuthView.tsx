import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Coins,
  Eye,
  EyeOff,
  Loader2,
  MessageCircle,
} from 'lucide-react';
import { GRADE_PICKER_GROUPS } from '../shared/curriculum.ts';
import { formatWhatsAppDisplay, normalizeWhatsApp } from '../shared/security.ts';
import type { EducationStage, StudentProfile } from '../shared/types.ts';
import { MASCOT_IMAGES } from './MascotAssets.ts';

export type StudentAuthMode = 'welcome' | 'register' | 'login' | 'forgot';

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

export interface PasswordResetConfirmPayload {
  whatsapp: string;
  code: string;
  newPassword: string;
}

interface StudentAuthViewProps {
  initialMode: 'welcome' | 'register' | 'login';
  appName: string;
  welcomeBonusCoins: number;
  illustrationSrc?: string;
  onRegister: (payload: RegisterPayload) => Promise<void>;
  onLogin: (payload: LoginPayload) => Promise<void>;
  onRequestPasswordReset: (whatsapp: string) => Promise<{ cooldownSeconds?: number }>;
  onConfirmPasswordReset: (payload: PasswordResetConfirmPayload) => Promise<void>;
}

const SHEET_INPUT_CLASS =
  'w-full h-14 rounded-2xl border border-[#E5D5C5] bg-[#FFFDF9] px-4 text-base font-bold text-[#1C1612] placeholder:font-normal placeholder:text-[#A89A8E] outline-none transition-colors focus:border-[#F97316] focus:bg-white focus:ring-2 focus:ring-[#F97316]/15';

export const StudentAuthView: React.FC<StudentAuthViewProps> = ({
  initialMode,
  appName,
  welcomeBonusCoins,
  onRegister,
  onLogin,
  onRequestPasswordReset,
  onConfirmPasswordReset,
}) => {
  const [mode, setMode] = useState<StudentAuthMode>(initialMode);
  const [registerStep, setRegisterStep] = useState<1 | 2 | 3 | 4>(1);
  const [resetStep, setResetStep] = useState<1 | 2>(1);

  const [name, setName] = useState('');
  const [grade, setGrade] = useState('');
  const [activeStage, setActiveStage] = useState<EducationStage>('SMP');
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [welcomeBroken, setWelcomeBroken] = useState(false);
  const [peekingBroken, setPeekingBroken] = useState(false);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const waRef = useRef<HTMLInputElement | null>(null);
  const pwRef = useRef<HTMLInputElement | null>(null);
  const otpRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
    if (initialMode === 'register') setRegisterStep(1);
  }, [initialMode]);

  useEffect(() => {
    if (mode === 'register') {
      const t = window.setTimeout(() => {
        if (registerStep === 1) nameRef.current?.focus();
        if (registerStep === 3) waRef.current?.focus();
        if (registerStep === 4) pwRef.current?.focus();
      }, 180);
      return () => window.clearTimeout(t);
    }
    if (mode === 'login') {
      const t = window.setTimeout(() => waRef.current?.focus(), 180);
      return () => window.clearTimeout(t);
    }
    if (mode === 'forgot' && resetStep === 2) {
      const t = window.setTimeout(() => otpRef.current?.focus(), 180);
      return () => window.clearTimeout(t);
    }
  }, [mode, registerStep, resetStep]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const switchMode = (next: StudentAuthMode) => {
    setMode(next);
    setError(null);
    setErrorCode(null);
    setSuccessNotice(null);
    setShowPassword(false);
    if (next === 'register') setRegisterStep(1);
    if (next === 'login') setPassword('');
    if (next === 'forgot') {
      setResetStep(1);
      setResetCode('');
      setNewPassword('');
    }
  };

  const handleBack = () => {
    setError(null);
    setErrorCode(null);
    if (mode === 'register' && registerStep > 1) {
      setRegisterStep((s) => (s - 1) as 1 | 2 | 3 | 4);
      return;
    }
    if (mode === 'forgot' && resetStep === 2) {
      setResetStep(1);
      return;
    }
    if (mode === 'forgot') {
      switchMode('login');
      return;
    }
    switchMode('welcome');
  };

  const handleRegisterStepSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);

    if (registerStep === 1) {
      if (name.trim().length < 2) {
        setError('Tulis nama panggilan kamu minimal 2 huruf ya.');
        nameRef.current?.focus();
        return;
      }
      setRegisterStep(2);
      return;
    }

    if (registerStep === 2) {
      if (!grade.trim()) {
        setError('Pilih kelas kamu dulu ya.');
        return;
      }
      setRegisterStep(3);
      return;
    }

    if (registerStep === 3) {
      if (!normalizeWhatsApp(whatsapp)) {
        setError('Nomor WA belum valid. Contoh: 081234567890');
        waRef.current?.focus();
        return;
      }
      setRegisterStep(4);
      return;
    }

    // Step 4 — register!
    if (password.length < 6) {
      setError('Buat kata sandi minimal 6 karakter biar akunmu aman ya.');
      pwRef.current?.focus();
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
      setError(err instanceof Error ? err.message : 'Gagal mendaftar. Coba lagi sebentar ya.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessNotice(null);

    if (!normalizeWhatsApp(whatsapp)) {
      setError('Isi nomor WA kamu yang terdaftar dulu ya. Contoh: 081234567890');
      waRef.current?.focus();
      return;
    }
    if (password.length < 6) {
      setError('Masukkan kata sandi kamu minimal 6 karakter ya.');
      return;
    }

    setSubmitting(true);
    try {
      await onLogin({ whatsapp: whatsapp.trim(), password });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nomor WA atau kata sandi kurang tepat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestResetOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    if (!normalizeWhatsApp(whatsapp)) {
      setError('Isi nomor WA yang terdaftar dulu ya. Contoh: 081234567890');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onRequestPasswordReset(whatsapp.trim());
      setResendCooldown(res.cooldownSeconds ?? 60);
      setResetStep(2);
      setSuccessNotice('Kode 6 digit sudah dikirim ke WhatsApp kamu. Cek chat WA ya!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim kode ke WhatsApp.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    const cleanCode = resetCode.replace(/\D/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Masukkan 6 digit kode verifikasi dari WhatsApp.');
      otpRef.current?.focus();
      return;
    }
    if (newPassword.length < 6) {
      setError('Kata sandi baru minimal 6 karakter ya.');
      return;
    }
    setSubmitting(true);
    try {
      await onConfirmPasswordReset({
        whatsapp: whatsapp.trim(),
        code: cleanCode,
        newPassword,
      });
      setMode('login');
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setResetStep(1);
      setSuccessNotice('Kata sandi berhasil diganti! Yuk masuk pakai sandi baru.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setSubmitting(false);
    }
  };

  const formattedWa = formatWhatsAppDisplay(normalizeWhatsApp(whatsapp) ?? whatsapp);
  const currentGroup =
    GRADE_PICKER_GROUPS.find((g) => g.stage === activeStage) ?? GRADE_PICKER_GROUPS[1];

  /* =========================================================================
   * WELCOME HERO SCREEN (IMG_7202 style — warm burnt-orange gradient + mascot)
   * ======================================================================= */
  if (mode === 'welcome') {
    return (
      <div className="bolo-hero-canvas flex h-[100dvh] w-full flex-col overflow-y-auto overscroll-contain text-white">
        <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-10">
          {/* Brand minimal mark */}
          <div className="flex items-center justify-between lg:col-span-12 lg:self-start lg:pt-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur-sm">
                <img
                  src={MASCOT_IMAGES.peeking}
                  alt={appName}
                  className="h-8 w-8 object-contain object-bottom"
                />
              </div>
              <span className="font-display text-base font-bold tracking-tight text-white">
                {appName}
              </span>
            </div>
            <span className="text-xs font-semibold text-white/75">
              SD · SMP · SMA · SMK
            </span>
          </div>

          {/* Left copy + actions on desktop / Top copy on mobile */}
          <div className="mt-6 flex flex-col lg:col-span-6 lg:mt-0 lg:justify-center">
            <h1 className="font-display text-[2.05rem] leading-[1.12] font-semibold tracking-tight text-white sm:text-[2.75rem] lg:text-[3.25rem]">
              Hai, aku teman
              <br />
              yang bisa bantu ngerjain
              <br />
              PRmu lebih cepat!
            </h1>
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#FFEDD5]/95 sm:text-base lg:mt-4">
              Tinggal foto atau chat santai kayak di WA aja—nanti aku jelasin sampai kamu beneran paham.
            </p>

            {/* Desktop buttons */}
            <div className="mt-8 hidden max-w-sm space-y-3 lg:block">
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_14px_30px_-10px_rgba(28,22,18,0.5)] hover:bg-[#2C231D] cursor-pointer"
              >
                <span>Daftar Baru</span>
                <span className="text-white/60">·</span>
                <span className="inline-flex items-center gap-1 text-[#FDBA74] tabular-nums">
                  <Coins className="h-4 w-4" aria-hidden="true" />
                  Gratis {welcomeBonusCoins} Koin
                </span>
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="playful-press flex min-h-[52px] w-full items-center justify-center rounded-full bg-white px-6 text-[15px] font-bold text-[#1C1612] shadow-sm hover:bg-[#FFF7ED] cursor-pointer"
              >
                Masuk dengan WhatsApp
              </button>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="block w-full pt-1 text-center text-sm font-bold text-[#7C2D12] hover:underline cursor-pointer lg:text-white/85"
              >
                Lupa kata sandi?
              </button>
            </div>
          </div>

          {/* Centerpiece mascot */}
          <div className="relative my-3 flex min-h-0 flex-1 items-center justify-center lg:col-span-6 lg:my-0">
            {welcomeBroken ? (
              <div className="flex h-56 w-56 items-center justify-center rounded-full bg-white/15">
                <Coins className="h-16 w-16 text-[#FDBA74]" aria-hidden="true" />
              </div>
            ) : (
              <img
                src={MASCOT_IMAGES.welcomeBowl}
                alt="Maskot Guru Les melambai ramah membawa buku dan pensil"
                referrerPolicy="no-referrer"
                onError={() => setWelcomeBroken(true)}
                className="animate-mascot-breathe max-h-[44dvh] w-auto max-w-[310px] object-contain select-none mascot-shadow-hero sm:max-h-[50dvh] lg:max-h-[64dvh] lg:max-w-[420px]"
              />
            )}
          </div>

          {/* Mobile bottom stacked CTAs */}
          <div className="mx-auto w-full max-w-sm space-y-2.5 pt-1 lg:hidden">
            <button
              type="button"
              onClick={() => switchMode('register')}
              className="playful-press flex min-h-[54px] w-full items-center justify-center gap-1.5 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_12px_26px_-10px_rgba(28,22,18,0.5)] hover:bg-[#2C231D] cursor-pointer"
            >
              <span>Daftar Baru</span>
              <span className="text-white/50">·</span>
              <span className="text-[#FDBA74] tabular-nums">Gratis {welcomeBonusCoins} Koin</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="playful-press flex min-h-[52px] w-full items-center justify-center rounded-full bg-white px-6 text-[15px] font-bold text-[#1C1612] shadow-sm hover:bg-[#FFF7ED] cursor-pointer"
            >
              Masuk dengan WhatsApp
            </button>
            <button
              type="button"
              onClick={() => switchMode('forgot')}
              className="flex min-h-[40px] w-full items-center justify-center text-sm font-bold text-[#7C2D12] hover:underline cursor-pointer"
            >
              Lupa kata sandi?
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* =========================================================================
   * STEP-BY-STEP PEEKING SHEET (IMG_7203 style — Register / Login / Forgot)
   * ======================================================================= */
  const totalSegments = mode === 'register' ? 4 : mode === 'forgot' ? 2 : 1;
  const filledSegments =
    mode === 'register' ? registerStep : mode === 'forgot' ? resetStep : 1;

  const headerTitle =
    mode === 'register'
      ? registerStep === 1
        ? 'Nama kamu\nsiapa?'
        : registerStep === 2
          ? 'Kelas berapa\nsekarang?'
          : registerStep === 3
            ? 'Nomor WA\nkamu berapa?'
            : `Buat kata sandi\nkamu ya, ${name.trim().split(' ')[0] || 'teman'}.`
      : mode === 'login'
        ? 'Selamat datang\nkembali.'
        : resetStep === 1
          ? 'Lupa kata sandi?\nTenang ya.'
          : 'Masukkan kode\ndari WhatsApp.';

  return (
    <div className="bolo-step-canvas flex h-[100dvh] w-full flex-col overflow-hidden text-white">
      <div className="mx-auto flex h-full w-full max-w-md flex-col">
        {/* Top bar + thin progress segments */}
        <div className="shrink-0 px-5 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Kembali"
              className="playful-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <div className="flex flex-1 items-center gap-1.5" aria-hidden="true">
              {Array.from({ length: totalSegments }).map((_, idx) => (
                <span
                  key={idx}
                  className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
                    idx < filledSegments ? 'bg-white' : 'bg-white/25'
                  }`}
                />
              ))}
            </div>

            {mode === 'register' && (
              <span className="shrink-0 text-xs font-bold text-white/80 tabular-nums">
                {registerStep}/4
              </span>
            )}
          </div>

          <h1 className="mt-4 whitespace-pre-line font-display text-[2rem] leading-[1.1] font-medium tracking-tight text-white sm:text-[2.25rem]">
            {headerTitle}
          </h1>
          {mode === 'register' && registerStep === 4 && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#FFEDD5]">
              <Coins className="h-4 w-4 text-[#FDBA74]" aria-hidden="true" />
              <span className="tabular-nums">
                Bonus {welcomeBonusCoins} koin langsung masuk setelah daftar!
              </span>
            </p>
          )}
        </div>

        {/* Peeking Mascot seated seamlessly over the white bottom sheet ledge */}
        <div className="relative mt-auto flex w-full flex-col min-h-0">
          <div className="pointer-events-none relative z-30 -mb-[20px] flex justify-center sm:-mb-[23px]">
            {peekingBroken ? (
              <div className="h-24 w-24 rounded-full bg-white/15" />
            ) : (
              <img
                src={MASCOT_IMAGES.peeking}
                alt="Maskot Guru Les mengintip ramah memegang tepi formulir"
                referrerPolicy="no-referrer"
                onError={() => setPeekingBroken(true)}
                className="w-[196px] sm:w-[224px] h-auto object-contain select-none drop-shadow-[0_10px_14px_rgba(102,34,8,0.22)]"
              />
            )}
          </div>

          {/* Rounded white bottom sheet */}
          <div className="animate-sheet-up relative z-20 max-h-[68dvh] overflow-y-auto overscroll-contain rounded-t-[32px] bg-white px-6 pt-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#1C1612] shadow-[0_-12px_36px_-18px_rgba(28,22,18,0.28)]">
            {mode === 'register' && (
              <form onSubmit={handleRegisterStepSubmit} noValidate className="space-y-4">
                {registerStep === 1 && (
                  <div>
                    <label
                      htmlFor="step-name"
                      className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                    >
                      Nama panggilan kamu
                    </label>
                    <input
                      ref={nameRef}
                      id="step-name"
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (error) setError(null);
                      }}
                      maxLength={60}
                      autoComplete="given-name"
                      placeholder="Contoh: Bintang"
                      className={SHEET_INPUT_CLASS}
                    />
                  </div>
                )}

                {registerStep === 2 && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-[#FFF3E6] p-1">
                      {GRADE_PICKER_GROUPS.map((group) => {
                        const active = group.stage === activeStage;
                        return (
                          <button
                            key={group.stage}
                            type="button"
                            onClick={() => setActiveStage(group.stage)}
                            className={`min-h-[38px] rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
                              active
                                ? 'bg-[#1C1612] text-white shadow-xs'
                                : 'text-[#7C6553] hover:text-[#1C1612]'
                            }`}
                          >
                            {group.stage}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {currentGroup.options.map((opt) => {
                        const selected = grade.toLowerCase() === opt.toLowerCase();
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setGrade(opt);
                              if (error) setError(null);
                            }}
                            className={`playful-press flex min-h-[46px] items-center justify-between gap-1.5 rounded-2xl border px-3 text-sm font-bold whitespace-nowrap cursor-pointer ${
                              selected
                                ? 'border-[#F97316] bg-[#FFF4E8] text-[#C2410C]'
                                : 'border-[#EDE0D3] bg-[#FFFDF9] text-[#1C1612] hover:border-[#FDBA74]'
                            }`}
                          >
                            <span className="truncate">{opt}</span>
                            {selected && (
                              <Check className="h-4 w-4 shrink-0 text-[#F97316]" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {registerStep === 3 && (
                  <div>
                    <label
                      htmlFor="step-wa"
                      className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                    >
                      Nomor WhatsApp aktif
                    </label>
                    <input
                      ref={waRef}
                      id="step-wa"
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
                      className={`${SHEET_INPUT_CLASS} tabular-nums`}
                    />
                    <p className="mt-2 text-xs text-[#7C6553]">
                      Dipakai untuk login kembali dan kirim kode reset kalau kamu lupa kata sandi.
                    </p>
                  </div>
                )}

                {registerStep === 4 && (
                  <div>
                    <label
                      htmlFor="step-pw"
                      className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                    >
                      Kata sandi (minimal 6 karakter)
                    </label>
                    <div className="relative">
                      <input
                        ref={pwRef}
                        id="step-pw"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        maxLength={100}
                        placeholder="Buat kata sandi yang mudah diingat"
                        className={`${SHEET_INPUT_CLASS} pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        className="absolute top-1/2 right-1.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#7C6553] hover:text-[#1C1612] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-[#7C6553]">
                      {name.trim()} · {grade} · {formattedWa}
                    </p>
                  </div>
                )}

                {error && (
                  <div
                    className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                    {errorCode === 'WHATSAPP_EXISTS' && (
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="underline cursor-pointer"
                      >
                        Masuk sekarang
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(28,22,18,0.45)] hover:bg-[#2C231D] disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {registerStep < 4
                      ? 'Lanjut'
                      : submitting
                        ? 'Mendaftarkan...'
                        : 'Daftar & Ambil Koin'}
                  </span>
                  {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>

                {registerStep === 1 && (
                  <p className="pt-1 text-center text-xs font-semibold text-[#7C6553]">
                    Sudah punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-bold text-[#EA580C] hover:underline cursor-pointer"
                    >
                      Masuk di sini
                    </button>
                  </p>
                )}
              </form>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                {successNotice && (
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-bold text-[#15803D]"
                    role="status"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{successNotice}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-wa-sheet"
                    className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                  >
                    Nomor WhatsApp
                  </label>
                  <input
                    ref={waRef}
                    id="login-wa-sheet"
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
                    className={`${SHEET_INPUT_CLASS} tabular-nums`}
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="login-pw-sheet"
                      className="text-xs font-bold text-[#7C6553]"
                    >
                      Kata sandi
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-bold text-[#EA580C] hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-pw-sheet"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      maxLength={100}
                      placeholder="Masukkan kata sandi kamu"
                      className={`${SHEET_INPUT_CLASS} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute top-1/2 right-1.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#7C6553] hover:text-[#1C1612] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(28,22,18,0.45)] hover:bg-[#2C231D] disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? 'Masuk...' : 'Masuk'}</span>
                </button>

                <p className="pt-1 text-center text-xs font-semibold text-[#7C6553]">
                  Baru di {appName}?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-bold text-[#EA580C] hover:underline cursor-pointer"
                  >
                    Daftar gratis ({welcomeBonusCoins} koin)
                  </button>
                </p>
              </form>
            )}

            {mode === 'forgot' && resetStep === 1 && (
              <form onSubmit={handleRequestResetOtp} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="forgot-wa-sheet"
                    className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                  >
                    Nomor WhatsApp terdaftar
                  </label>
                  <input
                    id="forgot-wa-sheet"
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
                    className={`${SHEET_INPUT_CLASS} tabular-nums`}
                  />
                  <p className="mt-2 text-xs text-[#7C6553]">
                    Kami akan kirim 6 digit kode verifikasi ke chat WhatsApp kamu.
                  </p>
                </div>

                {error && (
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(28,22,18,0.45)] hover:bg-[#2C231D] disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{submitting ? 'Mengirim...' : 'Kirim Kode ke WA'}</span>
                </button>
              </form>
            )}

            {mode === 'forgot' && resetStep === 2 && (
              <form onSubmit={handleConfirmReset} noValidate className="space-y-4">
                {successNotice && (
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-bold text-[#15803D]"
                    role="status"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{successNotice}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reset-otp-sheet"
                    className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                  >
                    Kode 6 digit dari WA ({formattedWa})
                  </label>
                  <input
                    ref={otpRef}
                    id="reset-otp-sheet"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={resetCode}
                    onChange={(e) => {
                      setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (error) setError(null);
                    }}
                    maxLength={6}
                    placeholder="123456"
                    className={`${SHEET_INPUT_CLASS} font-mono tracking-[0.25em] placeholder:tracking-normal`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="reset-pw-sheet"
                    className="mb-1.5 block text-xs font-bold text-[#7C6553]"
                  >
                    Kata sandi baru (min. 6 karakter)
                  </label>
                  <div className="relative">
                    <input
                      id="reset-pw-sheet"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      maxLength={100}
                      placeholder="Buat kata sandi baru"
                      className={`${SHEET_INPUT_CLASS} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="absolute top-1/2 right-1.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#7C6553] hover:text-[#1C1612] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    className="flex items-center gap-2 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#B91C1C]"
                    role="alert"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(28,22,18,0.45)] hover:bg-[#2C231D] disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}</span>
                </button>

                <button
                  type="button"
                  disabled={submitting || resendCooldown > 0}
                  onClick={() => void handleRequestResetOtp()}
                  className="flex min-h-[38px] w-full items-center justify-center text-xs font-bold text-[#EA580C] hover:underline disabled:text-[#A89A8E] tabular-nums cursor-pointer"
                >
                  {resendCooldown > 0 ? `Kirim ulang (${resendCooldown}d)` : 'Kirim ulang kode WA'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface RegistrationWelcomeViewProps {
  student: StudentProfile;
  illustrationSrc?: string;
  onStartHomework: () => void;
}

export const RegistrationWelcomeView: React.FC<RegistrationWelcomeViewProps> = ({
  student,
  onStartHomework,
}) => {
  const formattedWa = formatWhatsAppDisplay(student.whatsapp);
  const [broken, setBroken] = useState(false);

  return (
    <div className="bolo-celebrate-canvas flex h-[100dvh] w-full flex-col justify-between overflow-y-auto overscroll-contain text-[#1C1612]">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-between px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="text-center">
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#EA580C] tabular-nums">
            <Coins className="h-4 w-4" aria-hidden="true" />
            <span>+{student.coins} Koin Bonus Masuk!</span>
          </div>
          <h1 className="mt-3 font-display text-[2.1rem] leading-[1.12] font-semibold tracking-tight text-[#1C1612]">
            Selamat {student.name}!
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#5C4938]">
            Akun kamu sudah aktif dan siap dipakai buat bikin PR pertamamu.
          </p>
        </div>

        <div className="my-4 flex items-center justify-center">
          {broken ? (
            <div className="flex h-44 w-44 items-center justify-center rounded-full bg-[#FDE8CC]">
              <CheckCircle2 className="h-16 w-16 text-[#EA580C]" aria-hidden="true" />
            </div>
          ) : (
            <img
              src={MASCOT_IMAGES.celebrate}
              alt="Maskot Guru Les bersorak senang menyambut siswa baru"
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
              className="animate-mascot-breathe h-56 w-56 object-contain select-none mascot-shadow-soft sm:h-64 sm:w-64"
            />
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-3xl bg-white/90 p-4 text-left shadow-[0_8px_24px_-12px_rgba(180,83,9,0.16)] ring-1 ring-[#F3DFC8]">
            <p className="text-xs font-extrabold text-[#C2410C]">Penting diingat</p>
            <p className="mt-1 text-sm leading-relaxed text-[#4A3B2E]">
              Inget no WA sama kata sandi kamu ya, buat masuk kembali kalau mau ngerjain PR lagi!
            </p>
            {formattedWa && (
              <p className="mt-2.5 border-t border-[#F4E6D6] pt-2 text-xs font-bold text-[#7C6553] tabular-nums">
                {formattedWa} · {student.gradeLabel}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onStartHomework}
            className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_12px_26px_-10px_rgba(28,22,18,0.45)] hover:bg-[#2C231D] cursor-pointer"
          >
            <span>Bikin PR sekarang</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
