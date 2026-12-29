import React, { useState, useEffect } from 'react';
import {
  UserProfile,
  EducationStage,
  EDUCATION_CATALOG,
  SMK_MAJORS,
  SolvedHistoryItem,
  MonetagConfig,
  SUBJECT_LIST,
  SubjectItem,
  RUANG_MURID_SUMBER_BELAJAR,
  RUANG_MURID_BANK_SOAL,
} from './types';
import { COIN_CONFIG, HomeworkTaskType } from './config/coinConfig';
import { OfflineIndicator } from './hooks/usePWAInstall';
import {
  loadMonetagConfig,
  useMonetagScriptInjector,
  MonetagRewardedAdModal,
} from './components/MonetagAdSystem';
import { ScannerCropTool } from './components/ScannerCropTool';
import { OutOfCoinsModal, TopUpGateway } from './components/TopUpGateway';
import { SolutionViewer } from './components/SolutionViewer';
import { NativeOnboardingAuth } from './components/NativeOnboardingAuth';
import { SuperadminAgentPool } from './components/SuperadminAgentPool';
import { CoinTransferModal } from './components/CoinTransferModal';
import { syncUserToFirestore } from './firebase';
import {
  Camera,
  User as UserIcon,
  LogOut,
  Play,
  BookOpen,
  Sparkles,
  Send,
  Copy,
  Check,
  Home,
  History,
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  Languages,
  TrendingUp,
  Cpu,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  Crown,
  ChevronDown,
  FileEdit,
  Plus,
} from 'lucide-react';

const USER_STORAGE_KEY = 'prpintar_active_user_v1';
const HISTORY_STORAGE_KEY = 'prpintar_solved_history_v1';

type BottomNavTab = 'beranda' | 'riwayat' | 'belajar' | 'profil';
type BelajarSubView = 'solver' | 'wallet';
type RiwayatSubTab = 'history' | 'bank_soal';

