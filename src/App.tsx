import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Atom,
  BookOpen,
  Calculator,
  Camera,
  Code2,
  Coins,
  FlaskConical,
  Globe2,
  ImagePlus,
  Landmark,
  Languages,
  Leaf,
  Scale,
  Sun,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import playfulSkyHero from './assets/images/playful_sky_hero_1798553308253.jpg';
import playfulSolvingClouds from './assets/images/playful_solving_clouds_1798553308884.jpg';
import { BottomDock, type DockTab } from './components/BottomDock.tsx';
import { CameraCaptureModal, readAndCompressFile } from './components/CameraCaptureModal.tsx';
import { CoinShopView } from './components/CoinShopView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { SolutionCard } from './components/SolutionCard.tsx';
import { SOLVE_COST_COINS, WELCOME_BONUS_COINS } from './shared/coins.ts';
import { QUICK_GRADE_PRESETS, resolveCurriculum } from './shared/curriculum.ts';
import type {
  CoinTransaction,
  HomeworkInputMode,
  HomeworkSession,
  PaymentMethodId,
  StudentProfile,
  SubjectOption,
} from './shared/types.ts';

type ActiveView = 'work' | 'history' | 'coins';
type WorkStep = 'subject' | 'input' | 'processing' | 'result';

interface SubjectStyle {
  icon: React.ReactNode;
  tint: string;
}

function getSubjectVisual(subjectId: string): SubjectStyle {
  const cls = 'h-5 w-5 shrink-0';
  switch (subjectId) {
    case 'matematika':
      return { icon: <Calculator className={`${cls} text-[#1D4ED8]`} />, tint: 'bg-[#E8F2FF]' };
    case 'fisika':
      return { icon: <Atom className={`${cls} text-[#0369A1]`} />, tint: 'bg-[#E0F2FE]' };
    case 'kimia':
      return { icon: <FlaskConical className={`${cls} text-[#7C3AED]`} />, tint: 'bg-[#F3E8FF]' };
    case 'biologi':
    case 'ipa':
    case 'ipas':
      return { icon: <Leaf className={`${cls} text-[#15803D]`} />, tint: 'bg-[#DCFCE7]' };
    case 'bindo':
      return { icon: <BookOpen className={`${cls} text-[#B45309]`} />, tint: 'bg-[#FEF3C7]' };
    case 'bing':
      return { icon: <Languages className={`${cls} text-[#BE185D]`} />, tint: 'bg-[#FCE7F3]' };
    case 'ips':
    case 'geografi':
      return { icon: <Globe2 className={`${cls} text-[#0F766E]`} />, tint: 'bg-[#CCFBF1]' };
    case 'sejarah':
      return { icon: <Landmark className={`${cls} text-[#9A3412]`} />, tint: 'bg-[#FFEDD5]' };
    case 'ekonomi':
      return { icon: <TrendingUp className={`${cls} text-[#047857]`} />, tint: 'bg-[#D1FAE5]' };
    case 'informatika':
      return { icon: <Code2 className={`${cls} text-[#4338CA]`} />, tint: 'bg-[#E0E7FF]' };
    case 'ppkn':
      return { icon: <Scale className={`${cls} text-[#B91C1C]`} />, tint: 'bg-[#FEE2E2]' };
    case 'produktif_smk':
      return { icon: <Wrench className={`${cls} text-[#334155]`} />, tint: 'bg-[#E2E8F0]' };
    default:
      return { icon: <BookOpen className={`${cls} text-[#1D4ED8]`} />, tint: 'bg-[#E8F2FF]' };
  }
}

class ApiError extends Error {
  status: number;
  code?: string;
  coins?: number;
  constructor(message: string, status: number, code?: string, coins?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.coins = coins;
  }
}

async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : 'Waduh, koneksinya lagi agak ngadat. Coba sebentar lagi ya!';
    throw new ApiError(
      message,
      res.status,
      typeof payload?.code === 'string' ? payload.code : undefined,
      typeof payload?.coins === 'number' ? payload.coins : undefined
    );
  }
  return payload as T;
}

