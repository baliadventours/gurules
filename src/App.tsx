import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Clock, Coins, UserRound } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { CameraCaptureModal, readAndCompressFile } from './components/CameraCaptureModal.tsx';
import { CameraPermissionSheet } from './components/CameraPermissionSheet.tsx';
import { CoinShopView } from './components/CoinShopView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import {
  HomeworkChatWorkspace,
  type PendingChatTurn,
} from './components/HomeworkChatWorkspace.tsx';
import { ImageCropModal } from './components/ImageCropModal.tsx';
import { MASCOT_IMAGES } from './components/MascotAssets.ts';
import { PreSolveAdModal } from './components/PreSolveAdModal.tsx';
import { ProfileModal } from './components/ProfileModal.tsx';
import { PublicLegalPage, type PublicLegalSection } from './components/PublicLegalPage.tsx';
import { QuizModal } from './components/QuizModal.tsx';
import { RewardedAdModal } from './components/RewardedAdModal.tsx';
import {
  RegistrationWelcomeView,
  StudentAuthView,
  type LoginPayload,
  type PasswordResetConfirmPayload,
  type RegisterPayload,
} from './components/StudentAuthView.tsx';
import {
  captureNativePhoto,
  getMobilePlatform,
  initNativeMobileShell,
  isNativeMobileApp,
  resolveApiUrl,
} from './lib/mobile.ts';
import {
  isNativeBillingConfigured,
  preloadNativeRewardedAd,
  purchaseNativeCoinPackage,
  showNativeRewardedAd,
} from './lib/nativeMonetization.ts';
import {
  AD_REWARD_COINS,
  AD_REWARD_WATCH_SECONDS,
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
  HomeworkQuizState,
  HomeworkSession,
  PaymentMethodId,
  PaymentOrder,
  QuizAttemptSummary,
  QuizLetter,
  StudentProfile,
  SubjectOption,
} from './shared/types.ts';

type ActiveView = 'work' | 'history' | 'coins';

const SESSION_TOKEN_STORAGE_KEY = 'pr_pintar_session_token';
const CAMERA_INTRO_STORAGE_KEY = 'guru_les_cam_intro_seen';
const FREE_AD_BREAK_GRACE_PRS = 2;
const PRE_SOLVE_AD_SECONDS = 15;

function getLocalPrCount(studentId: string): number {
  try {
    const raw = window.localStorage.getItem(`guru_les_pr_count_${studentId}`);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function setLocalPrCount(studentId: string, nextCount: number): void {
  try {
    window.localStorage.setItem(`guru_les_pr_count_${studentId}`, String(Math.max(0, nextCount)));
  } catch {
    // Ignore storage errors
  }
}

function isSafeHttpsUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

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
    // Ignore storage errors
  }
}

