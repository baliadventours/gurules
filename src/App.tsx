import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Coins,
  Crop,
  ImagePlus,
  PlayCircle,
  Send,
  Sun,
  X,
} from 'lucide-react';
import playfulSolvingClouds from './assets/images/playful_solving_clouds_1798553308884.jpg';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { BottomDock, type DockTab } from './components/BottomDock.tsx';
import { CameraCaptureModal, readAndCompressFile } from './components/CameraCaptureModal.tsx';
import { CoinShopView } from './components/CoinShopView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { ImageCropModal } from './components/ImageCropModal.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { PublicLegalPage, type PublicLegalSection } from './components/PublicLegalPage.tsx';
import { RewardedAdModal } from './components/RewardedAdModal.tsx';
import { SolutionCard } from './components/SolutionCard.tsx';
import {
  RegistrationWelcomeView,
  StudentAuthView,
  type LoginPayload,
  type PasswordResetConfirmPayload,
  type RegisterPayload,
} from './components/StudentAuthView.tsx';
import {
  captureNativePhoto,
  initNativeMobileShell,
  isNativeMobileApp,
  resolveApiUrl,
} from './lib/mobile.ts';
import {
  AD_REWARD_COINS,
  COIN_PACKAGES,
  SOLVE_COST_COINS,
  WELCOME_BONUS_COINS,
} from './shared/coins.ts';
import type {
  AdRewardSessionStart,
  AdRewardStatus,
  AppRuntimeSettings,
  CoinPackage,
  CoinTransaction,
  HomeworkInputMode,
  HomeworkSession,
  PaymentMethodId,
  PaymentOrder,
  StudentProfile,
  SubjectOption,
} from './shared/types.ts';

type ActiveView = 'work' | 'history' | 'coins';
type WorkStep = 'compose' | 'processing' | 'result';

const ONBOARDING_ILLUSTRATION = '/assets/aistudio/image_161cbfa6.png';
const SESSION_TOKEN_STORAGE_KEY = 'pr_pintar_session_token';

function getPublicLegalRoute(pathname: string): PublicLegalSection | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/privacy') return 'privacy';
  if (clean === '/terms') return 'terms';
  if (clean === '/delete-account') return 'delete-account';
  return null;
}

