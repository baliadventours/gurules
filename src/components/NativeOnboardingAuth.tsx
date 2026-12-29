import React, { useState } from 'react';
import {
  EducationStage,
  EDUCATION_CATALOG,
  SMK_MAJORS,
  UserProfile,
} from '../types';
import { COIN_CONFIG } from '../config/coinConfig';
import { PWAInstallButton } from '../hooks/usePWAInstall';
import { signInWithFirebaseGooglePopup, syncUserToFirestore } from '../firebase';
import {
  Sparkles,
  Mail,
  Phone,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';

interface NativeOnboardingAuthProps {
  existingUser?: UserProfile | null;
  onContinueExistingUser?: () => void;
  onSwitchAccount?: () => void;
  initialShowSplash?: boolean;
  onAuthenticated: (user: UserProfile, isNewUser: boolean) => void;
}

type AuthTab = 'instant' | 'whatsapp' | 'email';

const STAGE_OPTIONS: { id: EducationStage; label: string; desc: string }[] = [
  { id: 'SMP', label: 'SMP', desc: 'Kelas 7–9' },
  { id: 'SMA', label: 'SMA', desc: 'Kelas 10–12' },
  { id: 'SMK', label: 'SMK', desc: 'Kejuruan' },
  { id: 'SD', label: 'SD', desc: 'Kelas 1–6' },
];

export const NativeOnboardingAuth: React.FC<NativeOnboardingAuthProps> = ({
  existingUser,
  onContinueExistingUser,
  onSwitchAccount,
  initialShowSplash = true,
  onAuthenticated,
}) => {
  const [showSplash, setShowSplash] = useState<boolean>(initialShowSplash);

  // Onboarding Jenjang, Kelas, Jurusan SMK & Persetujuan Wali
  const [selectedStage, setSelectedStage] = useState<EducationStage>('SMP');
  const [selectedGrade, setSelectedGrade] = useState<string>(
    EDUCATION_CATALOG.SMP.grades[1] // Default SMP Kelas 8
  );
  const [selectedSmkMajor, setSelectedSmkMajor] = useState<string>(SMK_MAJORS[0]);
  const [guardianApproved, setGuardianApproved] = useState<boolean>(true);

  const [authTab, setAuthTab] = useState<AuthTab>('instant');
  const [studentName, setStudentName] = useState<string>('');

  // Email Auth State
  const [emailAddress, setEmailAddress] = useState('');
  const [emailPassword, setEmailPassword] = useState('');

  // WhatsApp Auth State
  const [phoneInput, setPhoneInput] = useState('081234567890');
  const [otpSent, setOtpSent] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [simulatedOtpCode, setSimulatedOtpCode] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectStage = (stage: EducationStage) => {
    setSelectedStage(stage);
    setSelectedGrade(EDUCATION_CATALOG[stage].grades[0]);
  };

  const completeWithProfile = (loggedUser: UserProfile, isNew: boolean) => {
    syncUserToFirestore({
      bantuprId: loggedUser.bantuprId,
      displayName: loggedUser.name,
      educationStage: loggedUser.educationStage,
      educationGrade: loggedUser.educationGrade,
      coins: loggedUser.coins,
      isVip: loggedUser.isVip,
    }).catch(() => {});
    onAuthenticated(loggedUser, isNew);
  };

  const handleQuickLogin = async (email: string, name: string, uid?: string) => {
    if (!guardianApproved) {
      setErrorMsg('Mohon centang konfirmasi persetujuan orang tua/wali & privasi terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name,
          uid,
          educationStage: selectedStage,
          educationGrade: selectedGrade,
          smkMajor: selectedStage === 'SMK' ? selectedSmkMajor : '',
          guardianStatus: 'approved',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal masuk.');
      } else if (data.user) {
        completeWithProfile(data.user, Boolean(data.isNewUser));
      }
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGooglePopup = async () => {
    if (!guardianApproved) {
      setErrorMsg('Mohon centang konfirmasi persetujuan orang tua/wali & privasi terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    try {
      const fbUser = await signInWithFirebaseGooglePopup();
      if (fbUser.email) {
        await handleQuickLogin(
          fbUser.email,
          fbUser.displayName || fbUser.email.split('@')[0],
          fbUser.uid
        );
        return;
      }
    } catch {
      const cleanName = studentName.trim() || `Siswa ${selectedStage}`;
      const cleanEmail = `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '')}@belajar.id`;
      await handleQuickLogin(cleanEmail, cleanName);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianApproved) {
      setErrorMsg('Mohon centang konfirmasi persetujuan orang tua/wali & privasi terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: studentName.trim() || emailAddress.split('@')[0],
          email: emailAddress,
          password: emailPassword,
          educationStage: selectedStage,
          educationGrade: selectedGrade,
          smkMajor: selectedStage === 'SMK' ? selectedSmkMajor : '',
          guardianStatus: 'approved',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal masuk.');
      } else if (data.user) {
        completeWithProfile(data.user, Boolean(data.isNewUser));
      }
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendWaOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengirim OTP.');
      } else {
        setOtpSent(true);
        if (data.simulatedOtp) {
          setSimulatedOtpCode(data.simulatedOtp);
          setOtpInput(data.simulatedOtp);
        }
      }
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyWaOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianApproved) {
      setErrorMsg('Mohon centang konfirmasi persetujuan orang tua/wali & privasi terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phoneInput,
          otp: otpInput,
          name: studentName.trim() || `Siswa ${selectedStage}`,
          educationStage: selectedStage,
          educationGrade: selectedGrade,
          smkMajor: selectedStage === 'SMK' ? selectedSmkMajor : '',
          guardianStatus: 'approved',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Kode OTP salah.');
      } else if (data.user) {
        completeWithProfile(data.user, Boolean(data.isNewUser));
      }
    } catch {
      setErrorMsg('Gagal memverifikasi OTP.');
    } finally {
      setIsLoading(false);
    }
  };

  // ============================================================================
  // SCREEN 1: STUDY BUDDY SPLASH SCREEN (Sesuai konsep desain IMG_6228)
  // ============================================================================
  if (showSplash) {
    return (
      <div className="min-h-screen bg-[#EEF3F0] flex items-center justify-center p-0 sm:p-6">
        <div className="w-full max-w-[430px] sm:max-w-md min-h-screen sm:min-h-[820px] bg-white sm:rounded-[44px] sm:shadow-[0_24px_60px_rgba(15,23,42,0.08)] sm:border sm:border-slate-200/80 overflow-hidden flex flex-col justify-between relative">
          {/* Top Mint Grid Hero Area */}
          <div className="study-mint-grid pt-8 pb-6 px-6 flex flex-col items-center relative">
            <div className="w-full flex items-center justify-between mb-6">
              <span className="text-xs font-semibold text-slate-500">PR Pintar v1.0</span>
              <span className="text-lg font-extrabold tracking-tight text-slate-950 font-display">
                PR Pintar
              </span>
              <PWAInstallButton compact={true} />
            </div>

            {/* 3 Overlapping Student Study Cards + Connector Bracket */}
            <div className="relative w-full max-w-[330px] pt-2 pb-10 flex flex-col items-center">
              <div className="grid grid-cols-3 items-center w-full gap-2 relative z-10">
                {/* Left Student Card */}
                <div className="h-32 rounded-[22px] bg-gradient-to-b from-[#D8E8E4] to-[#B7D3CD] border-2 border-white shadow-md overflow-hidden flex flex-col items-center justify-end p-2 -rotate-3 translate-y-2">
                  <svg viewBox="0 0 100 100" className="w-20 h-20">
                    <circle cx="50" cy="36" r="18" fill="#F2C6A0" />
                    <path d="M30 34 C30 16, 70 16, 70 34 C72 48, 68 56, 66 60 L34 60 C32 56, 28 48, 30 34 Z" fill="#1E293B" />
                    <circle cx="50" cy="38" r="15" fill="#F5CBA7" />
                    <path d="M24 96 C24 72, 76 72, 76 96 Z" fill="#3B82F6" />
                    <rect x="35" y="76" width="30" height="18" rx="3" fill="#FFFFFF" />
                  </svg>
                  <span className="text-[10px] font-bold text-slate-800 bg-white/85 px-2 py-0.5 rounded-full">
                    SMP
                  </span>
                </div>

                {/* Center Featured Student Card */}
                <div className="h-40 -mx-3 z-20 rounded-[26px] bg-gradient-to-b from-[#F5E6D3] to-[#E2C6A8] border-4 border-white shadow-xl overflow-hidden flex flex-col items-center justify-end p-2.5">
                  <svg viewBox="0 0 120 120" className="w-28 h-28">
                    <path d="M34 40 C34 18, 86 18, 86 40 Z" fill="#0F172A" />
                    <circle cx="60" cy="46" r="20" fill="#E8B48A" />
                    <rect x="44" y="41" width="13" height="9" rx="3" fill="none" stroke="#0F172A" strokeWidth="2.2" />
                    <rect x="63" y="41" width="13" height="9" rx="3" fill="none" stroke="#0F172A" strokeWidth="2.2" />
                    <line x1="57" y1="45" x2="63" y2="45" stroke="#0F172A" strokeWidth="2.2" />
                    <path d="M26 115 C26 84, 94 84, 94 115 Z" fill="#FFFFFF" />
                    <path d="M46 95 L60 72 L74 95" fill="#D99B72" />
                  </svg>
                  <span className="text-[10px] font-extrabold text-slate-900 bg-white/90 px-2.5 py-0.5 rounded-full shadow-2xs">
                    SMA & SMK
                  </span>
                </div>

                {/* Right Student Card */}
                <div className="h-32 rounded-[22px] bg-gradient-to-b from-[#F9E3C9] to-[#E8C59E] border-2 border-white shadow-md overflow-hidden flex flex-col items-center justify-end p-2 rotate-3 translate-y-2">
                  <svg viewBox="0 0 100 100" className="w-20 h-20">
                    <path d="M28 38 C28 16, 72 16, 72 38 L76 68 L24 68 Z" fill="#0F172A" />
                    <circle cx="50" cy="40" r="15" fill="#F3C6A2" />
                    <path d="M24 96 C24 72, 76 72, 76 96 Z" fill="#65A30D" />
                    <rect x="34" y="78" width="32" height="16" rx="3" fill="#1E293B" />
                  </svg>
                  <span className="text-[10px] font-bold text-slate-800 bg-white/85 px-2 py-0.5 rounded-full">
                    Kuis AI
                  </span>
                </div>
              </div>

              {/* Subtle Curved Connector Lines under Left & Right Cards */}
              <svg
                viewBox="0 0 260 54"
                className="w-60 h-12 -mt-2 text-slate-300"
                fill="none"
              >
                <path
                  d="M 28 4 Q 28 42 94 42"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <path
                  d="M 232 4 Q 232 42 166 42"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>

              {/* Center Glossy Lime-Green Squircle AI Orb */}
              <div className="-mt-9 z-30 w-20 h-20 rounded-[26px] study-green-orb border-2 border-white flex items-center justify-center">
                <Sparkles className="w-9 h-9 text-slate-950 stroke-[2.2]" />
              </div>

              {/* Audio / AI Pulse Bars */}
              <div className="flex items-center gap-1 mt-4">
                <span className="w-0.5 h-2.5 bg-slate-400 rounded-full" />
                <span className="w-0.5 h-4 bg-slate-900 rounded-full" />
                <span className="w-0.5 h-2.5 bg-slate-400 rounded-full" />
              </div>
            </div>
          </div>

          {/* Center Value Proposition Copy (Concise & Visual-First) */}
          <div className="px-7 text-center space-y-2 my-auto py-3">
            <h1
              className="text-3xl sm:text-[34px] font-extrabold tracking-tight text-slate-950 leading-[1.12] font-display"
              style={{ textWrap: 'balance' }}
            >
              Teman Belajar AI Pribadimu
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-[260px] mx-auto">
              Foto soal PR, pahami langkahnya, dan siap ujian dalam hitungan detik.
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#EAF7DF] text-xs font-extrabold text-slate-900">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
                <span>Bonus +{COIN_CONFIG.INITIAL_BONUS_COINS} Koin Gratis</span>
              </span>
            </div>
          </div>

          {/* Bottom Pill Action Buttons (Get Started & Sign In) */}
          <div className="px-6 pb-8 pt-2 space-y-2.5">
            {existingUser && onContinueExistingUser ? (
              <>
                <button
                  type="button"
                  onClick={onContinueExistingUser}
                  className="w-full min-h-[54px] rounded-full study-green-btn font-extrabold text-base flex items-center justify-center gap-2 transition-transform active:scale-[0.99] cursor-pointer"
                >
                  <span>Lanjut Belajar ({existingUser.name})</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onSwitchAccount) onSwitchAccount();
                    setShowSplash(false);
                  }}
                  className="w-full min-h-[50px] rounded-full bg-[#EFEFEF] hover:bg-[#E5E7EB] text-slate-900 font-semibold text-sm flex items-center justify-center transition-colors cursor-pointer"
                >
                  Ganti Akun
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('instant');
                    setShowSplash(false);
                  }}
                  className="w-full min-h-[54px] rounded-full study-green-btn font-extrabold text-base flex items-center justify-center gap-2 transition-transform active:scale-[0.99] cursor-pointer"
                >
                  <span>Mulai Belajar</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('email');
                    setShowSplash(false);
                  }}
                  className="w-full min-h-[50px] rounded-full bg-[#EFEFEF] hover:bg-[#E5E7EB] text-slate-900 font-semibold text-sm flex items-center justify-center transition-colors cursor-pointer"
                >
                  Sudah Punya Akun? Masuk
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // SCREEN 1B: ONBOARDING RINGKAS (Pilih Jenjang -> Langsung Masuk)
  // ============================================================================
  return (
    <div className="min-h-screen bg-[#EEF3F0] text-slate-950 flex items-center justify-center p-0 sm:p-6">
      <div className="w-full max-w-[430px] min-h-screen sm:min-h-0 bg-white sm:rounded-[40px] sm:shadow-[0_24px_60px_rgba(15,23,42,0.08)] sm:border sm:border-slate-200/80 overflow-hidden">
        {/* Top Mint Header */}
        <div className="study-mint-grid px-6 pt-6 pb-5 border-b border-emerald-100/80">
          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => setShowSplash(true)}
              className="w-10 h-10 rounded-full bg-white shadow-xs border border-slate-200/80 flex items-center justify-center text-slate-800 hover:bg-slate-50 cursor-pointer"
              aria-label="Kembali"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="px-3.5 py-1 rounded-full bg-white/90 border border-slate-200/80 text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <span>🎁 +{COIN_CONFIG.INITIAL_BONUS_COINS} Koin Gratis</span>
            </div>
            <div className="w-10" />
          </div>

          <h2 className="text-2xl font-extrabold text-slate-950 font-display tracking-tight">
            Pilih Kelasmu
          </h2>
        </div>

        <div className="p-6 space-y-5">
          {/* 1. PILIH JENJANG VISUAL BESAR */}
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2">
              {STAGE_OPTIONS.map((item) => {
                const isSelected = selectedStage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectStage(item.id)}
                    className={`min-h-[68px] p-2 rounded-[22px] transition-all flex flex-col items-center justify-center cursor-pointer border-2 ${
                      isSelected
                        ? 'bg-[#DCE5B7] border-slate-950 text-slate-950 shadow-xs'
                        : 'bg-[#F4F5F6] border-transparent text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    <span className="text-base font-extrabold font-display">{item.label}</span>
                    <span className="text-[10px] font-semibold text-slate-600">{item.desc}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={selectedGrade}
                onChange={(e) => setSelectedGrade(e.target.value)}
                aria-label="Pilih Kelas"
                className="w-full min-h-[46px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] text-xs font-extrabold text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-500"
              >
                {EDUCATION_CATALOG[selectedStage].grades.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>

              {selectedStage === 'SMK' && (
                <select
                  value={selectedSmkMajor}
                  onChange={(e) => setSelectedSmkMajor(e.target.value)}
                  aria-label="Pilih Jurusan SMK"
                  className="w-full min-h-[46px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] text-xs font-extrabold text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-500"
                >
                  {SMK_MAJORS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* 2. METODE MASUK SINGKAT */}
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5 bg-[#F4F5F6] p-1 rounded-full">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('instant');
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] rounded-full text-xs font-bold transition-all cursor-pointer ${
                  authTab === 'instant'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Cepat / Google
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('whatsapp');
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] rounded-full text-xs font-bold transition-all cursor-pointer ${
                  authTab === 'whatsapp'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('email');
                  setErrorMsg(null);
                }}
                className={`min-h-[38px] rounded-full text-xs font-bold transition-all cursor-pointer ${
                  authTab === 'email'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Email
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                {errorMsg}
              </div>
            )}

            {/* Persetujuan Wali 1 Baris Ringkas */}
            <label className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-[#F4FBF6] border border-[#CBEAD1] cursor-pointer">
              <input
                type="checkbox"
                checked={guardianApproved}
                onChange={(e) => setGuardianApproved(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600 cursor-pointer shrink-0"
              />
              <span className="text-[11px] font-semibold text-slate-700">
                Disetujui orang tua/wali &amp; aman untuk pelajar
              </span>
            </label>

            {authTab === 'instant' && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder={`Nama panggilanmu (Contoh: Budi)`}
                  className="w-full min-h-[46px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] text-sm font-bold text-slate-950 focus:outline-none focus:bg-white focus:border-emerald-500"
                />

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    const cleanName = studentName.trim() || `Siswa ${selectedStage}`;
                    const cleanEmail = `${cleanName
                      .toLowerCase()
                      .replace(/[^a-z0-9]/g, '')}_${selectedStage.toLowerCase()}@prpintar.id`;
                    handleQuickLogin(cleanEmail, cleanName);
                  }}
                  className="w-full min-h-[54px] px-5 py-3 rounded-full study-green-btn font-extrabold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.99] cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isLoading
                      ? 'Menyiapkan...'
                      : `Masuk & Ambil +${COIN_CONFIG.INITIAL_BONUS_COINS} Koin`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleGooglePopup}
                  className="w-full min-h-[46px] px-4 py-2 rounded-full bg-[#EFEFEF] hover:bg-[#E5E7EB] text-slate-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Masuk dengan Google</span>
                </button>
              </div>
            )}

            {authTab === 'whatsapp' && (
              <div className="space-y-2.5">
                {!otpSent ? (
                  <form onSubmit={handleSendWaOtp} className="space-y-2.5">
                    <input
                      type="tel"
                      required
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="Nomor WhatsApp (0812...)"
                      className="w-full min-h-[46px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] font-mono text-sm font-bold"
                    />
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full min-h-[52px] rounded-full study-green-btn font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                      <span>{isLoading ? 'Mengirim...' : 'Kirim Kode OTP'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyWaOtp} className="space-y-2.5">
                    {simulatedOtpCode && (
                      <div className="p-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex items-center justify-between">
                        <span>Kode OTP Demo:</span>
                        <span className="font-mono text-sm font-extrabold">{simulatedOtpCode}</span>
                      </div>
                    )}
                    <input
                      type="text"
                      maxLength={4}
                      required
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                      placeholder="4 Digit OTP"
                      className="w-full min-h-[46px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] font-mono text-center text-lg font-extrabold tracking-widest"
                    />
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full min-h-[52px] rounded-full study-green-btn font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verifikasi &amp; Mulai</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {authTab === 'email' && (
              <form onSubmit={handleEmailSubmit} className="space-y-2.5">
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Nama Panggilan"
                  className="w-full min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] text-xs font-bold"
                />
                <input
                  type="email"
                  required
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  placeholder="Email (siswa@sekolah.id)"
                  className="w-full min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] text-xs font-bold"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  placeholder="Kata Sandi"
                  className="w-full min-h-[44px] px-4 py-2 rounded-2xl border border-slate-200 bg-[#F4F5F6] text-xs font-bold"
                />
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[52px] rounded-full study-green-btn font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                  <span>{isLoading ? 'Memproses...' : 'Masuk'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
