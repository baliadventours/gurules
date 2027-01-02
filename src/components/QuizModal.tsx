import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  RefreshCw,
  RotateCcw,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { formatReadableMath } from '../shared/formatMath.ts';
import type {
  HomeworkQuizState,
  HomeworkSession,
  QuizAttemptSummary,
  QuizLetter,
  QuizQuestion,
} from '../shared/types.ts';
import { MASCOT_IMAGES } from './MascotAssets.ts';

interface CompleteQuizResult {
  summary: QuizAttemptSummary;
  quiz: HomeworkQuizState;
  coins: number;
  freeCoins: number;
  paidCoins: number;
}

interface QuizModalProps {
  isOpen: boolean;
  session: HomeworkSession | null;
  studentName: string;
  onClose: () => void;
  onGenerateQuiz: (sessionId: string, forceNew: boolean) => Promise<HomeworkQuizState>;
  onCompleteQuiz: (
    sessionId: string,
    payload: {
      answers: Array<{ questionId: string; selectedLetter: QuizLetter }>;
      isRetryWrongOnly: boolean;
    }
  ) => Promise<CompleteQuizResult>;
  onSessionUpdated: (
    sessionId: string,
    quiz: HomeworkQuizState,
    coinsUpdate?: { coins: number; freeCoins: number; paidCoins: number }
  ) => void;
}

type QuizPhase = 'loading' | 'playing' | 'submitting' | 'result' | 'error';

const LETTERS: QuizLetter[] = ['A', 'B', 'C', 'D'];

function getOptionLetter(opt: string, fallbackIdx: number): QuizLetter {
  const m = opt.trim().match(/^([A-Da-d])[\.\)\s:]/);
  if (m) return m[1].toUpperCase() as QuizLetter;
  return LETTERS[fallbackIdx] ?? 'A';
}

function getOptionBody(opt: string): string {
  return formatReadableMath(opt.trim().replace(/^[A-Da-d][\.\)\s:]+\s*/, ''));
}

function getResultMessage(score: number, total: number, isRetry: boolean): string {
  const ratio = total > 0 ? score / total : 0;
  if (isRetry && ratio === 1) {
    return 'Semua yang tadi keliru berhasil kamu taklukkan! Hebat banget!';
  }
  if (ratio === 1) return 'Sempurna! Kamu benar-benar sudah menguasai materi ini.';
  if (ratio >= 0.8) return 'Keren banget! Tinggal sedikit lagi menuju sempurna.';
  if (ratio >= 0.6) return 'Lumayan bagus! Cek sebentar yang tadi keliru biar makin mantap.';
  return 'Nggak apa-apa, ini bagian dari belajar! Coba tinjau dan ulangi lagi yuk.';
}