const IllustrationFrame: React.FC<{
  src: string;
  alt: string;
  fallbackLabel: string;
  className?: string;
}> = ({ src, alt, fallbackLabel, className = '' }) => {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <div
        className={`flex aspect-[4/3] w-full flex-col items-center justify-center rounded-[28px] bg-[#EAF3FF] px-6 text-center text-[#1D4ED8] ${className}`}
      >
        <Sun className="h-10 w-10 text-[#F59E0B]" aria-hidden="true" />
        <p className="mt-3 font-display text-lg font-bold">{fallbackLabel}</p>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-[28px] bg-[#EAF3FF] shadow-[0_12px_32px_-12px_rgba(37,99,235,0.18)] ring-1 ring-[#D9E8F7] ${className}`}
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

export function App() {
  const [booting, setBooting] = useState(true);
  const [student, setStudent] = useState<StudentProfile | null>(null);

  // Onboarding form
  const [regName, setRegName] = useState('');
  const [regGrade, setRegGrade] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Navigation & workflow state
  const [activeView, setActiveView] = useState<ActiveView>('work');
  const [workStep, setWorkStep] = useState<WorkStep>('subject');
  const [selectedSubject, setSelectedSubject] = useState<SubjectOption | null>(null);

  // Input step state
  const [inputMode, setInputMode] = useState<HomeworkInputMode>('text');
  const [questionText, setQuestionText] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Active solve & result state
  const [currentSession, setCurrentSession] = useState<HomeworkSession | null>(null);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [needsCoins, setNeedsCoins] = useState(false);
  const [openedFromHistory, setOpenedFromHistory] = useState(false);

  // History state
  const [historySessions, setHistorySessions] = useState<HomeworkSession[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Coin wallet state
  const [coinTx, setCoinTx] = useState<CoinTransaction[]>([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'sandbox-preview' | 'gateway'>('sandbox-preview');

  // Profile modal
  const [profileOpen, setProfileOpen] = useState(false);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const data = await apiRequest<{ items: HomeworkSession[] }>('/api/homework/history');
      setHistorySessions(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : 'Gagal memuat riwayat PR kamu.'
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadWallet = useCallback(async () => {
    setWalletLoading(true);
    try {
      const data = await apiRequest<{
        coins: number;
        transactions: CoinTransaction[];
        paymentMode: 'sandbox-preview' | 'gateway';
      }>('/api/coins/wallet');
      setCoinTx(Array.isArray(data.transactions) ? data.transactions : []);
      if (data.paymentMode) setPaymentMode(data.paymentMode);
      if (typeof data.coins === 'number') {
        setStudent((prev) => (prev ? { ...prev, coins: data.coins } : prev));
      }
    } catch {
      // Wallet refresh failed softly
    } finally {
      setWalletLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const data = await apiRequest<{ student: StudentProfile | null }>('/api/student/me');
        if (active && data.student) {
          setStudent(data.student);
        }
      } catch {
        // Show conversational onboarding
      } finally {
        if (active) setBooting(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const gradePreview = regGrade.trim() ? resolveCurriculum(regGrade) : null;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    if (regName.trim().length < 2) {
      setRegError('Kenalan dulu yuk — isi namamu minimal 2 huruf!');
      return;
    }
    if (!regGrade.trim()) {
      setRegError('Kasih tahu kamu kelas berapa biar mapelnya pas!');
      return;
    }
    setRegSubmitting(true);
    try {
      const data = await apiRequest<{ student: StudentProfile }>('/api/student/register', {
        method: 'POST',
        body: JSON.stringify({ name: regName.trim(), grade: regGrade.trim() }),
      });
      setStudent(data.student);
      setActiveView('work');
      setWorkStep('subject');
      setSelectedSubject(null);
      setQuestionText('');
      setImageDataUrl(null);
      setCurrentSession(null);
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Gagal menyimpan profil kamu.');
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleSaveProfile = async (name: string, grade: string) => {
    const data = await apiRequest<{ student: StudentProfile }>('/api/student/me', {
      method: 'PATCH',
      body: JSON.stringify({ name, grade }),
    });
    setStudent(data.student);
    if (
      selectedSubject &&
      !data.student.subjects.some((s) => s.id === selectedSubject.id)
    ) {
      setSelectedSubject(null);
      if (workStep === 'input') setWorkStep('subject');
    }
  };

  const handleLogout = async () => {
    await apiRequest('/api/student/logout', { method: 'POST' }).catch(() => {});
    setStudent(null);
    setRegName('');
    setRegGrade('');
    setActiveView('work');
    setWorkStep('subject');
    setSelectedSubject(null);
    setQuestionText('');
    setImageDataUrl(null);
    setCurrentSession(null);
    setHistorySessions([]);
    setCoinTx([]);
    setOpenedFromHistory(false);
  };

  const handlePickSubject = (subject: SubjectOption) => {
    setSelectedSubject(subject);
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);
    setOpenedFromHistory(false);
    setWorkStep('input');
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setInputError(null);
    try {
      const compressed = await readAndCompressFile(file);
      setImageDataUrl(compressed);
      setInputMode('upload');
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Gagal membaca file foto.');
    }
  };

  const handleSolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !selectedSubject) return;
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);

    const trimmedText = questionText.trim();
    if (!trimmedText && !imageDataUrl) {
      setInputError('Foto soalnya, upload gambar, atau ketik dulu di sini ya!');
      return;
    }

    if (student.coins < SOLVE_COST_COINS) {
      setNeedsCoins(true);
      setSolveError(
        `Koin kamu tinggal ${student.coins} nih (butuh ${SOLVE_COST_COINS} Koin). Isi koin dulu bentar yuk!`
      );
      return;
    }

    const effectiveMode: HomeworkInputMode = imageDataUrl
      ? inputMode === 'camera'
        ? 'camera'
        : 'upload'
      : 'text';

    setWorkStep('processing');
    setOpenedFromHistory(false);

    try {
      const data = await apiRequest<{ session: HomeworkSession; coins?: number }>(
        '/api/homework/solve',
        {
          method: 'POST',
          body: JSON.stringify({
            subject: selectedSubject.name,
            inputMode: effectiveMode,
            questionText: trimmedText,
            imageDataUrl: imageDataUrl ?? undefined,
          }),
        }
      );
      setCurrentSession(data.session);
      if (typeof data.coins === 'number') {
        setStudent((prev) => (prev ? { ...prev, coins: data.coins! } : prev));
      }
      setHistorySessions((prev) => [
        data.session,
        ...prev.filter((item) => item.id !== data.session.id),
      ]);
      setWorkStep('result');
    } catch (err) {
      if (err instanceof ApiError) {
        if (typeof err.coins === 'number') {
          setStudent((prev) => (prev ? { ...prev, coins: err.coins! } : prev));
        }
        if (err.code === 'INSUFFICIENT_COINS' || err.status === 402) {
          setNeedsCoins(true);
        }
      }
      setSolveError(
        err instanceof Error
          ? err.message
          : 'Waduh, gagal ngerjain soal. Tenang, koinmu aman kok — coba kirim ulang ya!'
      );
      setWorkStep('input');
    }
  };

  const handleFollowUp = async (sessionId: string, question: string) => {
    const data = await apiRequest<{ followUps: HomeworkSession['followUps'] }>(
      `/api/homework/${encodeURIComponent(sessionId)}/followup`,
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    );
    const updatedFollowUps = Array.isArray(data.followUps) ? data.followUps : [];
    const now = new Date().toISOString();
    setCurrentSession((prev) =>
      prev && prev.id === sessionId
        ? { ...prev, followUps: updatedFollowUps, updatedAt: now }
        : prev
    );
    setHistorySessions((prev) =>
      prev.map((item) =>
        item.id === sessionId
          ? { ...item, followUps: updatedFollowUps, updatedAt: now }
          : item
      )
    );
  };

  const handleDeleteSession = async (sessionId: string) => {
    await apiRequest(`/api/homework/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
    setHistorySessions((prev) => prev.filter((item) => item.id !== sessionId));
    if (currentSession?.id === sessionId) {
      setCurrentSession(null);
      setWorkStep('subject');
    }
  };

  const handleBuyPackage = async (packageId: string, method: PaymentMethodId) => {
    const data = await apiRequest<{
      coins: number;
      transaction: CoinTransaction;
    }>('/api/coins/topup', {
      method: 'POST',
      body: JSON.stringify({ packageId, paymentMethod: method }),
    });
    setStudent((prev) => (prev ? { ...prev, coins: data.coins } : prev));
    if (data.transaction) {
      setCoinTx((prev) => [data.transaction, ...prev]);
    }
    setNeedsCoins(false);
    setSolveError(null);
  };

  const openHistoryTab = () => {
    setActiveView('history');
    loadHistory();
  };

  const openCoinsTab = () => {
    setActiveView('coins');
    loadWallet();
  };

  const startFreshHomework = () => {
    setActiveView('work');
    setWorkStep('subject');
    setSelectedSubject(null);
    setQuestionText('');
    setImageDataUrl(null);
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);
    setOpenedFromHistory(false);
  };

  const triggerQuickCamera = () => {
    if (!student) return;
    setActiveView('work');
    setInputError(null);
    setSolveError(null);
    setOpenedFromHistory(false);
    if (!selectedSubject && student.subjects.length > 0) {
      setSelectedSubject(student.subjects[0]);
    }
    setWorkStep('input');
    setInputMode('camera');
    setCameraOpen(true);
  };

  const dockActiveTab: DockTab = profileOpen
    ? 'profile'
    : activeView === 'history'
      ? 'history'
      : activeView === 'coins'
        ? 'coins'
        : 'work';

  return (
    <div className="sky-daylight-canvas flex min-h-[100dvh] flex-col text-[#17253B]">
      {/* Compact 3-zone top bar (non-sticky on mobile so total sticky height stays < 8% via BottomDock) */}
      <header className="relative z-30 border-b border-[#DCE9F7]/80 bg-[#F4F9FF]/85 backdrop-blur-md md:sticky md:top-0">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single-line playful wordmark */}
          <button
            type="button"
            onClick={() => {
              if (student) startFreshHomework();
            }}
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-sm">
              <Sun className="h-4 w-4 text-[#FDE047]" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#17253B]">
              PR Pintar
            </span>
          </button>

          {/* Zone 2: Clean desktop text navigation links */}
          {student ? (
            <nav
              aria-label="Navigasi desktop"
              className="hidden items-center gap-6 text-sm font-bold text-[#526581] md:flex"
            >
              <button
                type="button"
                onClick={() => setActiveView('work')}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'work'
                    ? 'text-[#1D4ED8] underline decoration-2 underline-offset-8'
                    : 'hover:text-[#17253B]'
                }`}
              >
                Belajar
              </button>
              <button
                type="button"
                onClick={openHistoryTab}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'history'
                    ? 'text-[#1D4ED8] underline decoration-2 underline-offset-8'
                    : 'hover:text-[#17253B]'
                }`}
              >
                Riwayat
              </button>
              <button
                type="button"
                onClick={openCoinsTab}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  activeView === 'coins'
                    ? 'text-[#B45309] underline decoration-2 underline-offset-8'
                    : 'hover:text-[#17253B]'
                }`}
              >
                Beli Koin
              </button>
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="transition-colors hover:text-[#17253B] whitespace-nowrap shrink-0"
              >
                Profil
              </button>
            </nav>
          ) : (
            <div className="hidden md:block" />
          )}

          {/* Zone 3: Single primary contextual button */}
          {student ? (
            <button
              type="button"
              onClick={openCoinsTab}
              className="playful-press inline-flex min-h-[38px] items-center gap-1.5 rounded-2xl bg-[#FEF3C7] px-3.5 py-1.5 text-sm font-bold text-[#92400E] ring-1 ring-[#FDE68A] hover:bg-[#FDE68A] whitespace-nowrap shrink-0"
              title="Lihat & isi koin kamu"
            >
              <Coins className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              <span className="tabular-nums">{student.coins} Koin</span>
            </button>
          ) : (
            <span className="text-xs font-bold text-[#526581] whitespace-nowrap shrink-0">
              +{WELCOME_BONUS_COINS} Koin Gratis
            </span>
          )}
        </div>
      </header>

      {/* Main canvas */}
      <main
        className={`mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-12 ${
          student ? 'pb-28' : 'pb-12'
        }`}
      >
        {booting ? (
          <div className="mx-auto max-w-md text-center">
            <p className="font-display text-base font-semibold text-[#526581]">
              Bentar ya, lagi nyiapin meja belajarmu...
            </p>
          </div>
        ) : !student ? (
          /* Onboarding conversational greeting */
          <section className="animate-calm-enter space-y-10">
            <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
              <div className="flex flex-col justify-center lg:col-span-7">
                <p className="text-sm font-bold text-[#2563EB]">
                  Teman belajar santai · Sesuai Kurikulum Merdeka
                </p>

                <form onSubmit={handleRegister} className="mt-3 space-y-7">
                  <h1 className="font-display text-3xl font-bold leading-[1.35] tracking-tight text-[#17253B] sm:text-4xl lg:text-[2.7rem]">
                    Hai! Siapa nama kamu?{' '}
                    <label htmlFor="onboarding-name" className="sr-only">
                      Nama kamu
                    </label>
                    <input
                      id="onboarding-name"
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      maxLength={60}
                      autoComplete="given-name"
                      placeholder="Didi"
                      className="inline-underline-input mx-1 inline-block w-40 max-w-full align-baseline font-display text-3xl font-bold sm:w-52 sm:text-4xl"
                    />
                    <br className="hidden sm:block" /> kamu kelas berapa?{' '}
                    <label htmlFor="onboarding-grade" className="sr-only">
                      Kelas kamu
                    </label>
                    <input
                      id="onboarding-grade"
                      type="text"
                      value={regGrade}
                      onChange={(e) => setRegGrade(e.target.value)}
                      maxLength={60}
                      placeholder="8 SMP"
                      className="inline-underline-input mx-1 inline-block w-40 max-w-full align-baseline font-display text-3xl font-bold sm:w-52 sm:text-4xl"
                    />
                  </h1>

                  <p className="max-w-xl text-base leading-relaxed text-[#475569]">
                    Nggak usah ribet daftar panjang! Cukup tulis nama &amp; kelasmu, mapelnya langsung nyesuain otomatis — plus langsung dapet{' '}
                    <strong className="font-bold text-[#B45309]">
                      {WELCOME_BONUS_COINS} Koin Gratis
                    </strong>{' '}
                    buat cobain 5 soal pertama!
                  </p>

                  {/* Quick grade presets */}
                  <div>
                    <p className="mb-2.5 text-xs font-bold text-[#526581]">
                      Atau tap cepat kelas kamu di sini:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_GRADE_PRESETS.map((preset) => {
                        const active =
                          regGrade.trim().toLowerCase() === preset.toLowerCase();
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRegGrade(preset)}
                            className={`playful-press min-h-[40px] rounded-2xl px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-[#2563EB] text-white shadow-sm'
                                : 'bg-white text-[#334155] ring-1 ring-[#D9E8F7] hover:bg-[#EAF3FF] hover:text-[#1D4ED8]'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                    {gradePreview && (
                      <p className="mt-3 text-sm font-semibold text-[#1D4ED8]">
                        Sip! Cocok buat {gradePreview.gradeLabel} · {gradePreview.fase} · {gradePreview.subjects.length} mata pelajaran siap pakai.
                      </p>
                    )}
                  </div>

                  {regError && (
                    <p className="text-sm font-bold text-[#B91C1C]" role="alert">
                      {regError}
                    </p>
                  )}

                  <div>
                    <button
                      type="submit"
                      disabled={regSubmitting}
                      className="playful-press inline-flex min-h-[54px] items-center justify-center rounded-2xl bg-[#2563EB] px-8 py-3 font-display text-base font-bold text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.55)] hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {regSubmitting ? 'Lagi nyiapin...' : 'Gas, Mulai Belajar!'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="flex lg:col-span-5">
                <IllustrationFrame
                  src={playfulSkyHero}
                  alt="Pelajar Indonesia belajar ceria di meja belajar dekat jendela langit cerah"
                  fallbackLabel="Siap nemenin PR kamu hari ini!"
                  className="w-full lg:h-full"
                />
              </div>
            </div>

            {/* Light, youth-friendly 3-step explainer strip */}
            <div className="grid gap-4 border-t border-[#DCE9F7] pt-8 sm:grid-cols-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#2563EB]">01.</p>
                <h2 className="mt-1 font-display text-base font-bold text-[#17253B]">
                  Jepret, upload, atau ketik soal
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#526581]">
                  Tinggal pilih mapel terus foto buku PR-mu. Nggak perlu ngetik ulang kalau lagi buru-buru.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-bold text-[#2563EB]">02.</p>
                <h2 className="mt-1 font-display text-base font-bold text-[#17253B]">
                  Bahasa santai, gampang nyantol
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#526581]">
                  Dijelasin pelan-pelan kayak kakak kelas yang asik, lengkap sama rumus kunci dan trik biar inget.
                </p>
              </div>
              <div>
                <p className="font-mono text-xs font-bold text-[#D97706]">03.</p>
                <h2 className="mt-1 font-display text-base font-bold text-[#17253B]">
                  Pakai Koin, tanya lanjutan gratis
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#526581]">
                  Cuma 2 Koin per soal, dan kalau masih bingung kamu bisa nanya ulang sepuasnya tanpa kepotong koin!
                </p>
              </div>
            </div>
          </section>
        ) : activeView === 'history' ? (
          <div className="mx-auto w-full max-w-3xl">
            <HistoryView
              studentName={student.name}
              sessions={historySessions}
              loading={historyLoading}
              error={historyError}
              onOpenSession={(session) => {
                setCurrentSession(session);
                const matched = student.subjects.find(
                  (s) => s.name.toLowerCase() === session.subject.toLowerCase()
                );
                if (matched) setSelectedSubject(matched);
                setOpenedFromHistory(true);
                setActiveView('work');
                setWorkStep('result');
              }}
              onDeleteSession={handleDeleteSession}
              onStartNew={startFreshHomework}
            />
          </div>
        ) : activeView === 'coins' ? (
          <div className="mx-auto w-full max-w-3xl">
            <CoinShopView
              studentName={student.name}
              coins={student.coins}
              transactions={coinTx}
              loading={walletLoading}
              paymentMode={paymentMode}
              onBuyPackage={handleBuyPackage}
              onBackToStudy={() => setActiveView('work')}
            />
          </div>
        ) : workStep === 'subject' ? (
          /* Step 1: Greeting & playful subject picker */
          <section className="animate-calm-enter mx-auto w-full max-w-3xl">
            <p className="text-sm font-bold text-[#526581]">
              {student.gradeLabel} · Kurikulum Merdeka · {student.fase} · 1 soal = {SOLVE_COST_COINS} Koin
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#17253B] sm:text-4xl lg:text-[2.65rem]">
              Hai {student.name}, kamu mau bikin PR apa hari ini?
            </h1>
            <p className="mt-2 text-base text-[#526581]">
              Pilih mapelnya dulu ya, nanti penjelasannya kita bikin santai dan gampang diikuti!
            </p>

            <div className="mt-7 grid grid-cols-2 gap-3.5 sm:grid-cols-3">
              {student.subjects.map((subject) => {
                const visual = getSubjectVisual(subject.id);
                return (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => handlePickSubject(subject)}
                    className="playful-press flex min-h-[82px] items-center gap-3.5 rounded-3xl bg-white px-4 py-4 text-left shadow-[0_6px_22px_-10px_rgba(37,99,235,0.14)] ring-1 ring-[#D9E8F7] hover:-translate-y-0.5 hover:ring-[#2563EB] focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                  >
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${visual.tint}`}
                    >
                      {visual.icon}
                    </span>
                    <span className="font-display text-base font-bold leading-snug text-[#17253B]">
                      {subject.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : workStep === 'input' && selectedSubject ? (
          /* Step 2: Input choice (camera / upload / text) */
          <section className="animate-calm-enter mx-auto w-full max-w-3xl">
            <button
              type="button"
              onClick={() => {
                setWorkStep('subject');
                setInputError(null);
                setSolveError(null);
                setNeedsCoins(false);
              }}
              className="mb-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2 py-1 text-sm font-bold text-[#526581] transition-colors hover:text-[#17253B]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Ganti mapel
            </button>

            <p className="text-sm font-bold text-[#2563EB]">
              {selectedSubject.name} · {student.gradeLabel} · Biaya {SOLVE_COST_COINS} Koin
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-bold leading-snug tracking-tight text-[#17253B] sm:text-4xl">
              OK, {student.name}. Kamu mau foto soalnya, upload di sini, atau ketik soalnya?
            </h1>

            {solveError && (
              <div
                className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FEF2F2] px-4 py-3.5 text-sm font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
                role="alert"
              >
                <span>{solveError}</span>
                {needsCoins && (
                  <button
                    type="button"
                    onClick={openCoinsTab}
                    className="playful-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#D97706] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#B45309] whitespace-nowrap shrink-0"
                  >
                    <Coins className="h-4 w-4" />
                    Isi Koin Sekarang
                  </button>
                )}
              </div>
            )}

            <form
              onSubmit={handleSolveSubmit}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFileUpload(e.dataTransfer.files?.[0]);
              }}
              className={`mt-6 rounded-[28px] bg-white p-5 shadow-[0_10px_30px_-12px_rgba(37,99,235,0.14)] ring-1 transition-colors sm:p-7 ${
                dragActive ? 'ring-2 ring-[#2563EB] bg-[#F2F8FF]' : 'ring-[#D9E8F7]'
              }`}
            >
              {/* Camera & Upload equal playful actions */}
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('camera');
                    setCameraOpen(true);
                  }}
                  className="playful-press flex min-h-[76px] items-center gap-3.5 rounded-2xl border-2 border-[#DCE9F7] bg-[#F4F9FF] px-5 py-4 text-left hover:border-[#2563EB] hover:bg-[#EAF3FF]"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-sm">
                    <Camera className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <span className="block font-display text-base font-bold text-[#17253B]">
                      Foto soalnya
                    </span>
                    <span className="block text-xs font-medium text-[#526581]">
                      Jepret langsung pakai kamera
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="playful-press flex min-h-[76px] items-center gap-3.5 rounded-2xl border-2 border-[#DCE9F7] bg-[#FFFDF7] px-5 py-4 text-left hover:border-[#D97706] hover:bg-[#FFFBEB]"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#D97706]">
                    <ImagePlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <span className="block font-display text-base font-bold text-[#17253B]">
                      Upload di sini
                    </span>
                    <span className="block text-xs font-medium text-[#526581]">
                      Pilih dari galeri (JPG/PNG)
                    </span>
                  </div>
                </button>
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleFileUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              {/* Image preview */}
              {imageDataUrl && (
                <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-[#F4F9FF] p-3 ring-1 ring-[#D9E8F7] sm:flex-row sm:items-center">
                  <img
                    src={imageDataUrl}
                    alt="Pratinjau foto soal"
                    className="aspect-[4/3] w-full rounded-xl object-cover sm:w-40"
                  />
                  <div className="flex flex-1 flex-col items-start gap-2 px-1">
                    <p className="font-display text-sm font-bold text-[#17253B]">
                      Foto soal udah siap dicek!
                    </p>
                    <p className="text-xs text-[#526581]">
                      Mau tambah catatan kecil di bawah? Boleh banget, atau langsung klik kerjakan.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setCameraOpen(true)}
                        className="playful-press min-h-[38px] rounded-xl border border-[#D9E8F7] bg-white px-3 py-1.5 text-xs font-bold text-[#334155] hover:bg-[#EAF3FF]"
                      >
                        Foto ulang
                      </button>
                      <button
                        type="button"
                        onClick={() => setImageDataUrl(null)}
                        className="playful-press inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Hapus foto
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Paragraph text field */}
              <div className="mt-6">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="homework-text"
                    className="font-display text-sm font-bold text-[#17253B]"
                  >
                    Atau ketik soalnya di sini
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionText(selectedSubject.sampleQuestion);
                      setInputMode('text');
                      setInputError(null);
                    }}
                    className="min-h-[36px] text-xs font-bold text-[#2563EB] underline underline-offset-4 hover:text-[#1D4ED8]"
                  >
                    Cobain contoh soal
                  </button>
                </div>
                <textarea
                  id="homework-text"
                  rows={4}
                  value={questionText}
                  onChange={(e) => {
                    setQuestionText(e.target.value);
                    if (!imageDataUrl) setInputMode('text');
                  }}
                  maxLength={4000}
                  placeholder={selectedSubject.sampleQuestion}
                  className="w-full resize-y rounded-2xl border-2 border-[#DCE9F7] bg-[#FAFCFF] px-4 py-3 text-[15px] leading-relaxed text-[#17253B] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#2563EB] focus:bg-white"
                />
              </div>

              {inputError && (
                <p className="mt-3 text-sm font-bold text-[#B91C1C]" role="alert">
                  {inputError}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E6EFFA] pt-5">
                <p className="text-xs font-semibold text-[#526581] tabular-nums">
                  Saldo kamu: <strong className="text-[#17253B]">{student.coins} Koin</strong> · Pakai {SOLVE_COST_COINS} Koin
                </p>

                {student.coins < SOLVE_COST_COINS ? (
                  <button
                    type="button"
                    onClick={openCoinsTab}
                    className="playful-press inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#D97706] px-7 py-3 font-display text-base font-bold text-white shadow-sm hover:bg-[#B45309] sm:w-auto"
                  >
                    <Coins className="h-5 w-5" />
                    Isi Koin Dulu Yuk
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="playful-press inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-[#2563EB] px-8 py-3 font-display text-base font-bold text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.5)] hover:bg-[#1D4ED8] sm:w-auto"
                  >
                    Kerjain Sekarang ({SOLVE_COST_COINS} Koin)
                  </button>
                )}
              </div>
            </form>
          </section>
        ) : workStep === 'processing' ? (
          /* Step 3: Warm playful processing state */
          <section
            className="animate-calm-enter mx-auto w-full max-w-2xl rounded-[28px] bg-white p-6 text-center shadow-[0_10px_30px_-12px_rgba(37,99,235,0.14)] ring-1 ring-[#D9E8F7] sm:p-10"
            aria-live="polite"
          >
            <h1 className="font-display text-2xl font-bold leading-snug tracking-tight text-[#17253B] sm:text-3xl">
              Hi {student.name}, aku sedang mengerjakan PR kamu, jangan ditutup ya! Nanti jawabannya akan muncul di sini:
            </h1>

            <div className="mx-auto mt-6 max-w-xs">
              <IllustrationFrame
                src={playfulSolvingClouds}
                alt="Meja belajar ceria dengan buku catatan dan kaca pembesar di bawah langit cerah"
                fallbackLabel="Lagi nyusun penjelasan santai buat kamu..."
              />
            </div>

            <div className="mx-auto mt-6 h-2 w-full max-w-sm overflow-hidden rounded-full bg-[#E6F0FC]">
              <div className="animate-gentle-progress h-full w-1/2 rounded-full bg-[#2563EB]" />
            </div>

            {(imageDataUrl || questionText.trim()) && (
              <div className="mx-auto mt-7 max-w-md border-t border-[#E6EFFA] pt-5 text-left">
                <p className="text-xs font-bold text-[#64748B]">
                  Soal yang lagi dikerjain · {selectedSubject?.shortLabel ?? ''}
                </p>
                {imageDataUrl && (
                  <img
                    src={imageDataUrl}
                    alt="Foto soal yang sedang diproses"
                    className="mt-3 max-h-40 rounded-2xl object-cover ring-1 ring-[#D9E8F7]"
                  />
                )}
                {questionText.trim() && (
                  <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-[#334155]">
                    {questionText.trim()}
                  </p>
                )}
              </div>
            )}
          </section>
        ) : currentSession ? (
          /* Step 4: Answer renders right in place */
          <div className="mx-auto w-full max-w-3xl">
            <SolutionCard
              student={student}
              session={currentSession}
              onFollowUp={handleFollowUp}
              onNewSubject={startFreshHomework}
              onRetakePhoto={triggerQuickCamera}
              onBackToHistory={openedFromHistory ? openHistoryTab : undefined}
            />
          </div>
        ) : null}
      </main>

      {/* Playful mobile-style floating bottom dock (visible once signed in) */}
      {student && (
        <BottomDock
          activeTab={dockActiveTab}
          coins={student.coins}
          onSelectWork={() => {
            setProfileOpen(false);
            setActiveView('work');
          }}
          onQuickCamera={() => {
            setProfileOpen(false);
            triggerQuickCamera();
          }}
          onSelectHistory={() => {
            setProfileOpen(false);
            openHistoryTab();
          }}
          onSelectCoins={() => {
            setProfileOpen(false);
            openCoinsTab();
          }}
          onOpenProfile={() => setProfileOpen(true)}
        />
      )}

      {/* Modals */}
      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => {
          setImageDataUrl(dataUrl);
          setInputMode('camera');
          setInputError(null);
        }}
      />

      {student && (
        <ProfileModal
          isOpen={profileOpen}
          student={student}
          onClose={() => setProfileOpen(false)}
          onSave={handleSaveProfile}
          onOpenCoins={openCoinsTab}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}

export default App;