function clearStoredSessionToken(): void {
  try {
    window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function hasSeenCameraIntro(): boolean {
  try {
    return window.localStorage.getItem(CAMERA_INTRO_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

function markCameraIntroSeen(): void {
  try {
    window.localStorage.setItem(CAMERA_INTRO_STORAGE_KEY, '1');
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

  // Auth mode & post-registration celebration screen
  const [authMode, setAuthMode] = useState<'welcome' | 'register' | 'login'>('welcome');
  const [showRegistrationWelcome, setShowRegistrationWelcome] = useState(false);

  // Navigation
  const [activeView, setActiveView] = useState<ActiveView>('work');
  const [selectedSubject, setSelectedSubject] = useState<SubjectOption | null>(null);

  // Chat composer & attachments
  const [inputMode, setInputMode] = useState<HomeworkInputMode>('text');
  const [questionText, setQuestionText] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [imageCompressing, setImageCompressing] = useState(false);
  const [inputError, setInputError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraPermissionOpen, setCameraPermissionOpen] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Multi-turn chat thread (oldest -> newest; supports mid-chat photo solves + free follow-ups!)
  const [threadSessions, setThreadSessions] = useState<HomeworkSession[]>([]);
  const [pendingTurn, setPendingTurn] = useState<PendingChatTurn | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [processingSeconds, setProcessingSeconds] = useState(0);
  const [sendingFollowUpText, setSendingFollowUpText] = useState<string | null>(null);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [needsCoins, setNeedsCoins] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(false);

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
  const [adModalOpen, setAdModalOpen] = useState(false);
  const [adStartError, setAdStartError] = useState<string | null>(null);
  const [adStarting, setAdStarting] = useState(false);
  const [webAdDirectLink, setWebAdDirectLink] = useState<string | null>(null);
  const [adWatchSeconds, setAdWatchSeconds] = useState<number>(AD_REWARD_WATCH_SECONDS);
  const [adRewardCoinsAmount, setAdRewardCoinsAmount] = useState<number>(AD_REWARD_COINS);
  const [preSolveAdOpen, setPreSolveAdOpen] = useState(false);

  // Profile modal
  const [profileOpen, setProfileOpen] = useState(false);
  const [quizSession, setQuizSession] = useState<HomeworkSession | null>(null);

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

  // Native iOS/Android back button support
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
    if (cameraPermissionOpen) {
      setCameraPermissionOpen(false);
      return true;
    }
    if (cameraOpen) {
      setCameraOpen(false);
      return true;
    }
    if (adModalOpen || adSession) {
      setAdModalOpen(false);
      setAdSession(null);
      setAdStartError(null);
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
    return false;
  };

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let active = true;
    void initNativeMobileShell(() => androidBackHandlerRef.current()).then((fn) => {
      if (active) cleanup = fn;
      else fn();
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  const loadRuntimeConfig = useCallback(async () => {
    try {
      const isNative = isNativeMobileApp();
      const cfg = await apiRequest<{
        appName?: string;
        packages?: CoinPackage[];
        solveCost?: number;
        welcomeBonus?: number;
        adRewardCoins?: number;
        adRewardWatchSeconds?: number;
        adDirectLink?: string | null;
        paymentMode?: 'sandbox-preview' | 'binderpay';
      }>(isNative ? '/api/coins/packages?platform=native' : '/api/coins/packages');
      if (cfg.appName && cfg.appName !== 'PR Pintar') setAppName(cfg.appName);
      if (Array.isArray(cfg.packages) && cfg.packages.length > 0) setCoinPackages(cfg.packages);
      if (typeof cfg.solveCost === 'number' && cfg.solveCost >= 1) setSolveCostCoins(cfg.solveCost);
      if (typeof cfg.welcomeBonus === 'number' && cfg.welcomeBonus >= 0) {
        setWelcomeBonusCoins(cfg.welcomeBonus);
      }
      if (typeof cfg.adRewardCoins === 'number' && cfg.adRewardCoins >= 1) {
        setAdRewardCoinsAmount(cfg.adRewardCoins);
      }
      if (typeof cfg.adRewardWatchSeconds === 'number' && cfg.adRewardWatchSeconds >= 5) {
        setAdWatchSeconds(cfg.adRewardWatchSeconds);
      }
      if (!isNative) {
        setWebAdDirectLink(isSafeHttpsUrl(cfg.adDirectLink) ? cfg.adDirectLink! : null);
      } else {
        setWebAdDirectLink(null);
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
                  typeof walletData.freeCoins === 'number' ? walletData.freeCoins : prev.freeCoins,
                paidCoins:
                  typeof walletData.paidCoins === 'number' ? walletData.paidCoins : prev.paidCoins,
                isAdFree:
                  typeof walletData.isAdFree === 'boolean' ? walletData.isAdFree : prev.isAdFree,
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
        // Show welcome screen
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

  // Preload native AdMob rewarded video ad when student is signed in
  // (and keep historySessions warm so the 2 ad-free PR grace counter is accurate)
  useEffect(() => {
    if (!student?.id) return;
    if (isNativeMobileApp()) {
      void preloadNativeRewardedAd(student.id);
    }
    void loadHistory();
  }, [student?.id, loadHistory]);

  const activeSubject = selectedSubject ?? student?.subjects[0] ?? null;

  const completeStudentSession = useCallback(
    (profile: StudentProfile, sessionToken: string | undefined, isFreshRegistration: boolean) => {
      setStoredSessionToken(sessionToken);
      setStudent(profile);
      setSelectedSubject(profile.subjects[0] ?? null);
      setShowRegistrationWelcome(isFreshRegistration);
      setActiveView('work');
      setThreadSessions([]);
      setPendingTurn(null);
      setPendingSessionId(null);
      setQuestionText('');
      setImageDataUrl(null);
      setNeedsAuth(false);
      setSolveError(null);
    },
    []
  );

  const handleRegister = useCallback(
    async (payload: RegisterPayload) => {
      const data = await apiRequest<{ student: StudentProfile; sessionToken?: string }>(
        '/api/student/register',
        { method: 'POST', body: JSON.stringify(payload) }
      );
      completeStudentSession(data.student, data.sessionToken, true);
    },
    [completeStudentSession]
  );

  const handleLogin = useCallback(
    async (payload: LoginPayload) => {
      const data = await apiRequest<{ student: StudentProfile; sessionToken?: string }>(
        '/api/student/login',
        { method: 'POST', body: JSON.stringify(payload) }
      );
      completeStudentSession(data.student, data.sessionToken, false);
    },
    [completeStudentSession]
  );

  const handleRequestPasswordReset = useCallback(async (whatsapp: string) => {
    return apiRequest<{ ok: boolean; cooldownSeconds?: number; expiresInSeconds?: number }>(
      '/api/student/password-reset/request',
      { method: 'POST', body: JSON.stringify({ whatsapp }) }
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

  const resetClientSessionState = (nextAuthMode: 'welcome' | 'register' | 'login') => {
    clearStoredSessionToken();
    setStudent(null);
    setShowRegistrationWelcome(false);
    setAuthMode(nextAuthMode);
    setActiveView('work');
    setSelectedSubject(null);
    setQuestionText('');
    setImageDataUrl(null);
    setThreadSessions([]);
    setPendingTurn(null);
    setPendingSessionId(null);
    setSendingFollowUpText(null);
    setHistorySessions([]);
    setCoinTx([]);
    setAdRewardStatus(null);
    setAdSession(null);
    setAdModalOpen(false);
    setAdStartError(null);
    setPreSolveAdOpen(false);
    setNeedsAuth(false);
    setSolveError(null);
    setInputError(null);
  };

  const handleLogout = async () => {
    await apiRequest('/api/student/logout', { method: 'POST' }).catch(() => {});
    resetClientSessionState('welcome');
  };

  const handleDeleteAccount = async (password: string) => {
    await apiRequest<{ ok: boolean }>('/api/student/me', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    });
    resetClientSessionState('welcome');
  };

  // Poll background solve job smoothly while keeping chat trace live
  useEffect(() => {
    if (!pendingSessionId || !pendingTurn) return;

    let cancelled = false;
    let transientFailures = 0;
    let pollTimer: number | null = null;
    const startedAt = pendingTurn.startedAt || Date.now();
    setProcessingSeconds(Math.floor((Date.now() - startedAt) / 1000));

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
          setPendingTurn(null);
          setThreadSessions((prev) => [
            ...prev.filter((item) => item.id !== data.session.id),
            data.session,
          ]);
          setHistorySessions((prev) => [
            data.session,
            ...prev.filter((item) => item.id !== data.session.id),
          ]);
          return;
        }

        if (data.session.status === 'error') {
          setPendingSessionId(null);
          setPendingTurn(null);
          setPreSolveAdOpen(false);
          setSolveError(
            data.session.errorMessage ||
              'Gagal ngerjain soal. Tenang, koinmu balik otomatis — coba lagi ya!'
          );
          return;
        }
      } catch {
        transientFailures += 1;
        if (transientFailures >= 6) {
          if (!cancelled) {
            setPendingSessionId(null);
            setPendingTurn(null);
            setPreSolveAdOpen(false);
            setSolveError(
              'Koneksi terputus saat menunggu jawaban. Cek Riwayat sebentar lagi atau coba kirim ulang ya!'
            );
          }
          return;
        }
      }

      if (!cancelled) {
        pollTimer = window.setTimeout(pollOnce, 1500);
      }
    };

    pollTimer = window.setTimeout(pollOnce, 1100);

    return () => {
      cancelled = true;
      window.clearInterval(tickTimer);
      if (pollTimer !== null) window.clearTimeout(pollTimer);
    };
  }, [pendingSessionId, pendingTurn]);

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

  const openRealCamera = () => {
    if (isNativeMobileApp()) {
      void handleNativePhotoPick('camera');
      return;
    }
    setInputMode('camera');
    setCameraOpen(true);
  };

  const handleCameraTrigger = () => {
    if (!hasSeenCameraIntro()) {
      setCameraPermissionOpen(true);
      return;
    }
    openRealCamera();
  };

  const handleGalleryTrigger = () => {
    if (isNativeMobileApp()) {
      void handleNativePhotoPick('gallery');
      return;
    }
    uploadInputRef.current?.click();
  };

  /**
   * Unified chat submit:
   * - Image attached OR fresh thread -> solve new HomeworkSession (/api/homework/solve)
   *   and append cleanly to threadSessions (mid-chat multi-photo support!)
   * - Text only while threadSessions has a solved session -> free follow-up (/api/homework/:id/followup)
   */
  const handleSubmitChatMessage = async (overrideText?: string) => {
    if (!student || !activeSubject || imageCompressing || pendingTurn || sendingFollowUpText) {
      return;
    }
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);
    setNeedsAuth(false);

    const isOverride = typeof overrideText === 'string';
    const trimmedText = (isOverride ? overrideText : questionText).trim();
    const attachedImage = isOverride ? null : imageDataUrl;

    if (!trimmedText && !attachedImage) {
      setInputError('Ketik soalnya atau lampirkan foto dulu ya.');
      return;
    }

    const latestSolved =
      threadSessions.length > 0 ? threadSessions[threadSessions.length - 1] : null;

    // 1. Free text follow-up inside existing chat thread
    if (!attachedImage && latestSolved && latestSolved.status === 'done') {
      setSendingFollowUpText(trimmedText);
      setQuestionText('');
      try {
        const data = await apiRequest<{ followUps: HomeworkSession['followUps'] }>(
          `/api/homework/${encodeURIComponent(latestSolved.id)}/followup`,
          {
            method: 'POST',
            body: JSON.stringify({ question: trimmedText }),
          }
        );
        const updatedFollowUps = Array.isArray(data.followUps) ? data.followUps : [];
        const now = new Date().toISOString();
        setThreadSessions((prev) =>
          prev.map((item) =>
            item.id === latestSolved.id
              ? { ...item, followUps: updatedFollowUps, updatedAt: now }
              : item
          )
        );
        setHistorySessions((prev) =>
          prev.map((item) =>
            item.id === latestSolved.id
              ? { ...item, followUps: updatedFollowUps, updatedAt: now }
              : item
          )
        );
      } catch (err) {
        setQuestionText(trimmedText);
        if (err instanceof ApiError && err.status === 401) {
          clearStoredSessionToken();
          setNeedsAuth(true);
        }
        setSolveError(
          err instanceof Error ? err.message : 'Gagal mengirim pertanyaan lanjutan. Coba lagi ya!'
        );
      } finally {
        setSendingFollowUpText(null);
      }
      return;
    }

    // 2. Solve new question (or new photo attached mid-chat!)
    if (student.coins < solveCostCoins) {
      setNeedsCoins(true);
      setSolveError(
        `Koin kamu tinggal ${student.coins} (butuh ${solveCostCoins} Koin). Isi koin atau tonton iklan dulu yuk!`
      );
      return;
    }

    const effectiveMode: HomeworkInputMode = attachedImage
      ? inputMode === 'camera'
        ? 'camera'
        : 'upload'
      : 'text';

    const tempTurn: PendingChatTurn = {
      id: `pending_${Date.now()}`,
      subject: activeSubject.name,
      questionText: trimmedText,
      imageDataUrl: attachedImage,
      startedAt: Date.now(),
    };

    const priorPrCount = Math.max(historySessions.length, getLocalPrCount(student.id));
    const shouldShowPreSolveAd = !student.isAdFree && priorPrCount >= FREE_AD_BREAK_GRACE_PRS;
    setLocalPrCount(student.id, priorPrCount + 1);

    setPendingTurn(tempTurn);
    setProcessingSeconds(0);
    setQuestionText('');
    setImageDataUrl(null);
    if (shouldShowPreSolveAd) {
      setPreSolveAdOpen(true);
    }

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
            imageDataUrl: attachedImage ?? undefined,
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

      setPendingTurn(null);
      setThreadSessions((prev) => [
        ...prev.filter((item) => item.id !== data.session.id),
        data.session,
      ]);
      setHistorySessions((prev) => [
        data.session,
        ...prev.filter((item) => item.id !== data.session.id),
      ]);
    } catch (err) {
      setPendingTurn(null);
      setPreSolveAdOpen(false);
      setLocalPrCount(student.id, priorPrCount);
      setQuestionText(trimmedText);
      if (attachedImage) setImageDataUrl(attachedImage);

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
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    await apiRequest(`/api/homework/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
    setHistorySessions((prev) => prev.filter((item) => item.id !== sessionId));
    setThreadSessions((prev) => prev.filter((item) => item.id !== sessionId));
  };

  const handleClaimAdReward = useCallback(
    async (sessionId: string) => {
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
      if (data.status) setAdRewardStatus(data.status);
      setAdModalOpen(false);
      setAdSession(null);
      setAdStartError(null);
      if (data.coins >= solveCostCoins) {
        setNeedsCoins(false);
        setSolveError(null);
      }
    },
    [solveCostCoins]
  );

  const handleStartAdReward = useCallback(async () => {
    const isNative = isNativeMobileApp();
    setAdStartError(null);

    if (isNative) {
      if (!student) {
        throw new Error('Yuk masuk dulu sebelum nonton iklan ya.');
      }
      setAdStarting(true);
      try {
        const startedAtMs = Date.now();
        // Start server session & open preloaded AdMob video immediately in parallel
        const sessionPromise = apiRequest<AdRewardSessionStart>('/api/coins/ad-reward/start', {
          method: 'POST',
          body: JSON.stringify({ platform: 'native' }),
        });
        const adResult = await showNativeRewardedAd(student.id);
        const session = await sessionPromise;
        if (!adResult.rewarded) {
          throw new Error('Tonton iklannya sampai selesai dulu ya biar koinnya masuk!');
        }
        // Respect server-side minimum watch duration if a short test ad finishes early
        const elapsedMs = Date.now() - startedAtMs;
        const requiredMs = Math.max(5, session.watchSeconds) * 1000;
        if (elapsedMs < requiredMs) {
          await new Promise<void>((resolve) =>
            window.setTimeout(resolve, requiredMs - elapsedMs)
          );
        }
        await handleClaimAdReward(session.sessionId);
      } finally {
        setAdStarting(false);
      }
      return;
    }

    // WEB: Open cached Monetag Direct Link synchronously inside the click gesture
    // (avoids popup blockers & eliminates waiting for "Menyiapkan...") AND show modal immediately!
    if (isSafeHttpsUrl(webAdDirectLink)) {
      try {
        window.open(webAdDirectLink!, '_blank', 'noopener,noreferrer');
      } catch {
        // Fallback link remains available inside RewardedAdModal
      }
    }
    setAdSession(null);
    setAdModalOpen(true);
    setAdStarting(true);

    try {
      const session = await apiRequest<AdRewardSessionStart>('/api/coins/ad-reward/start', {
        method: 'POST',
        body: JSON.stringify({ platform: 'web' }),
      });
      setAdSession(session);
      if (isSafeHttpsUrl(session.adUrl)) {
        setWebAdDirectLink(session.adUrl!);
      }
    } catch (err) {
      setAdStartError(
        err instanceof Error
          ? err.message
          : 'Belum bisa membuka sesi iklan sekarang. Coba sebentar lagi ya!'
      );
    } finally {
      setAdStarting(false);
    }
  }, [student, webAdDirectLink, handleClaimAdReward]);

  const handleStartAdFromChat = useCallback(async () => {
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

  const handleNativePurchase = useCallback(
    async (packageId: string): Promise<{ purchased: boolean; cancelled?: boolean; synced: boolean }> => {
      if (!student) {
        throw new Error('Yuk masuk dulu sebelum beli koin ya.');
      }
      const prevCoins = student.coins;
      const result = await purchaseNativeCoinPackage(student.id, packageId);
      if (!result.purchased) {
        return { purchased: false, cancelled: result.cancelled, synced: false };
      }

      // Wait briefly for the server-side RevenueCat webhook to credit coins in D1
      let synced = false;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
        try {
          const walletData = await apiRequest<{
            coins: number;
            freeCoins?: number;
            paidCoins?: number;
            isAdFree?: boolean;
            transactions: CoinTransaction[];
          }>('/api/coins/wallet');
          if (walletData.coins > prevCoins) {
            setCoinTx(Array.isArray(walletData.transactions) ? walletData.transactions : []);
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
            setNeedsCoins(false);
            setSolveError(null);
            synced = true;
            break;
          }
        } catch {
          // Keep polling gently
        }
      }
      if (!synced) {
        await loadWallet();
      }
      return { purchased: true, synced };
    },
    [student, loadWallet]
  );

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
        setCoinTx((prev) => [
          data.transaction!,
          ...prev.filter((t) => t.id !== data.transaction!.id),
        ]);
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
      setCoinTx((prev) => [
        data.transaction!,
        ...prev.filter((t) => t.id !== data.transaction!.id),
      ]);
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
    void loadHistory();
  };

  const openCoinsTab = () => {
    setShowRegistrationWelcome(false);
    setActiveView('coins');
    void loadWallet();
    void loadRuntimeConfig();
    if (isNativeMobileApp() && student?.id) {
      void preloadNativeRewardedAd(student.id);
    }
  };

  const startFreshChat = () => {
    setShowRegistrationWelcome(false);
    setPendingSessionId(null);
    setPendingTurn(null);
    setThreadSessions([]);
    setSendingFollowUpText(null);
    setActiveView('work');
    setQuestionText('');
    setImageDataUrl(null);
    setInputError(null);
    setSolveError(null);
    setNeedsCoins(false);
  };

  // Legal public routes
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

  // Admin dashboard route (unchanged!)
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

  // Warm splash booting state
  if (booting) {
    return (
      <div className="bolo-chat-canvas flex h-[100dvh] w-full flex-col items-center justify-center p-6 text-center">
        <img
          src={MASCOT_IMAGES.thinking}
          alt={appName}
          className="animate-mascot-breathe h-32 w-32 object-contain mascot-shadow-soft"
        />
        <p className="mt-2 font-display text-sm font-bold text-[#7C5A3E]">
          Menyiapkan ruang belajarmu...
        </p>
      </div>
    );
  }

  // Unauthenticated Welcome / Register / Login / Forgot Flow (full-bleed Bolo UI)
  if (!student) {
    return (
      <StudentAuthView
        initialMode={authMode}
        appName={appName}
        welcomeBonusCoins={welcomeBonusCoins}
        onRegister={handleRegister}
        onLogin={handleLogin}
        onRequestPasswordReset={handleRequestPasswordReset}
        onConfirmPasswordReset={handleConfirmPasswordReset}
      />
    );
  }

  // Post-registration celebration screen
  if (showRegistrationWelcome) {
    return (
      <RegistrationWelcomeView
        student={student}
        onStartHomework={startFreshChat}
      />
    );
  }

  return (
    <>
      {/* Hidden gallery file input shared across chat & subviews */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFileUpload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {activeView === 'work' ? (
        <HomeworkChatWorkspace
          appName={appName}
          student={student}
          activeSubject={activeSubject}
          subjects={student.subjects}
          onSelectSubject={(subj) => {
            setSelectedSubject(subj);
            setInputError(null);
            setSolveError(null);
          }}
          threadSessions={threadSessions}
          pendingTurn={pendingTurn}
          processingSeconds={processingSeconds}
          sendingFollowUpText={sendingFollowUpText}
          questionText={questionText}
          onQuestionTextChange={setQuestionText}
          imageDataUrl={imageDataUrl}
          imageCompressing={imageCompressing}
          onClearImage={() => setImageDataUrl(null)}
          onOpenCrop={() => {
            if (imageDataUrl) setCropSource(imageDataUrl);
          }}
          onTriggerCamera={handleCameraTrigger}
          onTriggerGallery={handleGalleryTrigger}
          onSubmitMessage={() => handleSubmitChatMessage()}
          onQuickFollowUp={(prompt) => handleSubmitChatMessage(prompt)}
          onStartQuiz={(sess) => setQuizSession(sess)}
          solveCostCoins={solveCostCoins}
          needsCoins={needsCoins}
          needsAuth={needsAuth}
          solveError={solveError}
          inputError={inputError}
          adRewardStatus={adRewardStatus}
          adStarting={adStarting}
          defaultAdRewardCoins={AD_REWARD_COINS}
          onStartAd={() => void handleStartAdFromChat()}
          onOpenCoins={openCoinsTab}
          onOpenHistory={openHistoryTab}
          onOpenProfile={() => setProfileOpen(true)}
          onStartNewChat={startFreshChat}
          onRelogin={() => resetClientSessionState('login')}
          onFileDrop={(file) => void handleFileUpload(file)}
        />
      ) : (
        /* Harmonized sub-views: Riwayat & Beli Koin with clean Bolo floating header */
        <div className="bolo-chat-canvas flex h-[100dvh] w-full flex-col overflow-hidden text-[#1C1612]">
          <header className="z-30 shrink-0 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
            <div className="mx-auto flex h-12 max-w-3xl items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveView('work')}
                aria-label="Kembali ke chat"
                className="playful-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#1C1612] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF9F2] cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              <span className="font-display text-base font-bold text-[#1C1612]">
                {activeView === 'history' ? 'Riwayat PR' : 'Koin & Top-Up'}
              </span>

              <div className="flex items-center gap-2 shrink-0">
                {activeView === 'history' ? (
                  <button
                    type="button"
                    onClick={openCoinsTab}
                    className="playful-press inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-extrabold text-[#9A3412] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF7ED] cursor-pointer"
                  >
                    <Coins className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
                    <span className="tabular-nums">{student.coins}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openHistoryTab}
                    aria-label="Riwayat PR"
                    className="playful-press flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#1C1612] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF9F2] cursor-pointer"
                  >
                    <Clock className="h-[19px] w-[19px]" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  aria-label="Profil & Pengaturan"
                  className="playful-press flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#1C1612] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF9F2] cursor-pointer"
                >
                  <UserRound className="h-[19px] w-[19px]" aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6">
              {activeView === 'history' ? (
                <HistoryView
                  studentName={student.name}
                  sessions={historySessions}
                  loading={historyLoading}
                  error={historyError}
                  onOpenSession={(session) => {
                    setThreadSessions([session]);
                    setPendingTurn(null);
                    setPendingSessionId(
                      session.status === 'processing' ? session.id : null
                    );
                    if (session.status === 'processing') {
                      setPendingTurn({
                        id: session.id,
                        subject: session.subject,
                        questionText: session.questionText,
                        imageDataUrl: session.imageUrl ?? null,
                        startedAt: Date.now(),
                      });
                    }
                    const matched = student.subjects.find(
                      (s) => s.name.toLowerCase() === session.subject.toLowerCase()
                    );
                    if (matched) setSelectedSubject(matched);
                    setActiveView('work');
                  }}
                  onDeleteSession={handleDeleteSession}
                  onStartNew={startFreshChat}
                />
              ) : (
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
                  isNativeApp={isNativeMobileApp()}
                  nativePlatform={getMobilePlatform()}
                  nativeBillingConfigured={isNativeBillingConfigured()}
                  onWatchAd={handleStartAdReward}
                  onNativePurchase={handleNativePurchase}
                  onCreateCheckout={handleCreateCheckout}
                  onCheckOrderStatus={handleCheckOrderStatus}
                  onCancelOrder={handleCancelOrder}
                  onBackToStudy={() => setActiveView('work')}
                />
              )}
            </div>
          </main>
        </div>
      )}

      {/* Friendly First-Time Camera Permission Screen (IMG_7204 style) */}
      <CameraPermissionSheet
        isOpen={cameraPermissionOpen}
        onAllow={() => {
          markCameraIntroSeen();
          setCameraPermissionOpen(false);
          openRealCamera();
        }}
        onDismiss={() => {
          markCameraIntroSeen();
          setCameraPermissionOpen(false);
        }}
      />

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

      <PreSolveAdModal
        isOpen={preSolveAdOpen}
        solveInProgress={Boolean(pendingTurn || pendingSessionId)}
        durationSeconds={PRE_SOLVE_AD_SECONDS}
        webAdUrl={isNativeMobileApp() ? null : webAdDirectLink}
        isNativeApp={isNativeMobileApp()}
        onPlayNativeAd={
          isNativeMobileApp() && student
            ? async () => {
                await showNativeRewardedAd(student.id);
              }
            : undefined
        }
        onBuyCoins={() => {
          setPreSolveAdOpen(false);
          openCoinsTab();
        }}
        onContinue={() => setPreSolveAdOpen(false)}
      />

      <RewardedAdModal
        isOpen={adModalOpen}
        session={adSession}
        starting={adStarting}
        fallbackRewardCoins={adRewardStatus?.rewardCoins ?? adRewardCoinsAmount}
        fallbackWatchSeconds={adRewardStatus?.watchSeconds ?? adWatchSeconds}
        fallbackAdUrl={isNativeMobileApp() ? null : webAdDirectLink}
        startError={adStartError}
        remainingAfterClaim={
          adRewardStatus
            ? Math.max(
                0,
                adRewardStatus.remainingToday -
                  (adSession?.rewardCoins ?? adRewardStatus.rewardCoins ?? adRewardCoinsAmount)
              )
            : undefined
        }
        onClose={() => {
          setAdModalOpen(false);
          setAdSession(null);
          setAdStartError(null);
        }}
        onClaim={handleClaimAdReward}
      />

      <QuizModal
        isOpen={Boolean(quizSession)}
        session={quizSession}
        studentName={student.name}
        onClose={() => setQuizSession(null)}
        onGenerateQuiz={async (sessionId, forceNew) => {
          const data = await apiRequest<{ quiz: HomeworkQuizState }>(
            `/api/homework/${encodeURIComponent(sessionId)}/quiz/generate`,
            {
              method: 'POST',
              body: JSON.stringify({ forceNew }),
              timeoutMs: 45_000,
            }
          );
          return data.quiz;
        }}
        onCompleteQuiz={async (sessionId, payload) => {
          return apiRequest<{
            summary: QuizAttemptSummary;
            quiz: HomeworkQuizState;
            coins: number;
            freeCoins: number;
            paidCoins: number;
          }>(`/api/homework/${encodeURIComponent(sessionId)}/quiz/complete`, {
            method: 'POST',
            body: JSON.stringify(payload as {
              answers: Array<{ questionId: string; selectedLetter: QuizLetter }>;
              isRetryWrongOnly: boolean;
            }),
          });
        }}
        onSessionUpdated={(sessionId, updatedQuiz: HomeworkQuizState, coinsUpdate) => {
          const now = new Date().toISOString();
          setThreadSessions((prev) =>
            prev.map((item) =>
              item.id === sessionId
                ? { ...item, quiz: updatedQuiz, updatedAt: now }
                : item
            )
          );
          setHistorySessions((prev) =>
            prev.map((item) =>
              item.id === sessionId
                ? { ...item, quiz: updatedQuiz, updatedAt: now }
                : item
            )
          );
          setQuizSession((prev) =>
            prev && prev.id === sessionId
              ? { ...prev, quiz: updatedQuiz, updatedAt: now }
              : prev
          );
          if (coinsUpdate) {
            setStudent((prev) =>
              prev
                ? {
                    ...prev,
                    coins: coinsUpdate.coins,
                    freeCoins: coinsUpdate.freeCoins,
                    paidCoins: coinsUpdate.paidCoins,
                  }
                : prev
            );
          }
        }}
      />
    </>
  );
}

export default App;