export const QuizModal: React.FC<QuizModalProps> = ({
  isOpen,
  session,
  studentName,
  onClose,
  onGenerateQuiz,
  onCompleteQuiz,
  onSessionUpdated,
}) => {
  const [phase, setPhase] = useState<QuizPhase>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quizState, setQuizState] = useState<HomeworkQuizState | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [isRetryWrongOnly, setIsRetryWrongOnly] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, QuizLetter>>({});
  const [selectedNow, setSelectedNow] = useState<QuizLetter | null>(null);

  const [summary, setSummary] = useState<QuizAttemptSummary | null>(null);
  const [reviewOpen, setReviewOpen] = useState(true);
  const [confirmExit, setConfirmExit] = useState(false);

  const firstName = studentName.trim().split(' ')[0] || 'teman';

  const startDeck = (questions: QuizQuestion[], retryOnly: boolean) => {
    setActiveQuestions(questions);
    setIsRetryWrongOnly(retryOnly);
    setCurrentIndex(0);
    setAnswers({});
    setSelectedNow(null);
    setSummary(null);
    setConfirmExit(false);
    setPhase('playing');
  };

  const fetchQuiz = async (forceNew: boolean) => {
    if (!session) return;
    setPhase('loading');
    setErrorMsg(null);
    setConfirmExit(false);
    try {
      const nextQuiz = await onGenerateQuiz(session.id, forceNew);
      setQuizState(nextQuiz);
      onSessionUpdated(session.id, nextQuiz);
      startDeck(nextQuiz.questions, false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyiapkan soal kuis. Coba tekan ulang ya!'
      );
      setPhase('error');
    }
  };

  useEffect(() => {
    if (!isOpen || !session) return;
    if (session.quiz && session.quiz.questions.length >= 10) {
      setQuizState(session.quiz);
      startDeck(session.quiz.questions, false);
    } else {
      void fetchQuiz(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, session?.id]);

  const currentQuestion = activeQuestions[currentIndex] ?? null;

  const liveCorrectCount = useMemo(() => {
    return activeQuestions.reduce((acc, q) => {
      return answers[q.id] === q.correctLetter ? acc + 1 : acc;
    }, 0);
  }, [activeQuestions, answers]);

  const wrongQuestions = useMemo(() => {
    return activeQuestions.filter((q) => {
      const picked = answers[q.id];
      return picked !== undefined && picked !== q.correctLetter;
    });
  }, [activeQuestions, answers]);

  if (!isOpen || !session) return null;

  const handleSelectOption = (letter: QuizLetter) => {
    if (selectedNow !== null || !currentQuestion) return;
    setSelectedNow(letter);
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: letter }));
  };

  const handleNext = async () => {
    if (!currentQuestion || selectedNow === null) return;

    const isLast = currentIndex >= activeQuestions.length - 1;
    if (!isLast) {
      setCurrentIndex((i) => i + 1);
      setSelectedNow(null);
      return;
    }

    // Complete quiz & let server score authoritatively + award bonus coin if eligible
    setPhase('submitting');
    const payloadAnswers = activeQuestions.map((q) => ({
      questionId: q.id,
      selectedLetter: q.id === currentQuestion.id ? selectedNow : answers[q.id],
    }));

    try {
      const data = await onCompleteQuiz(session.id, {
        answers: payloadAnswers,
        isRetryWrongOnly,
      });
      setQuizState(data.quiz);
      setSummary(data.summary);
      setReviewOpen(data.summary.wrongIndexes.length > 0);
      onSessionUpdated(session.id, data.quiz, {
        coins: data.coins,
        freeCoins: data.freeCoins,
        paidCoins: data.paidCoins,
      });
      setPhase('result');
    } catch {
      // Fallback local summary so student always sees their score even if connection blips
      const score = activeQuestions.reduce((acc, q) => {
        const picked = q.id === currentQuestion.id ? selectedNow : answers[q.id];
        return picked === q.correctLetter ? acc + 1 : acc;
      }, 0);
      const wrongIdx = activeQuestions
        .map((q, idx) => {
          const picked = q.id === currentQuestion.id ? selectedNow : answers[q.id];
          return picked === q.correctLetter ? -1 : idx;
        })
        .filter((i) => i >= 0);
      setSummary({
        score,
        total: activeQuestions.length,
        wrongIndexes: wrongIdx,
        completedAt: new Date().toISOString(),
        bonusCoinsAwarded: 0,
      });
      setReviewOpen(wrongIdx.length > 0);
      setPhase('result');
    }
  };

  const handleCloseRequest = () => {
    if (phase === 'playing' && Object.keys(answers).length > 0 && !confirmExit) {
      setConfirmExit(true);
      return;
    }
    setConfirmExit(false);
    onClose();
  };

  const handleRetryWrong = () => {
    if (wrongQuestions.length === 0) return;
    startDeck(wrongQuestions, true);
  };

  const progressRatio = activeQuestions.length > 0 ? activeQuestions.length : 10;

  return (
    <div
      className="bolo-chat-canvas fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden text-[#1C1612] animate-calm-enter"
      role="dialog"
      aria-modal="true"
      aria-label="Kuis 10 Soal"
    >
      {/* Top Bar */}
      <header className="shrink-0 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <button
            type="button"
            onClick={handleCloseRequest}
            aria-label="Tutup kuis"
            className="playful-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#1C1612] shadow-sm ring-1 ring-[#F3DFC8] hover:bg-[#FFF7ED] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {phase === 'playing' ? (
            <>
              <div
                className="flex flex-1 items-center gap-1"
                aria-label={`Progres soal ${currentIndex + 1} dari ${progressRatio}`}
              >
                {Array.from({ length: progressRatio }).map((_, idx) => {
                  const q = activeQuestions[idx];
                  const picked = q ? answers[q.id] : undefined;
                  const answered = picked !== undefined;
                  const correct = answered && picked === q.correctLetter;
                  let colorCls = 'bg-[#EED8C1]';
                  if (idx === currentIndex && !answered) colorCls = 'bg-[#F97316]';
                  else if (answered && correct) colorCls = 'bg-[#10B981]';
                  else if (answered && !correct) colorCls = 'bg-[#F43F5E]';
                  return (
                    <span
                      key={idx}
                      className={`h-2 flex-1 rounded-full transition-colors duration-200 ${colorCls}`}
                    />
                  );
                })}
              </div>

              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-[#047857] shadow-2xs ring-1 ring-[#A7F3D0] tabular-nums">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {liveCorrectCount}
              </span>
            </>
          ) : (
            <div className="flex-1 text-center font-display text-sm font-bold text-[#1C1612]">
              {phase === 'result' ? 'Hasil Kuis Kamu' : `Kuis · ${session.subject}`}
            </div>
          )}

          {phase !== 'playing' && <span className="h-10 w-10 shrink-0" aria-hidden="true" />}
        </div>
      </header>

      {/* Main Content */}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full w-full max-w-xl flex-col px-5 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {/* Inline gentle exit confirm bar */}
          {confirmExit && (
            <div className="mb-4 rounded-3xl bg-white p-4 shadow-lg ring-1 ring-[#F3DFC8] animate-calm-enter">
              <p className="font-display text-sm font-bold text-[#1C1612]">
                Yakin mau keluar dulu?
              </p>
              <p className="mt-0.5 text-xs text-[#6B5644]">
                Progres jawaban sesi ini belum tersimpan kalau kamu keluar sekarang.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmExit(false)}
                  className="playful-press flex-1 rounded-full bg-[#1C1612] py-2.5 text-xs font-bold text-white cursor-pointer"
                >
                  Lanjut Kuis
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="playful-press flex-1 rounded-full bg-[#FFF3E6] py-2.5 text-xs font-bold text-[#9A3412] cursor-pointer"
                >
                  Keluar Dulu
                </button>
              </div>
            </div>
          )}

          {/* LOADING STATE */}
          {(phase === 'loading' || phase === 'submitting') && (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <img
                src={MASCOT_IMAGES.thinking}
                alt="Maskot sedang menyiapkan kuis"
                className="animate-mascot-breathe h-44 w-44 object-contain mascot-shadow-soft"
              />
              <h2 className="mt-4 font-display text-xl font-bold text-[#1C1612]">
                {phase === 'submitting'
                  ? 'Lagi ngitung skor kamu...'
                  : 'Lagi nyiapin 10 soal mirip buat kamu...'}
              </h2>
              <p className="mt-1.5 max-w-xs text-sm text-[#6B5644]">
                {phase === 'submitting'
                  ? 'Sebentar lagi hasil dan pembahasannya keluar!'
                  : `Disesuaikan sama materi ${session.subject} yang barusan kita bahas.`}
              </p>
              <div className="mt-5 inline-flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-[#F97316] animate-bolo-dot-1" />
                <span className="h-2 w-2 rounded-full bg-[#F97316] animate-bolo-dot-2" />
                <span className="h-2 w-2 rounded-full bg-[#F97316] animate-bolo-dot-3" />
              </div>
            </div>
          )}

          {/* ERROR STATE */}
          {phase === 'error' && (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626]">
                <XCircle className="h-8 w-8" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold text-[#1C1612]">
                Waduh, soalnya belum kebuka
              </h2>
              <p className="mt-1.5 max-w-xs text-sm text-[#6B5644]">{errorMsg}</p>
              <button
                type="button"
                onClick={() => void fetchQuiz(true)}
                className="playful-press mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[#1C1612] px-6 text-sm font-bold text-white cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Coba Lagi</span>
              </button>
            </div>
          )}

          {/* PLAYING STATE */}
          {phase === 'playing' && currentQuestion && (
            <div className="flex flex-1 flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#C2410C] tabular-nums">
                    {isRetryWrongOnly ? 'Ulangi yang keliru · ' : ''}
                    Soal {currentIndex + 1}/{activeQuestions.length}
                  </p>
                  <p className="text-xs font-semibold text-[#9A6B46]">
                    {session.subject}
                    {quizState?.isDemo ? ' · Contoh lokal' : ''}
                  </p>
                </div>

                {/* Question card */}
                <div className="rounded-[28px] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(120,53,15,0.2)] ring-1 ring-[#F3DFC8]">
                  <p className="whitespace-pre-wrap font-display text-[1.15rem] leading-[1.45] font-semibold text-[#1C1612] sm:text-[1.25rem]">
                    {formatReadableMath(currentQuestion.question)}
                  </p>
                </div>

                {/* A/B/C/D options */}
                <div className="space-y-2.5">
                  {currentQuestion.options.slice(0, 4).map((opt, idx) => {
                    const letter = getOptionLetter(opt, idx);
                    const isPicked = selectedNow === letter;
                    const isCorrect = letter === currentQuestion.correctLetter;
                    const showResult = selectedNow !== null;

                    let cardCls =
                      'playful-press flex min-h-[58px] w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-all cursor-pointer ';
                    let badgeCls =
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ';

                    if (!showResult) {
                      cardCls +=
                        'border-[#F0DAC1] bg-white text-[#1C1612] hover:border-[#F97316] hover:bg-[#FFF9F2]';
                      badgeCls += 'bg-[#FFF3E6] text-[#C2410C]';
                    } else if (isCorrect) {
                      cardCls += 'border-[#10B981] bg-[#ECFDF5] text-[#064E3B]';
                      badgeCls += 'bg-[#10B981] text-white';
                    } else if (isPicked && !isCorrect) {
                      cardCls += 'border-[#F43F5E] bg-[#FFF1F2] text-[#881337]';
                      badgeCls += 'bg-[#F43F5E] text-white';
                    } else {
                      cardCls += 'border-[#F3E8DC] bg-white/60 text-[#8A7A6B]';
                      badgeCls += 'bg-[#F5EDE4] text-[#9A8B7C]';
                    }

                    return (
                      <button
                        key={letter}
                        type="button"
                        disabled={showResult}
                        onClick={() => handleSelectOption(letter)}
                        className={cardCls}
                      >
                        <span className={badgeCls}>{letter}</span>
                        <span className="flex-1 text-[15px] font-bold leading-snug">
                          {getOptionBody(opt)}
                        </span>
                        {showResult && isCorrect && (
                          <CheckCircle2
                            className="h-5 w-5 shrink-0 text-[#059669]"
                            aria-hidden="true"
                          />
                        )}
                        {showResult && isPicked && !isCorrect && (
                          <XCircle
                            className="h-5 w-5 shrink-0 text-[#E11D48]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instant Explanation + Next CTA */}
              <div className="pt-2">
                {selectedNow !== null && (
                  <div
                    className={`animate-sheet-up rounded-[26px] p-4 ring-1 ${
                      selectedNow === currentQuestion.correctLetter
                        ? 'bg-[#ECFDF5] text-[#064E3B] ring-[#A7F3D0]'
                        : 'bg-[#FFF1F2] text-[#881337] ring-[#FECDD3]'
                    }`}
                  >
                    <p className="font-display text-sm font-extrabold">
                      {selectedNow === currentQuestion.correctLetter
                        ? `Mantap ${firstName}, benar banget!`
                        : `Kurang pas nih — jawabannya ${currentQuestion.correctLetter}`}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed opacity-90">
                      {formatReadableMath(currentQuestion.explanation)}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleNext()}
                      className="playful-press mt-3.5 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#2C231D] cursor-pointer"
                    >
                      <span>
                        {currentIndex >= activeQuestions.length - 1
                          ? 'Lihat Skor'
                          : 'Lanjut'}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* RESULT STATE */}
          {phase === 'result' && summary && (
            <div className="flex flex-1 flex-col gap-5 pt-2 animate-calm-enter">
              <div className="text-center">
                <img
                  src={MASCOT_IMAGES.celebrate}
                  alt="Maskot merayakan hasil kuis"
                  className="animate-mascot-breathe mx-auto h-40 w-40 object-contain mascot-shadow-soft"
                />
                <h1 className="mt-2 font-display text-[1.85rem] leading-[1.15] font-bold text-[#1C1612] tabular-nums">
                  {summary.score} dari {summary.total} jawaban kamu benar!
                </h1>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#5C4938]">
                  {getResultMessage(summary.score, summary.total, isRetryWrongOnly)}
                </p>
              </div>

              {/* Bonus coin callout when awarded */}
              {summary.bonusCoinsAwarded > 0 && (
                <div className="flex items-center justify-center gap-2 rounded-2xl bg-[#FFFBEB] px-4 py-3 text-sm font-extrabold text-[#B45309] ring-1 ring-[#FDE68A]">
                  <Coins className="h-5 w-5 text-[#F59E0B]" aria-hidden="true" />
                  <span>Yeay! +{summary.bonusCoinsAwarded} Koin Bonus masuk ke saldomu!</span>
                </div>
              )}

              {/* Compact Stats */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-2xl bg-white px-3 py-3 ring-1 ring-[#F3DFC8]">
                  <p className="font-display text-xl font-bold text-[#059669] tabular-nums">
                    {summary.score}
                  </p>
                  <p className="text-[11px] font-bold text-[#6B5644]">Benar</p>
                </div>
                <div className="rounded-2xl bg-white px-3 py-3 ring-1 ring-[#F3DFC8]">
                  <p className="font-display text-xl font-bold text-[#E11D48] tabular-nums">
                    {Math.max(0, summary.total - summary.score)}
                  </p>
                  <p className="text-[11px] font-bold text-[#6B5644]">Perlu cek</p>
                </div>
                <div className="rounded-2xl bg-white px-3 py-3 ring-1 ring-[#F3DFC8]">
                  <p className="inline-flex items-center gap-1 font-display text-xl font-bold text-[#C2410C] tabular-nums">
                    <Trophy className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
                    {quizState?.bestScore ?? summary.score}/{quizState?.totalQuestions ?? 10}
                  </p>
                  <p className="text-[11px] font-bold text-[#6B5644]">Rekor terbaik</p>
                </div>
              </div>

              {/* Action buttons */}
              <div className="space-y-2.5">
                {wrongQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryWrong}
                    className="playful-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#2C231D] cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Ulangi Soal yang Salah ({wrongQuestions.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void fetchQuiz(true)}
                  className={`playful-press flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-bold cursor-pointer ${
                    wrongQuestions.length === 0
                      ? 'bg-[#1C1612] text-white shadow-sm hover:bg-[#2C231D]'
                      : 'bg-white text-[#9A3412] ring-1 ring-[#F0DAC1] hover:bg-[#FFF7ED]'
                  }`}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Main Lagi · 10 Soal Acak Baru</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="playful-press flex min-h-[46px] w-full items-center justify-center rounded-full bg-transparent text-sm font-bold text-[#7C2D12] hover:bg-white/60 cursor-pointer"
                >
                  Kembali ke Chat
                </button>
              </div>

              {/* Review Wrong Answers */}
              {wrongQuestions.length > 0 && (
                <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#F3DFC8]">
                  <button
                    type="button"
                    onClick={() => setReviewOpen((v) => !v)}
                    className="flex w-full items-center justify-between text-left font-display text-sm font-bold text-[#1C1612] cursor-pointer"
                  >
                    <span>Tinjau soal yang tadi keliru ({wrongQuestions.length})</span>
                    {reviewOpen ? (
                      <ChevronUp className="h-4 w-4 text-[#9A6B46]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#9A6B46]" aria-hidden="true" />
                    )}
                  </button>

                  {reviewOpen && (
                    <div className="mt-3 divide-y divide-[#F4E6D6]">
                      {wrongQuestions.map((wq) => {
                        const picked = answers[wq.id];
                        const correctOpt =
                          wq.options.find(
                            (opt, idx) => getOptionLetter(opt, idx) === wq.correctLetter
                          ) ?? wq.correctLetter;
                        return (
                          <div key={wq.id} className="space-y-1.5 py-3 first:pt-1 last:pb-0">
                            <p className="text-sm font-bold leading-snug text-[#1C1612]">
                              {formatReadableMath(wq.question)}
                            </p>
                            <p className="text-xs font-semibold text-[#E11D48]">
                              Jawabanmu: {picked ?? '-'} · Yang benar: {formatReadableMath(correctOpt)}
                            </p>
                            <p className="text-xs leading-relaxed text-[#5C4938]">
                              {formatReadableMath(wq.explanation)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