function getStoredSessionToken(): string | null {
  try {
    const val = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    return val && /^[a-f0-9]{64}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

function setStoredSessionToken(token: string | null | undefined): void {
  try {
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage quota/private mode errors
  }
}

function clearStoredSessionToken(): void {
  try {
    window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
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

async function apiRequest<T>(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const { timeoutMs = 25_000, ...fetchInit } = init ?? {};
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const bearerToken = getStoredSessionToken();
  const isNative = isNativeMobileApp();

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(url), {
      credentials: isNative ? 'omit' : 'same-origin',
      ...fetchInit,
      signal: fetchInit.signal ?? controller.signal,
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
        ...(fetchInit.body ? { 'Content-Type': 'application/json' } : {}),
        ...(fetchInit.headers ?? {}),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        'Koneksi terlalu lama merespons. Cek internet kamu lalu coba kirim lagi ya!',
        408,
        'REQUEST_TIMEOUT'
      );
    }
    throw new ApiError('Koneksi sedang terganggu. Coba lagi sebentar ya.', 0);
  } finally {
    window.clearTimeout(timer);
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : 'Koneksi sedang terganggu. Coba lagi sebentar ya.';
    throw new ApiError(
      message,
      res.status,
      typeof payload?.code === 'string' ? payload.code : undefined,
      typeof payload?.coins === 'number' ? payload.coins : undefined
    );
  }
  return payload as T;
}

function estimateDataUrlKb(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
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
        className={`flex aspect-[4/3] w-full flex-col items-center justify-center rounded-[28px] bg-[#FFF4E8] px-6 text-center text-[#C2410C] ${className}`}
      >
        <Sun className="h-10 w-10 text-[#F97316]" aria-hidden="true" />
        <p className="mt-3 font-display text-lg font-bold">{fallbackLabel}</p>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-[28px] bg-[#FFF4E8] ring-1 ring-[#FED7AA] ${className}`}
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
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/admin') : false
  );
  const [publicLegalSection, setPublicLegalSection] = useState<PublicLegalSection | null>(() =>
    typeof window !== 'undefined' ? getPublicLegalRoute(window.location.pathname) : null
  );
  const [appName, setAppName] = useState('Guru Les');
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>(COIN_PACKAGES);
  const [solveCostCoins, setSolveCostCoins] = useState<number>(SOLVE_COST_COINS);
  const [welcomeBonusCoins, setWelcomeBonusCoins] = useState<number>(WELCOME_BONUS_COINS);

  const [booting, setBooting] = useState(true);
  const [student, setStudent] = useState<StudentProfile | null>(null);

  // Auth mode & post-registration welcome screen state
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [showRegistrationWelcome, setShowRegistrationWelcome] = useState(false);

  // Navigation & simplified single-screen homework workflow
  const [activeView, setActiveView] = useState<ActiveView>('work');
  const [workStep, setWorkStep] = useState<WorkStep>('compose');
  const [selectedSubject, setSelectedSubject] = useState<SubjectOption | null>(null);

  // Composer state
  const [inputMode, setInputMode] = useState<HomeworkInputMode>('text');
  const [questionText, setQuestionText] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [imageCompressing, setImageCompressing] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Active solve & result state
  const [currentSession, setCurrentSession] = useState<HomeworkSession | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [processingSeconds, setProcessingSeconds] = useState(0);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [needsCoins, setNeedsCoins] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [openedFromHistory, setOpenedFromHistory] = useState(false);

  // History state
  const [historySessions, setHistorySessions] = useState<HomeworkSession[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Coin wallet state
  const [coinTx, setCoinTx] = useState<CoinTransaction[]>([]);
  const [walletLoading, setWalletLoading] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'sandbox-preview' | 'binderpay'>('sandbox-preview');
  const [adRewardStatus, setAdRewardStatus] = useState<AdRewardStatus | null>(null);
  const [adSession, setAdSession] = useState<AdRewardSessionStart | null>(null);
  const [adStarting, setAdStarting] = useState(false);

  // Profile modal
  const [profileOpen, setProfileOpen] = useState(false);

  const closeAdminPanel = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      window.history.pushState({}, '', '/');
    }
    setIsAdminRoute(false);
  }, []);

  const navigatePublicLegalSection = useCallback((next: PublicLegalSection) => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/${next}`);
    }
    setPublicLegalSection(next);
  }, []);

  const closePublicLegalPage = useCallback(() => {
    if (typeof window !== 'undefined' && getPublicLegalRoute(window.location.pathname)) {
      window.history.pushState({}, '', '/');
    }
    setPublicLegalSection(null);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
      setPublicLegalSection(getPublicLegalRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Native iOS/Android shell setup (StatusBar, SplashScreen, Android hardware Back button)
  const androidBackHandlerRef = useRef<() => boolean>(() => false);
  androidBackHandlerRef.current = () => {
    if (publicLegalSection) {
      closePublicLegalPage();
      return true;
    }
    if (cropSource) {
      setCropSource(null);
      return true;
    }
    if (cameraOpen) {
      setCameraOpen(false);
      return true;
    }
    if (adSession) {
      setAdSession(null);
      return true;
    }
    if (profileOpen) {
      setProfileOpen(false);
      return true;
    }
    if (activeView !== 'work') {
      setActiveView('work');
      return true;
    }
    if (workStep === 'result') {
      setWorkStep('compose');
      return true;
    }
    return false;
  };

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let active = true;
    void initNativeMobileShell(() => androidBackHandlerRef.current()).then((fn) => {
      if (active) {
        cleanup = fn;
      } else {
        fn();
      }
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  const loadRuntimeConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest<{
        appName?: string;
        packages?: CoinPackage[];
        solveCost?: number;
        welcomeBonus?: number;
        paymentMode?: 'sandbox-preview' | 'binderpay';
      }>('/api/coins/packages');
      if (cfg.appName && cfg.appName !== 'PR Pintar') setAppName(cfg.appName);
      if (Array.isArray(cfg.packages) && cfg.packages.length > 0) setCoinPackages(cfg.packages);
      if (typeof cfg.solveCost === 'number' && cfg.solveCost >= 1) setSolveCostCoins(cfg.solveCost);
      if (typeof cfg.welcomeBonus === 'number' && cfg.welcomeBonus >= 0) {
        setWelcomeBonusCoins(cfg.welcomeBonus);
      }
      if (cfg.paymentMode) setPaymentMode(cfg.paymentMode);
    } catch {
      // Keep defaults
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const data = await apiRequest<{ items: HomeworkSession[] }>('/api/homework/history');
      setHistorySessions(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Gagal memuat riwayat PR.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadWallet = useCallback(async () => {
    setWalletLoading(true);
    try {
      const [walletData, adData] = await Promise.all([
        apiRequest<{
          coins: number;
          freeCoins?: number;
          paidCoins?: number;
          isAdFree?: boolean;
          transactions: CoinTransaction[];
          paymentMode: 'sandbox-preview' | 'binderpay';
        }>('/api/coins/wallet'),
        apiRequest<{ status: AdRewardStatus }>('/api/coins/ad-reward/status').catch(() => null),
      ]);
      setCoinTx(Array.isArray(walletData.transactions) ? walletData.transactions : []);
      if (walletData.paymentMode) setPaymentMode(walletData.paymentMode);
      if (adData?.status) setAdRewardStatus(adData.status);
      if (typeof walletData.coins === 'number') {
        setStudent((prev) =>
          prev
            ? {
                ...prev,
                coins: walletData.coins,
                freeCoins:
                  typeof walletData.freeCoins === 'number'
                    ? walletData.freeCoins
                    : prev.freeCoins,
                paidCoins:
                  typeof walletData.paidCoins === 'number'
                    ? walletData.paidCoins
                    : prev.paidCoins,
                isAdFree:
                  typeof walletData.isAdFree === 'boolean'
                    ? walletData.isAdFree
                    : prev.isAdFree,
              }
            : prev
        );
      }
    } catch {
      // Soft fail
    } finally {
      setWalletLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const data = await apiRequest<{ student: StudentProfile | null }>('/api/student/me');
        if (active) {
          if (data.student) {
            setStudent(data.student);
            setSelectedSubject(data.student.subjects[0] ?? null);
          } else {
            clearStoredSessionToken();
          }
        }
      } catch {
        // Show onboarding
      } finally {
        if (active) setBooting(false);
      }
    }
    restoreSession();
    void loadRuntimeConfig();
    return () => {
      active = false;
    };
  }, [loadRuntimeConfig]);

  const activeSubject = selectedSubject ?? student?.subjects[0] ?? null;

  const completeStudentSession = useCallback(
    (profile: StudentProfile, sessionToken: string | undefined, isFreshRegistration: boolean) => {
      setStoredSessionToken(sessionToken);
      setStudent(profile);
      setSelectedSubject(profile.subjects[0] ?? null);
      setShowRegistrationWelcome(isFreshRegistration);
      setActiveView('work');
      setWorkStep('compose');
      setQuestionText('');
      setImageDataUrl(null);
      setCurrentSession(null);
      setNeedsAuth(false);
      setSolveError(null);
    },
    []
  );

  const handleRegister = useCallback(
    async (payload: RegisterPayload) => {
      const data = await apiRequest<{ student: StudentProfile; sessionToken?: string }>(
        '/api/student/register',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      completeStudentSession(data.student, data.sessionToken, true);
    },
    [completeStudentSession]
  );

  const handleLogin = useCallback(
    async (payload: LoginPayload) => {
      const data = await apiRequest<{ student: StudentProfile; sessionToken?: string }>(
        '/api/student/login',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      completeStudentSession(data.student, data.sessionToken, false);
    },
    [completeStudentSession]
  );

  const handleRequestPasswordReset = useCallback(async (whatsapp: string) => {
    return apiRequest<{ ok: boolean; cooldownSeconds?: number; expiresInSeconds?: number }>(
      '/api/student/password-reset/request',
      {
        method: 'POST',
        body: JSON.stringify({ whatsapp }),
      }
    );
  }, []);

  const handleConfirmPasswordReset = useCallback(async (payload: PasswordResetConfirmPayload) => {
    await apiRequest<{ ok: boolean }>('/api/student/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }, []);

  const handleSaveProfile = async (name: string, grade: string) => {
    const data = await apiRequest<{ student: StudentProfile }>('/api/student/me', {
      method: 'PATCH',
      body: JSON.stringify({ name, grade }),
    });
    setStudent(data.student);
    setSelectedSubject((prev) =>
      prev && data.student.subjects.some((s) => s.id === prev.id)
        ? prev
        : (data.student.subjects[0] ?? null)
    );
  };

  const resetClientSessionState = (nextAuthMode: 'register' | 'login') => {
    clearStoredSessionToken();
    setStudent(null);
    setShowRegistrationWelcome(false);
    setAuthMode(nextAuthMode);
    setActiveView('work');
    setWorkStep('compose');
    setSelectedSubject(null);
    setQuestionText('');
    setImageDataUrl(null);
    setCurrentSession(null);
    setHistorySessions([]);
    setCoinTx([]);
    setAdRewardStatus(null);
    setAdSession(null);
    setNeedsAuth(false);
    setSolveError(null);
    setOpenedFromHistory(false);
  };

  const handleLogout = async () => {
    await apiRequest('/api/student/logout', { method: 'POST' }).catch(() => {});
    resetClientSessionState('login');
  };

  const handleDeleteAccount = async (password: string) => {
    await apiRequest<{ ok: boolean }>('/api/student/me', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    });
    resetClientSessionState('register');
  };

  // Poll background solve job cleanly so photo/upload NEVER hits browser or gateway timeout
  useEffect(() => {
    if (!pendingSessionId || workStep !== 'processing') return;

    let cancelled = false;
    let transientFailures = 0;
    let pollTimer: number | null = null;
    const startedAt = Date.now();
    setProcessingSeconds(0);

    const tickTimer = window.setInterval(() => {
      if (!cancelled) {
        setProcessingSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }
    }, 1000);

    const pollOnce = async () => {
      if (cancelled) return;
      try {
        const data = await apiRequest<{ session: HomeworkSession; coins?: number }>(
          `/api/homework/${encodeURIComponent(pendingSessionId)}`,
          { timeoutMs: 12_000 }
        );
        if (cancelled) return;
        transientFailures = 0;

        if (typeof data.coins === 'number') {
          setStudent((prev) => (prev ? { ...prev, coins: data.coins! } : prev));
        }

        if (data.session.status === 'done') {
          setPendingSessionId(null);
          setCurrentSession(data.session);
          setHistorySessions((prev) => [
            data.session,
            ...prev.filter((item) => item.id !== data.session.id),
          ]);
          setWorkStep('result');
          return;
        }

        if (data.session.status === 'error') {
          setPendingSessionId(null);
          setSolveError(
            data.session.errorMessage ||
              'Gagal ngerjain soal. Tenang, koinmu balik otomatis — coba lagi ya!'
          );
          setWorkStep('compose');
          return;
        }
      } catch {
        transientFailures += 1;
        if (transientFailures >= 6) {
          if (!cancelled) {
            setPendingSessionId(null);
            setSolveError(
              'Koneksi terputus saat menunggu jawaban. Cek tab Riwayat sebentar lagi atau coba kirim ulang ya!'
            );
            setWorkStep('compose');
          }
          return;
        }
      }

      if (!cancelled) {
        pollTimer = window.setTimeout(pollOnce, 1500);
      }
    };

    pollTimer = window.setTimeout(pollOnce, 1200);

    return () => {
      cancelled = true;
      window.clearInterval(tickTimer);
      if (pollTimer !== null) window.clearTimeout(pollTimer);
    };
  }, [pendingSessionId, workStep]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setInputError(null);
    setImageCompressing(true);
    try {
      const compressed = await readAndCompressFile(file);
      setImageDataUrl(compressed);
      setCropSource(compressed);
      setInputMode('upload');
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Gagal membaca file gambar.');
    } finally {
      setImageCompressing(false);
    }
  };

  const handleNativePhotoPick = async (source: 'camera' | 'gallery') => {
    setInputError(null);
    setImageCompressing(true);
    try {
      const dataUrl = await captureNativePhoto(source);
      if (dataUrl) {
        setImageDataUrl(dataUrl);
        setCropSource(dataUrl);
        setInputMode(source === 'camera' ? 'camera' : 'upload');
      }
    } catch (err) {
      setInputError(err instanceof Error ? err.message : 'Gagal mengambil foto soal.');
    } finally {
      setImageCompressing(false);
    }
  };

  const handleCameraTrigger = () => {
    if (isNativeMobileApp()) {
      void handleNativePhotoPick('camera');
      return;
    }
    setInputMode('camera');
    setCameraOpen(true);
  };

  const handleGalleryTrigger = () => {
    if (isNativeMobileApp()) {
      void handleNativePhotoPick('gallery');
      return;
    }
    uploadInputRef.current?.click();
  };

  const handleSolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student || !activeSubject || imageCompressing) return;
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);
    setNeedsAuth(false);

    const trimmedText = questionText.trim();
    if (!trimmedText && !imageDataUrl) {
      setInputError('Foto soalnya, upload gambar, atau ketik dulu di sini ya.');
      return;
    }

    if (student.coins < solveCostCoins) {
      setNeedsCoins(true);
      setSolveError(
        `Koin kamu tinggal ${student.coins} (butuh ${solveCostCoins} Koin). Isi koin dulu yuk!`
      );
      return;
    }

    const effectiveMode: HomeworkInputMode = imageDataUrl
      ? inputMode === 'camera'
        ? 'camera'
        : 'upload'
      : 'text';

    setWorkStep('processing');
    setProcessingSeconds(0);
    setOpenedFromHistory(false);

    try {
      const data = await apiRequest<{ session: HomeworkSession; coins?: number }>(
        '/api/homework/solve',
        {
          method: 'POST',
          timeoutMs: 25_000,
          body: JSON.stringify({
            subject: activeSubject.name,
            inputMode: effectiveMode,
            questionText: trimmedText,
            imageDataUrl: imageDataUrl ?? undefined,
          }),
        }
      );

      if (typeof data.coins === 'number') {
        setStudent((prev) => (prev ? { ...prev, coins: data.coins! } : prev));
      }

      if (data.session.status === 'processing') {
        setPendingSessionId(data.session.id);
        return;
      }

      setCurrentSession(data.session);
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
        if (err.status === 401) {
          clearStoredSessionToken();
          setNeedsAuth(true);
        }
      }
      setSolveError(
        err instanceof Error
          ? err.message
          : 'Gagal ngerjain soal. Tenang, koinmu balik otomatis — coba lagi ya!'
      );
      setWorkStep('compose');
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
      setWorkStep('compose');
    }
  };

  const handleStartAdReward = useCallback(async () => {
    setAdStarting(true);
    try {
      const session = await apiRequest<AdRewardSessionStart>('/api/coins/ad-reward/start', {
        method: 'POST',
      });
      setAdSession(session);
    } catch (err) {
      throw err;
    } finally {
      setAdStarting(false);
    }
  }, []);

  const handleStartAdFromComposer = useCallback(async () => {
    setSolveError(null);
    try {
      await handleStartAdReward();
    } catch (err) {
      setSolveError(
        err instanceof Error
          ? err.message
          : 'Belum bisa membuka iklan sekarang. Coba sebentar lagi ya!'
      );
    }
  }, [handleStartAdReward]);

  const handleClaimAdReward = useCallback(async (sessionId: string) => {
    const data = await apiRequest<{
      coins: number;
      freeCoins: number;
      paidCoins: number;
      isAdFree: boolean;
      transaction: CoinTransaction;
      status: AdRewardStatus;
    }>('/api/coins/ad-reward/claim', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    });
    setStudent((prev) =>
      prev
        ? {
            ...prev,
            coins: data.coins,
            freeCoins: data.freeCoins,
            paidCoins: data.paidCoins,
            isAdFree: data.isAdFree,
          }
        : prev
    );
    if (data.transaction) {
      setCoinTx((prev) => [
        data.transaction,
        ...prev.filter((t) => t.id !== data.transaction.id),
      ]);
    }
    if (data.status) {
      setAdRewardStatus(data.status);
    }
    setAdSession(null);
    if (data.coins >= solveCostCoins) {
      setNeedsCoins(false);
      setSolveError(null);
    }
  }, [solveCostCoins]);

  const handleCreateCheckout = useCallback(
    async (packageId: string, method: PaymentMethodId) => {
      const data = await apiRequest<{
        order: PaymentOrder | null;
        coins: number;
        transaction?: CoinTransaction | null;
        isSandbox?: boolean;
        paymentMode?: 'sandbox-preview' | 'binderpay';
      }>('/api/coins/checkout', {
        method: 'POST',
        body: JSON.stringify({ packageId, paymentMethod: method }),
      });
      if (data.paymentMode) setPaymentMode(data.paymentMode);
      if (typeof data.coins === 'number') {
        const added = data.transaction && data.transaction.amount > 0 ? data.transaction.amount : 0;
        setStudent((prev) =>
          prev
            ? {
                ...prev,
                coins: data.coins,
                paidCoins: added > 0 ? (prev.paidCoins ?? 0) + added : prev.paidCoins,
                isAdFree: added > 0 ? true : prev.isAdFree,
              }
            : prev
        );
      }
      if (data.transaction) {
        setCoinTx((prev) => [data.transaction!, ...prev.filter((t) => t.id !== data.transaction!.id)]);
        setNeedsCoins(false);
        setSolveError(null);
      }
      return data;
    },
    []
  );

  const handleCheckOrderStatus = useCallback(async (orderId: string) => {
    const data = await apiRequest<{
      order: PaymentOrder;
      coins: number;
      transaction?: CoinTransaction | null;
    }>(`/api/coins/orders/${encodeURIComponent(orderId)}`);
    if (typeof data.coins === 'number') {
      const added = data.transaction && data.transaction.amount > 0 ? data.transaction.amount : 0;
      setStudent((prev) =>
        prev
          ? {
              ...prev,
              coins: data.coins,
              paidCoins: added > 0 ? (prev.paidCoins ?? 0) + added : prev.paidCoins,
              isAdFree: added > 0 ? true : prev.isAdFree,
            }
          : prev
      );
    }
    if (data.transaction) {
      setCoinTx((prev) => [data.transaction!, ...prev.filter((t) => t.id !== data.transaction!.id)]);
      setNeedsCoins(false);
      setSolveError(null);
    }
    return data;
  }, []);

  const handleCancelOrder = useCallback(async (orderId: string) => {
    await apiRequest(`/api/coins/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
    });
  }, []);

  const openHistoryTab = () => {
    setShowRegistrationWelcome(false);
    setActiveView('history');
    loadHistory();
  };

  const openCoinsTab = () => {
    setShowRegistrationWelcome(false);
    setActiveView('coins');
    loadWallet();
    void loadRuntimeConfig();
  };

  const startFreshHomework = () => {
    setShowRegistrationWelcome(false);
    setPendingSessionId(null);
    setActiveView('work');
    setWorkStep('compose');
    setQuestionText('');
    setImageDataUrl(null);
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);
    setOpenedFromHistory(false);
  };

  const triggerQuickCamera = () => {
    if (!student) return;
    setShowRegistrationWelcome(false);
    setPendingSessionId(null);
    setActiveView('work');
    setWorkStep('compose');
    setInputError(null);
    setSolveError(null);
    setOpenedFromHistory(false);
    handleCameraTrigger();
  };

  const dockActiveTab: DockTab = profileOpen
    ? 'profile'
    : activeView === 'history'
      ? 'history'
      : activeView === 'coins'
        ? 'coins'
        : 'work';

  const isCompactCenteredView =
    booting ||
    !student ||
    showRegistrationWelcome ||
    (activeView === 'work' && (workStep === 'compose' || workStep === 'processing'));

  if (publicLegalSection) {
    return (
      <PublicLegalPage
        section={publicLegalSection}
        appName={appName}
        onNavigateSection={navigatePublicLegalSection}
        onBackToApp={closePublicLegalPage}
      />
    );
  }

  if (isAdminRoute) {
    return (
      <AdminDashboard
        onBackToApp={closeAdminPanel}
        onSettingsUpdated={(updated: AppRuntimeSettings) => {
          setAppName(updated.appName);
          setCoinPackages(updated.packages);
          setSolveCostCoins(updated.solveCostCoins);
          setWelcomeBonusCoins(updated.welcomeBonusCoins);
        }}
      />
    );
  }

  return (
    <div className="sky-daylight-canvas flex h-[100dvh] flex-col overflow-hidden text-[#182233]">
      {/* Top bar */}
      <header className="z-30 shrink-0 border-b border-[#F3DFC8]/80 bg-[#FFFDF9]/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => {
              if (student) startFreshHomework();
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-[#F97316] cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt={appName}
              className="h-9 w-9 rounded-xl object-cover shadow-xs ring-1 ring-[#FED7AA]"
            />
            <span className="font-display text-lg tracking-tight text-[#182233] sm:text-xl">
              {appName}
            </span>
          </button>

          {student ? (
            <nav
              aria-label="Navigasi desktop"
              className="hidden items-center gap-6 text-sm font-bold text-[#5B6472] md:flex"
            >
              <button
                type="button"
                onClick={() => {
                  setShowRegistrationWelcome(false);
                  setActiveView('work');
                }}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === 'work'
                    ? 'text-[#182233] underline decoration-[#F97316] decoration-2 underline-offset-8'
                    : 'hover:text-[#EA580C]'
                }`}
              >
                Belajar
              </button>
              <button
                type="button"
                onClick={openHistoryTab}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === 'history'
                    ? 'text-[#182233] underline decoration-[#F97316] decoration-2 underline-offset-8'
                    : 'hover:text-[#EA580C]'
                }`}
              >
                Riwayat
              </button>
              <button
                type="button"
                onClick={openCoinsTab}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === 'coins'
                    ? 'text-[#C2410C] underline decoration-[#F97316] decoration-2 underline-offset-8'
                    : 'hover:text-[#EA580C]'
                }`}
              >
                Beli Koin
              </button>
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                className="transition-colors hover:text-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Profil
              </button>
            </nav>
          ) : (
            <div className="hidden md:block" />
          )}

          {student ? (
            <button
              type="button"
              onClick={openCoinsTab}
              className="playful-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FFF7ED] px-3.5 py-1.5 text-sm font-bold text-[#9A3412] ring-1 ring-[#FED7AA] hover:bg-[#FFEDD5] whitespace-nowrap shrink-0 cursor-pointer"
              title="Saldo koin kamu"
            >
              <Coins className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
              <span className="tabular-nums">{student.coins} Koin</span>
            </button>
          ) : (
            <span className="text-xs font-bold text-[#9A3412]/75 whitespace-nowrap shrink-0">
              SD · SMP · SMA · SMK
            </span>
          )}
        </div>
      </header>

      {/* Locked viewport main area with contained smooth scrolling when needed */}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div
          className={`mx-auto w-full max-w-5xl px-3.5 sm:px-6 ${
            activeView === 'work' && workStep === 'result'
              ? 'pt-0 pb-4 sm:pb-6'
              : `py-3 sm:py-5 ${isCompactCenteredView ? 'flex min-h-full flex-col justify-center' : ''}`
          }`}
        >
        {booting ? (
          <div className="mx-auto max-w-md text-center">
            <p className="font-display text-sm text-[#5B6472]">
              Menyiapkan ruang belajarmu...
            </p>
          </div>
        ) : !student ? (
          <StudentAuthView
            initialMode={authMode}
            welcomeBonusCoins={welcomeBonusCoins}
            illustrationSrc={ONBOARDING_ILLUSTRATION}
            onRegister={handleRegister}
            onLogin={handleLogin}
            onRequestPasswordReset={handleRequestPasswordReset}
            onConfirmPasswordReset={handleConfirmPasswordReset}
          />
        ) : showRegistrationWelcome ? (
          <RegistrationWelcomeView
            student={student}
            illustrationSrc={ONBOARDING_ILLUSTRATION}
            onStartHomework={startFreshHomework}
          />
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
                if (session.status === 'processing') {
                  setPendingSessionId(session.id);
                  setWorkStep('processing');
                } else {
                  setPendingSessionId(null);
                  setWorkStep('result');
                }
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
              freeCoins={student.freeCoins}
              paidCoins={student.paidCoins}
              isAdFree={student.isAdFree}
              transactions={coinTx}
              loading={walletLoading}
              paymentMode={paymentMode}
              packages={coinPackages}
              solveCost={solveCostCoins}
              adRewardStatus={adRewardStatus}
              adStarting={adStarting}
              onWatchAd={handleStartAdReward}
              onCreateCheckout={handleCreateCheckout}
              onCheckOrderStatus={handleCheckOrderStatus}
              onCancelOrder={handleCancelOrder}
              onBackToStudy={() => setActiveView('work')}
            />
          </div>
        ) : workStep === 'compose' ? (
          /* Compact single-screen homework composer — fits cleanly inside 1 locked mobile viewport */
          <section className="animate-calm-enter mx-auto w-full max-w-2xl">
            <p className="text-xs font-semibold text-[#5B6472] sm:text-sm">
              {student.gradeLabel} · Kurikulum Merdeka ({student.fase})
            </p>
            <h1 className="mt-1 font-display text-2xl leading-snug text-[#182233] sm:text-3xl">
              Hai {student.name}, mau bikin PR apa hari ini?
            </h1>

            {/* Playful subject selector */}
            <div
              role="radiogroup"
              aria-label="Pilih mata pelajaran"
              className="mt-3.5 flex flex-wrap gap-2"
            >
              {student.subjects.map((subject) => {
                const isActive = activeSubject?.id === subject.id;
                return (
                  <button
                    key={subject.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() => {
                      setSelectedSubject(subject);
                      setInputError(null);
                      setSolveError(null);
                    }}
                    className={`playful-press min-h-[40px] rounded-2xl border px-3.5 py-1.5 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'border-[#EA580C] bg-[#F97316] text-white'
                        : 'border-[#F3DFC8] bg-white text-[#334155] hover:border-[#FB923C] hover:text-[#C2410C]'
                    }`}
                  >
                    {subject.shortLabel}
                  </button>
                );
              })}
            </div>

            {solveError && (
              <div
                className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
                role="alert"
              >
                <span>{solveError}</span>
                {needsAuth ? (
                  <button
                    type="button"
                    onClick={() => {
                      clearStoredSessionToken();
                      setStudent(null);
                      setNeedsAuth(false);
                      setSolveError(null);
                    }}
                    className="playful-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 py-1.5 text-sm font-bold text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Daftar Ulang
                  </button>
                ) : needsCoins ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {!student.isAdFree && (
                      <button
                        type="button"
                        disabled={adStarting}
                        onClick={handleStartAdFromComposer}
                        className="playful-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#059669] px-3.5 py-1.5 text-sm font-bold text-white hover:bg-[#047857] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <PlayCircle className="h-4 w-4" aria-hidden="true" />
                        Koin Gratis (+{AD_REWARD_COINS})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openCoinsTab}
                      className="playful-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 py-1.5 text-sm font-bold text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Coins className="h-4 w-4" />
                      Isi Koin
                    </button>
                  </div>
                ) : null}
              </div>
            )}

            {/* Unified composer card */}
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
              className={`mt-4 rounded-3xl bg-white p-4 shadow-[0_8px_24px_-12px_rgba(234,88,12,0.12)] ring-1 transition-colors sm:p-5 ${
                dragActive ? 'ring-2 ring-[#F97316] bg-[#FFF7ED]' : 'ring-[#F3DFC8]'
              }`}
            >
              <label
                htmlFor="homework-text"
                className="block font-display text-base text-[#182233] sm:text-lg"
              >
                OK, {student.name}. Foto soalnya, upload, atau ketik di sini:
              </label>

              {imageCompressing && (
                <div className="mt-3 rounded-2xl bg-[#FFFBF7] px-4 py-3 text-sm font-bold text-[#7C5A3E] ring-1 ring-[#F3DFC8]">
                  Mengoptimalkan foto biar cepat dibaca...
                </div>
              )}

              {imageDataUrl && !imageCompressing && (
                <div className="mt-3 flex items-center gap-2.5 rounded-2xl bg-[#FFFBF7] p-2.5 ring-1 ring-[#F3DFC8]">
                  <img
                    src={imageDataUrl}
                    alt="Pratinjau foto soal"
                    className="h-14 w-16 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#182233]">
                      Foto soal siap · {estimateDataUrlKb(imageDataUrl)} KB
                    </p>
                    <p className="text-xs text-[#5B6472]">Potong pas 1 soal biar makin akurat.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCropSource(imageDataUrl)}
                    className="playful-press inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[#F3DFC8] bg-white px-3 py-1.5 text-xs font-bold text-[#182233] hover:border-[#F97316] hover:text-[#C2410C] whitespace-nowrap cursor-pointer"
                  >
                    <Crop className="h-3.5 w-3.5 text-[#F97316]" aria-hidden="true" />
                    Potong
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageDataUrl(null)}
                    aria-label="Hapus foto"
                    className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl text-[#5B6472] hover:bg-[#FEE2E2] hover:text-[#DC2626] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <textarea
                id="homework-text"
                rows={3}
                value={questionText}
                onChange={(e) => {
                  setQuestionText(e.target.value);
                  if (!imageDataUrl) setInputMode('text');
                }}
                maxLength={4000}
                placeholder={
                  imageDataUrl
                    ? 'Catatan opsional (misal: kerjakan nomor 2 saja)...'
                    : activeSubject?.sampleQuestion || 'Ketik soal PR kamu di sini...'
                }
                className="mt-3 w-full resize-none rounded-2xl border border-[#F3DFC8] bg-[#FFFDF9] px-4 py-3 text-base leading-relaxed text-[#182233] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#F97316] focus:bg-white"
              />

              {inputError && (
                <p className="mt-2 text-sm font-bold text-[#B91C1C]" role="alert">
                  {inputError}
                </p>
              )}

              {/* Action toolbar inside composer */}
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCameraTrigger}
                    disabled={imageCompressing}
                    className="playful-press inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[#F3DFC8] bg-[#FFFBF7] px-3.5 py-2 text-sm font-bold text-[#182233] hover:border-[#F97316] hover:bg-[#FFF7ED] hover:text-[#C2410C] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
                    Foto
                  </button>

                  <button
                    type="button"
                    onClick={handleGalleryTrigger}
                    disabled={imageCompressing}
                    className="playful-press inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[#F3DFC8] bg-[#FFFBF7] px-3.5 py-2 text-sm font-bold text-[#182233] hover:border-[#F97316] hover:bg-[#FFF7ED] hover:text-[#C2410C] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                    {imageCompressing ? 'Memproses...' : 'Upload'}
                  </button>
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleFileUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </div>

                {student.coins < solveCostCoins ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {!student.isAdFree && (
                      <button
                        type="button"
                        disabled={adStarting}
                        onClick={handleStartAdFromComposer}
                        className="playful-press inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#059669] px-4 py-2 font-display text-sm text-white hover:bg-[#047857] disabled:opacity-60 whitespace-nowrap shrink-0 sm:text-base cursor-pointer"
                      >
                        <PlayCircle className="h-4 w-4" aria-hidden="true" />
                        Koin Gratis (+{adRewardStatus?.rewardCoins ?? AD_REWARD_COINS})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openCoinsTab}
                      className="playful-press inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#F97316] px-5 py-2 font-display text-sm text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 sm:text-base cursor-pointer"
                    >
                      <Coins className="h-4 w-4" />
                      Isi Koin
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={imageCompressing}
                    className="playful-press inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#F97316] px-5 py-2 font-display text-sm text-white shadow-[0_10px_20px_-10px_rgba(249,115,22,0.7)] hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 sm:text-base cursor-pointer"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Kerjain · {solveCostCoins} Koin
                  </button>
                )}
              </div>
            </form>
          </section>
        ) : workStep === 'processing' ? (
          /* Warm processing state */
          <section
            className="animate-calm-enter mx-auto w-full max-w-xl rounded-3xl bg-white p-6 text-center shadow-[0_8px_24px_-12px_rgba(234,88,12,0.12)] ring-1 ring-[#F3DFC8] sm:p-8"
            aria-live="polite"
          >
            <h1 className="font-display text-xl leading-snug text-[#182233] sm:text-2xl">
              Hi {student.name}, aku sedang mengerjakan PR kamu, jangan ditutup ya! Nanti jawabannya akan muncul di sini:
            </h1>

            <div className="mx-auto mt-4 max-w-[210px]">
              <IllustrationFrame
                src={playfulSolvingClouds}
                alt="Sedang menyusun pembahasan soal di meja belajar"
                fallbackLabel="Lagi nyusun jawaban buat kamu..."
              />
            </div>

            <div className="mx-auto mt-4 h-2 w-full max-w-xs overflow-hidden rounded-full bg-[#FFEDD5]">
              <div className="animate-gentle-progress h-full w-1/2 rounded-full bg-[#F97316]" />
            </div>

            <p className="mt-3 text-sm font-bold text-[#5B6472]">
              {processingSeconds < 6
                ? imageDataUrl
                  ? 'Lagi membaca tulisan di foto soalmu...'
                  : 'Lagi memahami soalmu...'
                : processingSeconds < 16
                  ? 'Lagi nyusun langkah penyelesaian yang gampang dimengerti...'
                  : 'Sebentar lagi beres, lagi merapikan jawabannya ya...'}
            </p>

            {(imageDataUrl || questionText.trim()) && (
              <div className="mx-auto mt-4 flex items-center gap-3 border-t border-[#ECE8DE] pt-3 text-left">
                {imageDataUrl && (
                  <img
                    src={imageDataUrl}
                    alt="Foto soal yang sedang diproses"
                    className="h-14 w-16 shrink-0 rounded-xl object-cover ring-1 ring-[#E7E2D8]"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold text-[#5B6472]">
                    {activeSubject?.shortLabel ?? ''}
                  </p>
                  {questionText.trim() && (
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#334155]">
                      {questionText.trim()}
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        ) : currentSession ? (
          /* Answer renders in place */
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
        </div>
      </main>

      {/* Pinned warm-ink floating bottom dock (never overlaps scrollable content) */}
      {student && !showRegistrationWelcome && (
        <BottomDock
          activeTab={dockActiveTab}
          coins={student.coins}
          onSelectWork={() => {
            setProfileOpen(false);
            setActiveView('work');
          }}
          onNewHomework={() => {
            setProfileOpen(false);
            startFreshHomework();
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
          setCropSource(dataUrl);
          setInputMode('camera');
          setInputError(null);
        }}
      />

      <ImageCropModal
        isOpen={Boolean(cropSource)}
        imageDataUrl={cropSource}
        onClose={() => setCropSource(null)}
        onApply={(cropped) => {
          setImageDataUrl(cropped);
          setCropSource(null);
        }}
      />

      {student && (
        <ProfileModal
          isOpen={profileOpen}
          appName={appName}
          student={student}
          onClose={() => setProfileOpen(false)}
          onSave={handleSaveProfile}
          onOpenCoins={openCoinsTab}
          onLogout={handleLogout}
          onDeleteAccount={handleDeleteAccount}
        />
      )}

      <RewardedAdModal
        isOpen={Boolean(adSession)}
        session={adSession}
        remainingAfterClaim={
          adRewardStatus && adSession
            ? Math.max(0, adRewardStatus.remainingToday - adSession.rewardCoins)
            : undefined
        }
        onClose={() => setAdSession(null)}
        onClaim={handleClaimAdReward}
      />
    </div>
  );
}

export default App;