const SUBJECT_VISUAL_THEMES: Record<
  string,
  {
    cardBg: string;
    iconColor: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  matematika: { cardBg: 'bg-[#FCEEE2]', iconColor: 'text-orange-600', icon: Calculator },
  fisika: { cardBg: 'bg-[#DFEFF2]', iconColor: 'text-cyan-700', icon: Atom },
  kimia: { cardBg: 'bg-[#E9F5E8]', iconColor: 'text-emerald-700', icon: FlaskConical },
  biologi: { cardBg: 'bg-[#DCE5B7]/65', iconColor: 'text-lime-800', icon: Dna },
  bindo: { cardBg: 'bg-[#FCEEE2]', iconColor: 'text-rose-600', icon: BookOpen },
  bing: { cardBg: 'bg-[#EFEBF9]', iconColor: 'text-purple-700', icon: Languages },
  ekonomi: { cardBg: 'bg-[#DFEFF2]', iconColor: 'text-teal-700', icon: TrendingUp },
  smk_produktif: { cardBg: 'bg-[#E9F5E8]', iconColor: 'text-emerald-800', icon: Cpu },
};

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem(USER_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as UserProfile) : null;
    } catch {
      return null;
    }
  });

  const [showEntrySplash, setShowEntrySplash] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<BottomNavTab>('beranda');
  const [belajarSubView, setBelajarSubView] = useState<BelajarSubView>('solver');
  const [riwayatSubTab, setRiwayatSubTab] = useState<RiwayatSubTab>('history');
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);

  const [selectedSubject, setSelectedSubject] = useState<SubjectItem>(SUBJECT_LIST[0]);
  const [scannerInitialMode, setScannerInitialMode] = useState<
    'camera_scan' | 'text_input' | 'homework_aid'
  >('text_input');
  const [scannerInitialTaskType, setScannerInitialTaskType] =
    useState<HomeworkTaskType>('text_simple');

  const [history, setHistory] = useState<SolvedHistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SolvedHistoryItem[]) : [];
    } catch {
      return [];
    }
  });
  const [activeSolution, setActiveSolution] = useState<SolvedHistoryItem | null>(null);
  const [openedFromHistory, setOpenedFromHistory] = useState<boolean>(false);
  const [isSolving, setIsSolving] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [refundBannerMsg, setRefundBannerMsg] = useState<string | null>(null);

  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showOutOfCoinsModal, setShowOutOfCoinsModal] = useState(false);
  const [showRewardedAdModal, setShowRewardedAdModal] = useState(false);
  const [monetagConfig] = useState<MonetagConfig>(() => loadMonetagConfig());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [dailyLimitInput, setDailyLimitInput] = useState<number>(
    user?.dailyCoinLimit || COIN_CONFIG.DEFAULT_DAILY_COIN_LIMIT
  );

  useMonetagScriptInjector(monetagConfig, Boolean(user?.isVip));

  const updateAndPersistUser = (updated: UserProfile | null) => {
    setUser(updated);
    if (updated?.dailyCoinLimit) {
      setDailyLimitInput(updated.dailyCoinLimit);
    }
    try {
      if (updated) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updated));
      } else {
        localStorage.removeItem(USER_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const updateAndPersistHistory = (items: SolvedHistoryItem[]) => {
    setHistory(items);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const idOrPhone = user?.bantuprId || user?.id || user?.phone;
    if (idOrPhone) {
      fetch(`/api/user/${encodeURIComponent(idOrPhone)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.user) {
            updateAndPersistUser(data.user);
          }
        })
        .catch(() => {});

      fetch(`/api/history/${encodeURIComponent(idOrPhone)}`, {
        headers: { 'x-user-id': idOrPhone },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.history && Array.isArray(data.history) && data.history.length > 0) {
            updateAndPersistHistory(data.history);
          }
        })
        .catch(() => {});
    }
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleCopyUserId = () => {
    if (!user?.bantuprId) return;
    navigator.clipboard.writeText(user.bantuprId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleUpdateEducationOrLimit = async (updates: {
    stage?: EducationStage;
    grade?: string;
    smkMajor?: string;
    dailyCoinLimit?: number;
  }) => {
    if (!user) return;
    const nextStage = updates.stage || (user.educationStage as EducationStage) || 'SMP';
    const nextGrade =
      updates.grade ||
      (updates.stage ? EDUCATION_CATALOG[updates.stage].grades[0] : user.educationGrade);
    const nextMajor = updates.smkMajor !== undefined ? updates.smkMajor : user.smkMajor;
    const nextLimit = updates.dailyCoinLimit ?? user.dailyCoinLimit;

    try {
      const res = await fetch('/api/user/education', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: user.bantuprId || user.id || user.phone,
          educationStage: nextStage,
          educationGrade: nextGrade,
          smkMajor: nextMajor,
          dailyCoinLimit: nextLimit,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        updateAndPersistUser(data.user);
        showToast('Pengaturan profil berhasil disimpan!');
        return;
      }
    } catch {
      // fallback
    }
    updateAndPersistUser({
      ...user,
      educationStage: nextStage,
      educationGrade: nextGrade,
      smkMajor: nextMajor,
      dailyCoinLimit: nextLimit,
    });
    showToast('Pengaturan profil diperbarui!');
  };

  const handleClaimRewardedAdCoins = async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/wallet/reward-ad', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: user.bantuprId || user.id || user.phone,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        updateAndPersistUser(data.user);
        showToast(data.message || `+${COIN_CONFIG.REWARD_AD_BONUS_COINS} Koin Bonus masuk!`);
      }
    } catch {
      const added = COIN_CONFIG.REWARD_AD_BONUS_COINS;
      updateAndPersistUser({
        ...user,
        bonusCoins: (user.bonusCoins || 0) + added,
        coins: user.coins + added,
      });
      showToast(`+${added} Koin Bonus ditambahkan!`);
    }
  };

  const handleSolveQuestion = async (payload: {
    taskType: HomeworkTaskType;
    croppedDataUrl?: string;
    mimeType?: string;
    textQuestion?: string;
    subject: string;
    additionalContext: string;
    forceDemoMode?: boolean;
    simulateProviderFailure?: boolean;
  }) => {
    if (!user) return;

    setIsSolving(true);
    setSolveError(null);
    setRefundBannerMsg(null);
    setOpenedFromHistory(false);

    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const res = await fetch('/api/tutor/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: user.bantuprId || user.id || user.phone,
          requestId,
          taskType: payload.taskType,
          imageBase64: payload.croppedDataUrl,
          mimeType: payload.mimeType,
          textQuestion: payload.textQuestion,
          subject: payload.subject,
          educationGrade: user.educationGrade || 'SMP Kelas 8',
          additionalContext: payload.additionalContext,
          forceDemoMode: payload.forceDemoMode,
          simulateProviderFailure: payload.simulateProviderFailure,
        }),
      });

      const data = await res.json();

      if (res.status === 402 || data.code === 'OUT_OF_COINS') {
        setShowOutOfCoinsModal(true);
        return;
      }

      if (res.status === 503 || data.code === 'PROVIDER_FAILED_REFUNDED') {
        if (data.user) {
          updateAndPersistUser(data.user);
        }
        setSolveError(data.error || 'Layanan AI gagal merespons.');
        setRefundBannerMsg(
          `Refund Otomatis: +${data.coinsRefunded || 0} Koin dikembalikan ke dompetmu (Saldo 🪙 ${
            data.remainingCoins ?? user.coins
          }).`
        );
        return;
      }

      if (!res.ok) {
        setSolveError(data.error || 'Gagal memproses soal.');
        return;
      }

      if (data.user) {
        updateAndPersistUser(data.user);
        syncUserToFirestore({
          bantuprId: data.user.bantuprId,
          displayName: data.user.name,
          educationStage: data.user.educationStage,
          educationGrade: data.user.educationGrade,
          coins: data.user.coins,
          isVip: data.user.isVip,
        }).catch(() => {});
      }

      const newHistoryItem: SolvedHistoryItem = data.historyItem || {
        id: `soal-${Date.now()}`,
        requestId,
        createdAt: new Date().toISOString(),
        educationGrade: data.educationGrade || user.educationGrade || 'SMP Kelas 8',
        taskType: payload.taskType,
        croppedImageDataUrl: payload.croppedDataUrl,
        result: data.result,
        coinsDeducted: data.coinsDeducted,
        remainingCoins: data.remainingCoins ?? data.user?.coins ?? user.coins,
        agentUsedName: data.agentUsed?.name,
        isDemoMode: Boolean(data.result?.isDemoMode),
        followUps: [],
      };

      const updatedHistory = [
        newHistoryItem,
        ...history.filter((h) => h.id !== newHistoryItem.id),
      ];
      updateAndPersistHistory(updatedHistory);
      setActiveSolution(newHistoryItem);
    } catch {
      setSolveError('Gagal terhubung ke server. Koin kamu tetap aman.');
    } finally {
      setIsSolving(false);
    }
  };

  const handleOpenSavedHistoryItem = (item: SolvedHistoryItem) => {
    setActiveSolution(item);
    setOpenedFromHistory(true);
    setSolveError(null);
    setRefundBannerMsg(null);
    setBelajarSubView('solver');
    setActiveTab('belajar');
  };

  const handleAskFollowUp = async (historyId: string, question: string) => {
    const target =
      activeSolution?.id === historyId
        ? activeSolution
        : history.find((h) => h.id === historyId);
    if (!target) return;

    const res = await fetch('/api/tutor/followup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        educationGrade: target.educationGrade,
        detectedQuestion: target.result.detectedQuestion,
        shortAnswer: target.result.shortAnswer,
        question,
      }),
    });
    const data = await res.json();
    if (res.ok && data.reply) {
      const updatedItem: SolvedHistoryItem = {
        ...target,
        followUps: [...(target.followUps || []), { question, answer: data.reply }],
      };
      setActiveSolution(updatedItem);
      updateAndPersistHistory(
        history.map((h) => (h.id === historyId ? updatedItem : h))
      );
    }
  };

  const handleReportAnswer = async (requestId: string, reason: string, notes: string) => {
    await fetch('/api/tutor/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user?.bantuprId,
        requestId,
        subject: activeSolution?.result.subject,
        reason,
        notes,
      }),
    }).catch(() => {});
    showToast('Terima kasih! Masukan telah dikirim.');
  };

  const handleDeleteAccountPermanently = async () => {
    if (!user) return;
    const idOrPhone = user.bantuprId || user.id || user.phone;
    try {
      await fetch(`/api/user/${encodeURIComponent(idOrPhone)}`, {
        method: 'DELETE',
        headers: { 'x-user-id': idOrPhone },
      });
    } catch {
      // ignore
    }
    updateAndPersistUser(null);
    updateAndPersistHistory([]);
    setActiveSolution(null);
    setConfirmDeleteAccount(false);
    setShowEntrySplash(true);
  };

  const handleLogout = () => {
    updateAndPersistUser(null);
    setActiveSolution(null);
    setActiveTab('beranda');
    setShowEntrySplash(true);
  };

  if (showEntrySplash || !user) {
    return (
      <>
        <OfflineIndicator />
        <NativeOnboardingAuth
          existingUser={user}
          initialShowSplash={true}
          onContinueExistingUser={() => setShowEntrySplash(false)}
          onSwitchAccount={() => updateAndPersistUser(null)}
          onAuthenticated={(loggedInUser, isNew) => {
            updateAndPersistUser(loggedInUser);
            setShowEntrySplash(false);
            if (isNew) {
              showToast(
                `Selamat datang, ${loggedInUser.name}! +${COIN_CONFIG.INITIAL_BONUS_COINS} Koin Bonus aktif.`
              );
            }
          }}
        />
      </>
    );
  }

  const bonusBalance = user.bonusCoins ?? user.coins;
  const paidBalance = user.paidCoins ?? 0;

  return (
    <div className="min-h-screen bg-[#F4F7F5] pb-24 lg:pb-12">
      <OfflineIndicator />

      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm rounded-full study-green-btn px-5 py-3 text-xs font-extrabold flex items-center gap-2 shadow-lg">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Clean 3-Zone Top Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-6 px-4 sm:px-6 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200/70">
        <a
          href="#beranda"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('beranda');
            setActiveSolution(null);
          }}
          className="text-lg font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0 font-display"
        >
          PR Pintar
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
          <button
            type="button"
            onClick={() => {
              setActiveTab('beranda');
              setActiveSolution(null);
            }}
            className={`hover:text-slate-950 transition-colors cursor-pointer ${
              activeTab === 'beranda' ? 'text-emerald-700 font-bold underline underline-offset-8' : ''
            }`}
          >
            Beranda
          </button>
          <button
            type="button"
            onClick={() => {
              setBelajarSubView('solver');
              setActiveTab('belajar');
            }}
            className={`hover:text-slate-950 transition-colors cursor-pointer ${
              activeTab === 'belajar' ? 'text-emerald-700 font-bold underline underline-offset-8' : ''
            }`}
          >
            Belajar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('riwayat')}
            className={`hover:text-slate-950 transition-colors cursor-pointer ${
              activeTab === 'riwayat' ? 'text-emerald-700 font-bold underline underline-offset-8' : ''
            }`}
          >
            Riwayat &amp; Latihan
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profil')}
            className={`hover:text-slate-950 transition-colors cursor-pointer ${
              activeTab === 'profil' ? 'text-emerald-700 font-bold underline underline-offset-8' : ''
            }`}
          >
            Profil
          </button>
        </nav>

        <button
          type="button"
          onClick={() => {
            setBelajarSubView('wallet');
            setActiveTab('belajar');
          }}
          className="min-h-[36px] px-4 py-1.5 rounded-full study-green-btn font-mono font-extrabold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{user.coins} Koin</span>
        </button>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* ===================================================================
            TAB 1: BERANDA (Calm, Simple, Zero Distraction)
           =================================================================== */}
        {activeTab === 'beranda' && (
          <div className="space-y-5">
            {/* 1. Simple Greeting & Stage Switcher */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 font-display tracking-tight">
                  Halo, {user.name} 👋
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  Mau bahas PR atau latihan soal apa hari ini?
                </p>
              </div>

              <div className="relative shrink-0">
                <select
                  aria-label="Pilih Jenjang Sekolah"
                  value={user.educationStage || 'SMP'}
                  onChange={(e) =>
                    handleUpdateEducationOrLimit({ stage: e.target.value as EducationStage })
                  }
                  className="appearance-none min-h-[38px] pl-3.5 pr-8 py-1.5 rounded-full bg-white border border-slate-200/90 text-xs font-extrabold text-slate-800 cursor-pointer focus:outline-none shadow-2xs"
                >
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                  <option value="SMK">SMK</option>
                  <option value="SD">SD</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* 2. Primary Action Cards (2 Clear Choices) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => {
                  setScannerInitialMode('camera_scan');
                  setScannerInitialTaskType('photo_question');
                  setActiveSolution(null);
                  setBelajarSubView('solver');
                  setActiveTab('belajar');
                }}
                className="p-5 rounded-[28px] bg-[#DCE5B7] hover:bg-[#d2ddaa] text-left transition-all flex items-center justify-between gap-4 cursor-pointer border border-[#c8d49b]"
              >
                <div className="space-y-1">
                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-emerald-950/70">
                    Paling Cepat
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-950 font-display">
                    Foto Soal PR
                  </h2>
                  <p className="text-xs text-slate-700">
                    Ambil foto atau unggah gambar soal
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-slate-950 text-white flex items-center justify-center shrink-0">
                  <Camera className="w-6 h-6 text-[#8CE94B]" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setScannerInitialMode('text_input');
                  setScannerInitialTaskType('text_simple');
                  setActiveSolution(null);
                  setBelajarSubView('solver');
                  setActiveTab('belajar');
                }}
                className="p-5 rounded-[28px] bg-white hover:bg-slate-50 text-left transition-all flex items-center justify-between gap-4 cursor-pointer border border-slate-200/90 shadow-2xs"
              >
                <div className="space-y-1">
                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    Tanya AI Tutor
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-950 font-display">
                    Ketik Pertanyaan
                  </h2>
                  <p className="text-xs text-slate-500">
                    Penjelasan langkah demi langkah
                  </p>
                </div>
                <div className="w-12 h-12 rounded-2xl bg-[#EFEBF9] text-purple-700 flex items-center justify-center shrink-0">
                  <FileEdit className="w-6 h-6" />
                </div>
              </button>
            </div>

            {/* 3. Pilih Mata Pelajaran (Clean 2x4 Grid) */}
            <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-slate-950 font-display">
                  Pilih Mata Pelajaran
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setScannerInitialMode('homework_aid');
                    setScannerInitialTaskType('chapter_summary');
                    setActiveSolution(null);
                    setBelajarSubView('solver');
                    setActiveTab('belajar');
                  }}
                  className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Buat Rangkuman Bab →
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {SUBJECT_LIST.map((subj) => {
                  const visual =
                    SUBJECT_VISUAL_THEMES[subj.id] || SUBJECT_VISUAL_THEMES.matematika;
                  const IconComponent = visual.icon;
                  return (
                    <button
                      key={subj.id}
                      type="button"
                      onClick={() => {
                        setSelectedSubject(subj);
                        setScannerInitialMode('text_input');
                        setScannerInitialTaskType('text_simple');
                        setActiveSolution(null);
                        setBelajarSubView('solver');
                        setActiveTab('belajar');
                      }}
                      className="p-3 rounded-2xl bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-slate-200/60 transition-all text-left flex items-center gap-2.5 cursor-pointer"
                    >
                      <div
                        className={`w-9 h-9 rounded-xl ${visual.cardBg} flex items-center justify-center shrink-0`}
                      >
                        <IconComponent className={`w-4 h-4 ${visual.iconColor}`} />
                      </div>
                      <span className="text-xs font-extrabold text-slate-900 leading-tight line-clamp-2">
                        {subj.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Quiet Single-Row Koin & Latihan Bar */}
            <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
              <div className="text-xs text-slate-600">
                <strong className="text-slate-950 font-extrabold">Saldo {user.coins} Koin</strong>
                <span> · Bonus {bonusBalance} · Top-Up {paidBalance}</span>
              </div>

              <div className="flex items-center gap-2">
                {!user.isVip && (
                  <button
                    type="button"
                    onClick={() => setShowRewardedAdModal(true)}
                    className="px-3 py-1.5 rounded-full bg-[#EAF7DF] hover:bg-[#dcf2ca] text-slate-900 font-extrabold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>+{COIN_CONFIG.REWARD_AD_BONUS_COINS} Gratis</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBelajarSubView('wallet');
                    setActiveTab('belajar');
                  }}
                  className="px-3 py-1.5 rounded-full bg-slate-900 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Isi Koin</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowTransferModal(true)}
                  className="px-3 py-1.5 rounded-full bg-[#F4F5F6] hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  <span>Kirim</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 2: RIWAYAT & LATIHAN (Clean 2-Tab Switcher)
           =================================================================== */}
        {activeTab === 'riwayat' && (
          <div className="space-y-4">
            {/* Segmented Switcher */}
            <div className="grid grid-cols-2 gap-1.5 bg-white p-1.5 rounded-full border border-slate-200/80">
              <button
                type="button"
                onClick={() => setRiwayatSubTab('history')}
                className={`min-h-[38px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                  riwayatSubTab === 'history'
                    ? 'study-green-btn'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Riwayat Soal ({history.length})
              </button>
              <button
                type="button"
                onClick={() => setRiwayatSubTab('bank_soal')}
                className={`min-h-[38px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                  riwayatSubTab === 'bank_soal'
                    ? 'study-green-btn'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bank Soal &amp; Materi
              </button>
            </div>

            {riwayatSubTab === 'history' ? (
              <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-slate-950 font-display">
                    Pembahasan Tersimpan (0 Koin)
                  </h2>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => updateAndPersistHistory([])}
                      className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Bersihkan
                    </button>
                  )}
                </div>

                {history.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <p className="text-xs text-slate-500">
                      Belum ada riwayat soal yang kamu tanyakan.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setScannerInitialMode('camera_scan');
                        setBelajarSubView('solver');
                        setActiveTab('belajar');
                      }}
                      className="px-5 py-2.5 rounded-full study-green-btn font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Mulai Foto Soal PR</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="text-[11px] font-semibold text-slate-500">
                            {item.result.subject} · {item.educationGrade}
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-slate-950 line-clamp-1">
                            {item.result.detectedQuestion}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenSavedHistoryItem(item)}
                          className="px-3.5 py-2 rounded-full bg-slate-900 text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          Buka
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Bank Soal Kemendikdasmen */}
                <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 space-y-3 shadow-2xs">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-950 font-display">
                      Bank Soal Ruang Murid
                    </h2>
                    <p className="text-xs text-slate-500">
                      Pilih soal latihan kurikulum nasional untuk dibahas bersama AI
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {RUANG_MURID_BANK_SOAL.map((soal) => {
                      const matchedSubject =
                        SUBJECT_LIST.find((s) => s.name === soal.subject) || SUBJECT_LIST[0];
                      return (
                        <div
                          key={soal.id}
                          className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-emerald-800">
                              {soal.subject} · {soal.stage}
                            </span>
                            <span className="text-[11px] text-slate-400">{soal.badge}</span>
                          </div>
                          <h3 className="text-xs sm:text-sm font-extrabold text-slate-950">
                            {soal.topic}
                          </h3>
                          <p className="text-xs text-slate-600 line-clamp-2">
                            {soal.question}
                          </p>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSubject(matchedSubject);
                                setActiveTab('belajar');
                                setBelajarSubView('solver');
                                handleSolveQuestion({
                                  taskType: 'text_simple',
                                  textQuestion: soal.question,
                                  subject: soal.subject,
                                  additionalContext: `Bank Soal Ruang Murid (${soal.badge})`,
                                });
                              }}
                              className="px-4 py-2 rounded-full study-green-btn text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Bahas Soal Ini</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Modul Ringkas Ruang Murid */}
                <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 space-y-3 shadow-2xs">
                  <h2 className="text-sm font-extrabold text-slate-950 font-display">
                    Sumber Belajar &amp; Rangkuman Bab
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {RUANG_MURID_SUMBER_BELAJAR.map((modul) => {
                      const matchedSubject =
                        SUBJECT_LIST.find((s) => s.name === modul.subject) || SUBJECT_LIST[0];
                      return (
                        <button
                          key={modul.id}
                          type="button"
                          onClick={() => {
                            setSelectedSubject(matchedSubject);
                            setActiveTab('belajar');
                            setBelajarSubView('solver');
                            handleSolveQuestion({
                              taskType: 'chapter_summary',
                              textQuestion: modul.summaryPrompt,
                              subject: modul.subject,
                              additionalContext: `Sumber Belajar Ruang Murid (${modul.fase})`,
                            });
                          }}
                          className="p-3.5 rounded-2xl bg-[#F8FAFC] hover:bg-slate-100/80 border border-slate-200/70 text-left space-y-1 transition-colors cursor-pointer"
                        >
                          <span className="text-[11px] font-bold text-emerald-700">
                            {modul.type} · {modul.stage}
                          </span>
                          <h3 className="text-xs font-extrabold text-slate-950">
                            {modul.title}
                          </h3>
                          <p className="text-[11px] text-slate-500 line-clamp-2">
                            {modul.fase}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 3: BELAJAR (Solver / Solution / Wallet)
           =================================================================== */}
        {activeTab === 'belajar' && (
          <div className="space-y-4">
            {refundBannerMsg && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-xs font-bold text-emerald-950 flex items-center justify-between gap-3">
                <span>{refundBannerMsg}</span>
                <button
                  type="button"
                  onClick={() => setRefundBannerMsg(null)}
                  className="px-2.5 py-1 rounded-lg bg-white text-emerald-900 border border-emerald-200 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            )}

            {solveError && (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{solveError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSolveError(null)}
                  className="px-3 py-1 rounded-lg bg-white border border-rose-200 text-rose-800 font-bold cursor-pointer shrink-0"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            {belajarSubView === 'wallet' ? (
              <TopUpGateway
                user={user}
                onWatchRewardedAd={() => setShowRewardedAdModal(true)}
                onUserUpdated={(updatedUser) => {
                  updateAndPersistUser(updatedUser);
                  showToast('Top-Up Koin Berhasil!');
                }}
              />
            ) : activeSolution ? (
              <SolutionViewer
                item={activeSolution}
                currentCoins={user.coins}
                isVip={Boolean(user.isVip)}
                openedFromHistory={openedFromHistory}
                onAskFollowUp={handleAskFollowUp}
                onReportAnswer={handleReportAnswer}
                onScanAnother={() => {
                  setActiveSolution(null);
                  setOpenedFromHistory(false);
                }}
                onBackToDashboard={() => {
                  setActiveSolution(null);
                  setOpenedFromHistory(false);
                  setActiveTab('beranda');
                }}
              />
            ) : (
              <ScannerCropTool
                selectedSubject={selectedSubject}
                onSelectSubject={(subj) => setSelectedSubject(subj)}
                initialMode={scannerInitialMode}
                initialTaskType={scannerInitialTaskType}
                educationGrade={user.educationGrade || 'SMP Kelas 8'}
                coins={user.coins}
                bonusCoins={bonusBalance}
                paidCoins={paidBalance}
                isVip={Boolean(user.isVip)}
                isSolving={isSolving}
                onBackToDashboard={() => setActiveTab('beranda')}
                onSubmitQuestion={handleSolveQuestion}
                onOutOfCoinsTrigger={() => setShowOutOfCoinsModal(true)}
              />
            )}
          </div>
        )}

        {/* ===================================================================
            TAB 4: PROFIL & KONTROL WALI
           =================================================================== */}
        {activeTab === 'profil' && (
          <div className="space-y-4">
            {/* Student Profile Card */}
            <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 sm:p-6 space-y-5 shadow-2xs">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#EAF7DF] border border-[#CBE8B5] flex items-center justify-center font-extrabold text-base text-slate-900">
                    {user.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-extrabold text-slate-950 font-display">
                        {user.name}
                      </h2>
                      {user.isVip && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold flex items-center gap-1">
                          <Crown className="w-3 h-3" />
                          VIP
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                      <span className="font-mono font-bold text-slate-700">{user.bantuprId}</span>
                      <button
                        type="button"
                        onClick={handleCopyUserId}
                        className="text-emerald-700 font-bold hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        {copiedId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId ? 'Tersalin' : 'Salin ID'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3.5 py-2 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Keluar</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    Jenjang Sekolah
                  </label>
                  <select
                    value={user.educationStage || 'SMP'}
                    onChange={(e) =>
                      handleUpdateEducationOrLimit({ stage: e.target.value as EducationStage })
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-slate-900"
                  >
                    <option value="SMP">SMP / MTs</option>
                    <option value="SMA">SMA / MA</option>
                    <option value="SMK">SMK (Kejuruan)</option>
                    <option value="SD">SD / MI</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    Kelas Aktif
                  </label>
                  <select
                    value={user.educationGrade || 'SMP Kelas 8'}
                    onChange={(e) => handleUpdateEducationOrLimit({ grade: e.target.value })}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-slate-900"
                  >
                    {EDUCATION_CATALOG[(user.educationStage as EducationStage) || 'SMP'].grades.map(
                      (g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      )
                    )}
                  </select>
                </div>

                {user.educationStage === 'SMK' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Jurusan SMK
                    </label>
                    <select
                      value={user.smkMajor || SMK_MAJORS[0]}
                      onChange={(e) => handleUpdateEducationOrLimit({ smkMajor: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-bold text-slate-900"
                    >
                      {SMK_MAJORS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Guardian Controls & Account Privacy */}
            <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 sm:p-6 space-y-4 shadow-2xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <h3 className="text-sm font-extrabold text-slate-950 font-display">
                  Kontrol Orang Tua &amp; Privasi
                </h3>
              </div>

              <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">Batas Pemakaian Koin Harian</span>
                  <span className="font-mono font-bold text-emerald-700">
                    Terpakai: {user.dailyCoinsUsed || 0} / {user.dailyCoinLimit || 100} 🪙
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={500}
                    value={dailyLimitInput}
                    onChange={(e) => setDailyLimitInput(Number(e.target.value))}
                    className="w-28 min-h-[38px] px-3 py-1 rounded-xl border border-slate-200 bg-white font-mono text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateEducationOrLimit({ dailyCoinLimit: dailyLimitInput })
                    }
                    className="px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    Simpan Batas
                  </button>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">
                  Hapus seluruh riwayat soal dan data akun secara permanen
                </span>
                {!confirmDeleteAccount ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Akun</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleDeleteAccountPermanently}
                      className="px-3.5 py-1.5 rounded-full bg-rose-600 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Subtle Collapsible Toggle for Technical Diagnostics */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowDiagnostics((v) => !v)}
                className="w-full py-2.5 px-4 rounded-2xl bg-white/70 border border-slate-200/70 text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span>Mode Pengembang &amp; Diagnostik AI Router</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${showDiagnostics ? 'rotate-180' : ''}`}
                />
              </button>

              {showDiagnostics && (
                <div className="mt-3">
                  <SuperadminAgentPool />
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ===================================================================
          CLEAN 4-TAB BOTTOM NAVIGATION (Mobile)
         =================================================================== */}
      <nav
        aria-label="Navigasi Utama"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 px-3 py-1.5"
      >
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('beranda');
              setActiveSolution(null);
            }}
            className={`py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
              activeTab === 'beranda' ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-500'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>Beranda</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBelajarSubView('solver');
              setActiveTab('belajar');
            }}
            className={`py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
              activeTab === 'belajar' ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-500'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Belajar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('riwayat')}
            className={`py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
              activeTab === 'riwayat' ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-500'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Riwayat</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profil')}
            className={`py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
              activeTab === 'profil' ? 'text-emerald-700 bg-emerald-50/70' : 'text-slate-500'
            }`}
          >
            <UserIcon className="w-4 h-4" />
            <span>Profil</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <OutOfCoinsModal
        isOpen={showOutOfCoinsModal}
        onClose={() => setShowOutOfCoinsModal(false)}
        onWatchRewardedAd={() => {
          setShowOutOfCoinsModal(false);
          setShowRewardedAdModal(true);
        }}
        onGoToTopUp={() => {
          setShowOutOfCoinsModal(false);
          setBelajarSubView('wallet');
          setActiveTab('belajar');
        }}
      />

      <MonetagRewardedAdModal
        isOpen={showRewardedAdModal}
        config={monetagConfig}
        onClose={() => setShowRewardedAdModal(false)}
        onClaimReward={handleClaimRewardedAdCoins}
      />

      <CoinTransferModal
        isOpen={showTransferModal}
        user={user}
        onClose={() => setShowTransferModal(false)}
        onTransferSuccess={(updatedSender, message) => {
          updateAndPersistUser(updatedSender);
          showToast(message || 'Transfer Koin berhasil dikirim!');
        }}
      />
    </div>
  );
}
