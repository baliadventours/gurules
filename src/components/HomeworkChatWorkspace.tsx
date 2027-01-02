import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Coins,
  Compass,
  Crop,
  ImagePlus,
  Lightbulb,
  ListChecks,
  Loader2,
  PlayCircle,
  Plus,
  RotateCcw,
  Send,
  Trophy,
  UserRound,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { cleanHomeworkAnswer } from '../shared/cleanAnswer.ts';
import { formatReadableMath } from '../shared/formatMath.ts';
import type {
  AdRewardStatus,
  HomeworkAnswer,
  HomeworkSession,
  StudentProfile,
  SubjectOption,
} from '../shared/types.ts';
import { MASCOT_IMAGES } from './MascotAssets.ts';
import { SecureImage } from './SecureImage.tsx';

export interface PendingChatTurn {
  id: string;
  subject: string;
  questionText: string;
  imageDataUrl: string | null;
  startedAt: number;
}

interface HomeworkChatWorkspaceProps {
  appName: string;
  student: StudentProfile;
  activeSubject: SubjectOption | null;
  subjects: SubjectOption[];
  onSelectSubject: (subject: SubjectOption) => void;

  /** Ordered oldest -> newest sessions shown in the current chat thread */
  threadSessions: HomeworkSession[];
  /** Currently solving turn (shown as student bubble + Bolo thinking trace) */
  pendingTurn: PendingChatTurn | null;
  processingSeconds: number;
  /** Optimistic follow-up text while sending free follow-up */
  sendingFollowUpText: string | null;

  /** Composer attachment state */
  questionText: string;
  onQuestionTextChange: (text: string) => void;
  imageDataUrl: string | null;
  imageCompressing: boolean;
  onClearImage: () => void;
  onOpenCrop: () => void;
  onTriggerCamera: () => void;
  onTriggerGallery: () => void;

  /** Submit handlers */
  onSubmitMessage: () => Promise<void> | void;
  onQuickFollowUp: (text: string) => Promise<void> | void;
  onStartQuiz: (session: HomeworkSession) => void;
  solveCostCoins: number;
  needsCoins: boolean;
  needsAuth: boolean;
  solveError: string | null;
  inputError: string | null;
  adRewardStatus: AdRewardStatus | null;
  adStarting: boolean;
  defaultAdRewardCoins: number;
  onStartAd: () => void;
  onOpenCoins: () => void;
  onOpenHistory: () => void;
  onOpenProfile: () => void;
  onStartNewChat: () => void;
  onRelogin: () => void;
  onFileDrop: (file: File | undefined) => void;
}

function estimateDataUrlKb(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
}

function getSafeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/api/images/') || url.startsWith('data:image/')) return url;
  return null;
}

function formatChatTime(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.');
}

function getPracticalRuleHeading(subject: string): string {
  const s = subject.toLowerCase();
  if (s.includes('inggris')) return 'Grammar & Pola Praktis';
  if (s.includes('indonesia') || s.includes('bahasa')) return 'Aturan & Trik Praktis';
  if (s.includes('matematika') || s.includes('fisika') || s.includes('kimia')) {
    return 'Rumus Praktis';
  }
  return 'Trik & Konsep Praktis';
}

function getQuickFollowUpPrompts(subject: string): string[] {
  const s = subject.toLowerCase();
  if (s.includes('inggris')) {
    return [
      'Grammar-nya gimana sih?',
      'Kenapa pilihan lain salah?',
      'Kasih 1 contoh kalimat lain dong',
    ];
  }
  if (s.includes('matematika') || s.includes('fisika') || s.includes('kimia')) {
    return [
      'Kok bisa dapat angka itu?',
      'Ada cara lebih cepat nggak?',
      'Kasih 1 contoh soal mirip dong',
    ];
  }
  return [
    'Jelasin pakai bahasa lebih simpel',
    'Kenapa pilihan lain kurang pas?',
    'Kasih trik gampang biar inget',
  ];
}

interface SessionCarouselTurnProps {
  session: HomeworkSession;
  student: StudentProfile;
  onZoomImage: (url: string) => void;
  onOpenDetail: (session: HomeworkSession, answer: HomeworkAnswer) => void;
  isContinuation: boolean;
  isLatest: boolean;
  isBusy: boolean;
  onQuickFollowUp: (text: string) => Promise<void> | void;
  onStartQuiz: (session: HomeworkSession) => void;
}

const SessionCarouselTurn: React.FC<SessionCarouselTurnProps> = ({
  session,
  student,
  onZoomImage,
  onOpenDetail,
  isContinuation,
  isLatest,
  isBusy,
  onQuickFollowUp,
  onStartQuiz,
}) => {
  const [traceOpen, setTraceOpen] = useState(false);
  const [quizDismissed, setQuizDismissed] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [imgBroken, setImgBroken] = useState(false);

  const safeImg = getSafeImageUrl(session.imageUrl);
  const cleaned = session.answer
    ? cleanHomeworkAnswer(session.answer, session.subject, session.questionText)
    : null;

  const practice = cleaned?.practice;
  const normalizedCorrect = practice?.correctAnswer?.trim().toLowerCase() ?? '';

  const isOptionCorrect = (option: string) => {
    const cleanOpt = option.trim().toLowerCase();
    if (!normalizedCorrect) return false;
    if (cleanOpt === normalizedCorrect) return true;
    const optLetter = cleanOpt.match(/^([a-d])[\.\)\s:]/i)?.[1]?.toLowerCase();
    const correctLetter = normalizedCorrect.match(/^([a-d])(?:[\.\)\s:]|$)/i)?.[1]?.toLowerCase();
    return Boolean(optLetter && correctLetter && optLetter === correctLetter);
  };

  const stepCount = cleaned?.steps?.length ?? 0;
  const hasGiven = Boolean(cleaned?.given && cleaned.given.length > 0);
  const hasAsked = Boolean(cleaned?.asked && cleaned.asked.trim());
  const hasFormulas = Boolean(cleaned?.formulas && cleaned.formulas.length > 0);
  const hasPractice = Boolean(
    practice?.question && Array.isArray(practice.options) && practice.options.length >= 2
  );
  const firstName = student.name.trim().split(' ')[0] || 'kamu';
  const ruleHeading = getPracticalRuleHeading(cleaned?.subject || session.subject);
  const sessionTime = formatChatTime(session.createdAt);
  const quickPrompts = getQuickFollowUpPrompts(cleaned?.subject || session.subject);

  return (
    <div className="space-y-4 animate-calm-enter">
      {isContinuation && (
        <div className="flex items-center gap-3 py-1">
          <div className="h-px flex-1 bg-[#EBD4BC]" />
          <span className="text-[11px] font-bold text-[#9A6B46]">
            Soal baru · {session.subject}
          </span>
          <div className="h-px flex-1 bg-[#EBD4BC]" />
        </div>
      )}

      {/* Right-aligned student message bubble */}
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-[24px] rounded-br-lg bg-white px-4 py-3 text-[#1C1612] shadow-[0_6px_18px_-10px_rgba(120,53,15,0.18)] ring-1 ring-[#F3DFC8]/80 sm:max-w-[75%]">
          <p className="text-[11px] font-bold text-[#C2410C]">
            {session.subject}
            {session.coinsSpent > 0 ? ` · ${session.coinsSpent} koin` : ''}
          </p>
          {safeImg && !imgBroken && (
            <button
              type="button"
              onClick={() => onZoomImage(safeImg)}
              className="group relative mt-2 block overflow-hidden rounded-2xl ring-1 ring-[#F3DFC8] cursor-pointer"
              aria-label="Perbesar foto soal"
            >
              <SecureImage
                src={safeImg}
                alt="Foto soal yang dikirim"
                className="max-h-52 w-full rounded-2xl object-cover"
                onBroken={() => setImgBroken(true)}
              />
              <span className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#1C1612]/65 text-white">
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          )}
          <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-[#1C1612]">
            {session.questionText.trim()
              ? session.questionText.trim()
              : cleaned?.detectedQuestion
                ? formatReadableMath(cleaned.detectedQuestion)
                : 'Tolong bantu bahas soal dari foto ini ya.'}
          </p>
          {sessionTime && (
            <p className="mt-1 text-right text-[10px] font-semibold text-[#9E8B7A] tabular-nums">
              {sessionTime} · ✓✓
            </p>
          )}
        </div>
      </div>

      {/* Left-aligned Guru Les response */}
      {!cleaned ? (
        <div className="max-w-[88%] rounded-2xl bg-white/80 px-4 py-3 text-sm text-[#5C4938] ring-1 ring-[#F3DFC8]">
          Waduh {student.name}, pembahasan soal ini belum sempat kebuka. Coba kirim ulang fotonya ya!
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Collapsible Bolo-style step trace toggle */}
          <div className="flex flex-col items-start">
            <button
              type="button"
              onClick={() => setTraceOpen((v) => !v)}
              className="inline-flex min-h-[32px] items-center gap-1.5 text-xs font-bold text-[#9A5B2F] hover:text-[#7C2D12] cursor-pointer"
            >
              <img
                src={MASCOT_IMAGES.peeking}
                alt=""
                aria-hidden="true"
                className="h-5 w-5 rounded-full bg-white object-contain object-bottom ring-1 ring-[#F3DFC8]"
              />
              <span>
                {stepCount > 0 ? `Lihat ${stepCount} alasan singkat` : 'Lihat ringkasan'}
              </span>
              {traceOpen ? (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {traceOpen && (
              <div className="mt-1.5 w-full max-w-md space-y-2 rounded-2xl bg-white/85 px-3.5 py-3 text-xs text-[#5C4938] ring-1 ring-[#F0DAC1]">
                {hasGiven && (
                  <div>
                    <p className="font-bold text-[#C2410C]">Yang kita tahu:</p>
                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                      {cleaned.given!.map((g, i) => (
                        <li key={i}>{formatReadableMath(g)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {hasAsked && (
                  <div>
                    <p className="font-bold text-[#C2410C]">Yang dicari:</p>
                    <p className="mt-0.5">{formatReadableMath(cleaned.asked!)}</p>
                  </div>
                )}
                {!hasGiven && !hasAsked && (
                  <p>Soal {cleaned.subject} sudah aku baca dan pecah jadi penjelasan simpel.</p>
                )}
              </div>
            )}

            <div className="mt-1.5 max-w-[92%] rounded-[22px] rounded-tl-md bg-[#FFFDF9] px-4 py-3 text-[15px] leading-relaxed text-[#2D2118] shadow-[0_6px_18px_-12px_rgba(120,53,15,0.2)] ring-1 ring-[#F3DFC8]/90 sm:max-w-lg">
              <p>
                Sip {firstName}! Jawabannya adalah{' '}
                <strong className="font-extrabold text-[#1C1612]">
                  {formatReadableMath(cleaned.shortAnswer)}
                </strong>
                . Geser kartu di bawah biar langsung paham ya:
              </p>
            </div>
          </div>

          {session.isDemo && (
            <p className="max-w-lg rounded-2xl bg-[#FFFBEB] px-3.5 py-2 text-xs font-semibold text-[#92400E] ring-1 ring-[#FDE68A]">
              Mode pratinjau lokal — sambungkan AI server untuk jawaban otomatis penuh.
            </p>
          )}

          {/* Swipeable Horizontal Card Carousel (IMG_7206 signature!) */}
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 no-scrollbar sm:-mx-6 sm:px-6">
            {/* Card 1: Jawabannya adalah */}
            <article className="flex w-[80vw] max-w-[280px] shrink-0 snap-start flex-col justify-between rounded-[26px] bg-white p-4 shadow-[0_10px_26px_-14px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-[#C2410C]">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFF0E0]">
                    <BookOpen className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                  </span>
                  <span>Jawabannya adalah:</span>
                </div>
                <p className="mt-3 font-display text-xl leading-snug font-bold text-[#1C1612]">
                  {formatReadableMath(cleaned.shortAnswer)}
                </p>
                {cleaned.conceptSummary && (
                  <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-[#5C4938]">
                    {formatReadableMath(cleaned.conceptSummary)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOpenDetail(session, cleaned)}
                className="playful-press mt-4 flex min-h-[42px] w-full items-center justify-center rounded-full bg-[#FFF3E6] px-4 text-xs font-extrabold text-[#9A3412] hover:bg-[#FFE5CC] cursor-pointer"
              >
                Baca Penjelasan Lengkap
              </button>
            </article>

            {/* Card 2: Kok bisa itu jawabannya */}
            {stepCount > 0 && (
              <article className="flex w-[82vw] max-w-[286px] shrink-0 snap-start flex-col justify-between rounded-[26px] bg-white p-4 shadow-[0_10px_26px_-14px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#C2410C]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFF0E0]">
                      <ListChecks className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                    </span>
                    <span>Kok bisa itu jawabannya:</span>
                  </div>
                  <ol className="mt-3 space-y-2.5">
                    {cleaned.steps.slice(0, 2).map((st, idx) => (
                      <li key={idx} className="text-xs leading-relaxed text-[#4A3B2E]">
                        <span className="font-mono font-bold text-[#EA580C] tabular-nums">
                          {String(st.stepNumber || idx + 1).padStart(2, '0')}.
                        </span>{' '}
                        <strong className="font-bold text-[#1C1612]">
                          {formatReadableMath(st.title)}
                        </strong>
                        <p className="mt-0.5 line-clamp-3 text-[#6B5644]">
                          {formatReadableMath(st.explanation)}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenDetail(session, cleaned)}
                  className="playful-press mt-4 flex min-h-[42px] w-full items-center justify-center rounded-full bg-[#FFF3E6] px-4 text-xs font-extrabold text-[#9A3412] hover:bg-[#FFE5CC] cursor-pointer"
                >
                  {stepCount > 2 ? `Lihat Semua ${stepCount} Alasan` : 'Baca Lebih Jelas'}
                </button>
              </article>
            )}

            {/* Card 3: Rumus & Konsep */}
            {hasFormulas && (
              <article className="flex w-[80vw] max-w-[276px] shrink-0 snap-start flex-col justify-between rounded-[26px] bg-white p-4 shadow-[0_10px_26px_-14px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#C2410C]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFF0E0]">
                      <Compass className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                    </span>
                    <span>{ruleHeading}:</span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {cleaned.formulas.slice(0, 3).map((f, idx) => (
                      <p
                        key={idx}
                        className="overflow-x-auto rounded-xl bg-[#FFF7ED] px-3 py-2 font-mono text-xs font-semibold text-[#9A3412]"
                      >
                        {formatReadableMath(f)}
                      </p>
                    ))}
                  </div>
                </div>
                {cleaned.tutorTip && (
                  <p className="mt-3 line-clamp-2 text-xs text-[#6B5644]">
                    {formatReadableMath(cleaned.tutorTip)}
                  </p>
                )}
              </article>
            )}

            {/* Card 4: Kuis Latihan Interaktif */}
            {hasPractice && practice && (
              <article className="flex w-[84vw] max-w-[292px] shrink-0 snap-start flex-col justify-between rounded-[26px] bg-white p-4 shadow-[0_10px_26px_-14px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]">
                <div>
                  <p className="text-xs font-bold text-[#C2410C]">Tes 1 soal mirip yuk</p>
                  <p className="mt-2 text-xs font-bold leading-relaxed text-[#1C1612]">
                    {formatReadableMath(practice.question)}
                  </p>
                  <div className="mt-2.5 grid gap-1.5">
                    {practice.options.slice(0, 4).map((opt, idx) => {
                      const isSel = selectedOption === opt;
                      const isCor = isOptionCorrect(opt);
                      const showFb = selectedOption !== null;
                      let cls =
                        'playful-press flex min-h-[38px] items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs font-bold transition-colors cursor-pointer ';
                      if (!showFb) {
                        cls +=
                          'border-[#F3DFC8] bg-[#FFFDF9] text-[#1C1612] hover:border-[#F97316] hover:bg-[#FFF7ED]';
                      } else if (isCor) {
                        cls += 'border-[#059669] bg-[#ECFDF5] text-[#065F46]';
                      } else if (isSel && !isCor) {
                        cls += 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]';
                      } else {
                        cls += 'border-[#F5EAE0] bg-[#FAF7F3] text-[#8A7A6B]';
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedOption(opt)}
                          className={cls}
                        >
                          <span className="truncate">{formatReadableMath(opt)}</span>
                          {showFb && isCor && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                          )}
                          {showFb && isSel && !isCor && (
                            <XCircle className="h-3.5 w-3.5 shrink-0 text-[#DC2626]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {selectedOption !== null && (
                  <p className="mt-2.5 text-[11px] font-bold text-[#5C4938]">
                    {isOptionCorrect(selectedOption)
                      ? 'Mantap, benar banget!'
                      : `Jawaban pas: ${formatReadableMath(practice.correctAnswer)}`}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onStartQuiz(session)}
                  className="playful-press mt-3 flex min-h-[40px] w-full items-center justify-center rounded-full bg-[#FFF3E6] px-4 text-xs font-extrabold text-[#9A3412] hover:bg-[#FFE5CC] cursor-pointer"
                >
                  Lanjut ke Kuis 10 Soal →
                </button>
              </article>
            )}

            {/* Card 5: Trik Cepat */}
            {cleaned.tutorTip && (
              <article className="flex w-[76vw] max-w-[260px] shrink-0 snap-start flex-col justify-between rounded-[26px] bg-[#FFFBEB] p-4 shadow-[0_10px_26px_-14px_rgba(180,83,9,0.18)] ring-1 ring-[#FDE68A]">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#B45309]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FEF3C7]">
                      <Lightbulb className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                    </span>
                    <span>Cara Gampang Ingetnya:</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#78350F]">
                    {formatReadableMath(cleaned.tutorTip)}
                  </p>
                </div>
              </article>
            )}
          </div>

          {/* Free Follow-up Q&A messages styled like friendly WA/IG DM bubbles */}
          {session.followUps && session.followUps.length > 0 && (
            <div className="space-y-3 pt-1">
              {session.followUps.map((fu, idx) => {
                const fuTime = formatChatTime(fu.createdAt);
                return (
                  <div key={`${fu.createdAt}-${idx}`} className="space-y-2.5">
                    <div className="flex justify-end">
                      <div className="max-w-[82%] rounded-[22px] rounded-br-md bg-white px-4 py-2.5 text-[15px] leading-relaxed text-[#1C1612] shadow-[0_4px_14px_-10px_rgba(120,53,15,0.2)] ring-1 ring-[#F3DFC8]/80">
                        <p>{fu.question}</p>
                        {fuTime && (
                          <p className="mt-0.5 text-right text-[10px] font-semibold text-[#9E8B7A] tabular-nums">
                            {fuTime} · ✓✓
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <img
                        src={MASCOT_IMAGES.peeking}
                        alt=""
                        aria-hidden="true"
                        className="mt-0.5 h-6 w-6 shrink-0 rounded-full bg-white object-contain object-bottom ring-1 ring-[#F3DFC8]"
                      />
                      <div className="max-w-[84%] rounded-[22px] rounded-tl-md bg-[#FFFDF9] px-4 py-2.5 text-[15px] leading-relaxed text-[#2D2118] shadow-[0_4px_14px_-10px_rgba(120,53,15,0.18)] ring-1 ring-[#F3DFC8]/90">
                        <p className="whitespace-pre-wrap">{formatReadableMath(fu.answer)}</p>
                        {fuTime && (
                          <p className="mt-1 text-right text-[10px] font-semibold text-[#B49A83] tabular-nums">
                            {fuTime}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* One-tap IG/WA-style free follow-up prompt chips on the latest solved card */}
          {isLatest && (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-0.5 no-scrollbar sm:-mx-6 sm:px-6">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onQuickFollowUp(prompt)}
                  className="playful-press shrink-0 rounded-full bg-white/85 px-3.5 py-2 text-xs font-bold text-[#9A3412] shadow-2xs ring-1 ring-[#F0DAC1] hover:bg-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Friendly 10-question quiz invite card right after finishing a homework item */}
          {isLatest && (
            <div className="pt-1">
              {quizDismissed ? (
                <button
                  type="button"
                  onClick={() => setQuizDismissed(false)}
                  className="playful-press inline-flex items-center gap-1.5 rounded-full bg-white/85 px-3.5 py-2 text-xs font-bold text-[#C2410C] ring-1 ring-[#F0DAC1] hover:bg-white cursor-pointer"
                >
                  <Trophy className="h-3.5 w-3.5 text-[#F97316]" aria-hidden="true" />
                  <span>
                    {session.quiz && session.quiz.attemptsCount > 0
                      ? `Rekor kuis: ${session.quiz.bestScore}/${session.quiz.totalQuestions} · Main lagi?`
                      : 'Mau coba kuis 10 soal mirip?'}
                  </span>
                </button>
              ) : (
                <div className="flex items-start gap-2.5">
                  <img
                    src={MASCOT_IMAGES.celebrate}
                    alt=""
                    aria-hidden="true"
                    className="mt-0.5 h-10 w-10 shrink-0 object-contain mascot-shadow-soft"
                  />
                  <div className="flex-1 rounded-[24px] rounded-tl-md bg-white p-4 shadow-[0_10px_26px_-14px_rgba(120,53,15,0.2)] ring-1 ring-[#F3DFC8]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-display text-sm font-bold text-[#1C1612]">
                        Mau coba 10 soal mirip?
                      </p>
                      {session.quiz && session.quiz.attemptsCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-extrabold text-[#047857] tabular-nums">
                          <Trophy className="h-3 w-3" aria-hidden="true" />
                          {session.quiz.bestScore}/{session.quiz.totalQuestions}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#5C4938]">
                      Pilihan ganda A–D acak sesuai soal tadi (±2 menit, gratis).
                      {!session.quiz?.bonusClaimed
                        ? ' Dapat skor ≥ 8/10 bonus +1 koin!'
                        : ' Rekor terbaikmu tersimpan di Riwayat.'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onStartQuiz(session)}
                        className="playful-press inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#1C1612] px-4 text-xs font-bold text-white hover:bg-[#2C231D] whitespace-nowrap cursor-pointer"
                      >
                        <Trophy className="h-3.5 w-3.5 text-[#FDBA74]" aria-hidden="true" />
                        <span>
                          {session.quiz && session.quiz.attemptsCount > 0
                            ? 'Main Lagi · 10 Soal'
                            : 'Mulai Kuis 10 Soal'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuizDismissed(true)}
                        className="playful-press inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#FFF3E6] px-4 text-xs font-bold text-[#9A3412] hover:bg-[#FFE5CC] whitespace-nowrap cursor-pointer"
                      >
                        Nanti dulu
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const HomeworkChatWorkspace: React.FC<HomeworkChatWorkspaceProps> = ({
  appName,
  student,
  activeSubject,
  subjects,
  onSelectSubject,
  threadSessions,
  pendingTurn,
  processingSeconds,
  sendingFollowUpText,
  questionText,
  onQuestionTextChange,
  imageDataUrl,
  imageCompressing,
  onClearImage,
  onOpenCrop,
  onTriggerCamera,
  onTriggerGallery,
  onSubmitMessage,
  onQuickFollowUp,
  onStartQuiz,
  solveCostCoins,
  needsCoins,
  needsAuth,
  solveError,
  inputError,
  adRewardStatus,
  adStarting,
  defaultAdRewardCoins,
  onStartAd,
  onOpenCoins,
  onOpenHistory,
  onOpenProfile,
  onStartNewChat,
  onRelogin,
  onFileDrop,
}) => {
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const [detailSheet, setDetailSheet] = useState<{
    session: HomeworkSession;
    answer: HomeworkAnswer;
  } | null>(null);
  const [mascotBroken, setMascotBroken] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hasMessages = threadSessions.length > 0 || Boolean(pendingTurn);
  const isBusy = Boolean(pendingTurn) || Boolean(sendingFollowUpText) || imageCompressing;
  const canSendTextOrImage = Boolean(questionText.trim()) || Boolean(imageDataUrl);
  const isFreeFollowUpNext =
    threadSessions.length > 0 && !imageDataUrl && Boolean(questionText.trim());

  // Auto-scroll to newest chat item
  useEffect(() => {
    const t = window.setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 80);
    return () => window.clearTimeout(t);
  }, [threadSessions.length, pendingTurn?.id, sendingFollowUpText, threadSessions]);

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [questionText]);

  const handleComposerSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isBusy) return;
    if (!canSendTextOrImage) {
      onTriggerCamera();
      return;
    }
    setAttachMenuOpen(false);
    void onSubmitMessage();
  };

  return (
    <div
      className="bolo-chat-canvas relative flex h-[100dvh] w-full flex-col overflow-hidden text-[#1C1612]"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        onFileDrop(e.dataTransfer.files?.[0]);
      }}
    >
      {/* Drag-and-drop overlay */}
      {dragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#9A3412]/25 backdrop-blur-[2px]">
          <div className="rounded-3xl bg-white px-7 py-5 text-center shadow-xl ring-2 ring-[#F97316]">
            <ImagePlus className="mx-auto h-8 w-8 text-[#EA580C]" aria-hidden="true" />
            <p className="mt-2 font-display text-base font-bold text-[#1C1612]">
              Lepas foto soal di sini
            </p>
          </div>
        </div>
      )}

      {/* Minimal Floating Top Bar (IMG_7205 / IMG_7206 style) */}
      <header className="z-30 shrink-0 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
        <div className="mx-auto flex h-12 max-w-2xl items-center justify-between gap-3">
          {/* Left: Profile / Settings button */}
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Profil & Pengaturan"
            className="playful-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#1C1612] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF9F2] cursor-pointer"
          >
            <UserRound className="h-[19px] w-[19px]" aria-hidden="true" />
          </button>

          {/* Center: App title */}
          <button
            type="button"
            onClick={() => {
              if (hasMessages) onStartNewChat();
            }}
            className="min-w-0 text-center cursor-pointer"
            title={hasMessages ? 'Mulai chat PR baru' : appName}
          >
            <div className="font-display text-base font-bold tracking-tight text-[#1C1612] truncate">
              {appName}
            </div>
            <div className="text-[11px] font-semibold text-[#9A6B46] truncate">
              {activeSubject?.shortLabel ?? student.gradeLabel}
            </div>
          </button>

          {/* Right: Coins + History circle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenCoins}
              aria-label={`Saldo ${student.coins} koin`}
              className="playful-press inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-extrabold text-[#9A3412] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF7ED] cursor-pointer"
            >
              <Coins className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
              <span className="tabular-nums">{student.coins}</span>
            </button>
            <button
              type="button"
              onClick={onOpenHistory}
              aria-label="Riwayat PR"
              className="playful-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#1C1612] shadow-[0_6px_18px_-8px_rgba(120,53,15,0.22)] ring-1 ring-[#F3DFC8]/70 hover:bg-[#FFF9F2] cursor-pointer"
            >
              <Clock className="h-[19px] w-[19px]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Chat Feed */}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 pt-2 pb-4 sm:px-6">
          {!hasMessages ? (
            /* Empty Chat Greeting with resting plush mascot */
            <div className="flex flex-1 flex-col justify-between pt-4 sm:pt-8">
              <div className="text-center">
                <p className="text-xs font-bold text-[#9A6B46]">
                  {student.gradeLabel} · {student.fase}
                </p>
                <h1 className="mt-1.5 font-display text-[1.75rem] leading-[1.18] font-semibold tracking-tight text-[#1C1612] sm:text-[2.15rem]">
                  Hai {student.name.split(' ')[0]}!
                  <br />
                  Yuk beresin PR bareng.
                </h1>
                <p className="mx-auto mt-2 max-w-xs text-sm text-[#6B5644]">
                  Chat santai aja kayak di WA—ketik soalnya atau tekan <strong>+</strong> buat foto.
                </p>

                {/* Clean horizontal subject switcher */}
                <div
                  role="radiogroup"
                  aria-label="Pilih mata pelajaran"
                  className="mx-auto mt-5 flex max-w-lg gap-2 overflow-x-auto px-1 pb-1 no-scrollbar sm:flex-wrap sm:justify-center"
                >
                  {subjects.map((subj) => {
                    const active = activeSubject?.id === subj.id;
                    return (
                      <button
                        key={subj.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onSelectSubject(subj)}
                        className={`playful-press min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#1C1612] text-white shadow-sm'
                            : 'bg-white/80 text-[#5C4938] ring-1 ring-[#EBD4BC] hover:bg-white hover:text-[#1C1612]'
                        }`}
                      >
                        {subj.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mascot resting calmly above the floating composer */}
              <div className="mt-auto flex justify-center pt-4">
                {mascotBroken ? (
                  <div className="mb-4 flex h-28 w-28 items-center justify-center rounded-full bg-[#FDE4C4]">
                    <BookOpen className="h-10 w-10 text-[#EA580C]" aria-hidden="true" />
                  </div>
                ) : (
                  <img
                    src={MASCOT_IMAGES.thinking}
                    alt="Maskot Guru Les siap mendengarkan soal PR"
                    referrerPolicy="no-referrer"
                    onError={() => setMascotBroken(true)}
                    className="animate-mascot-breathe h-48 w-48 object-contain object-bottom select-none mascot-shadow-soft sm:h-56 sm:w-56"
                  />
                )}
              </div>
            </div>
          ) : (
            /* Active Multi-Turn Chat Stream */
            <div className="flex flex-1 flex-col space-y-6 pb-2">
              {threadSessions.map((sess, idx) => (
                <SessionCarouselTurn
                  key={sess.id}
                  session={sess}
                  student={student}
                  isContinuation={idx > 0}
                  isLatest={idx === threadSessions.length - 1 && !pendingTurn}
                  isBusy={isBusy}
                  onQuickFollowUp={onQuickFollowUp}
                  onStartQuiz={onStartQuiz}
                  onZoomImage={(url) => setZoomUrl(url)}
                  onOpenDetail={(s, ans) => setDetailSheet({ session: s, answer: ans })}
                />
              ))}

              {/* Optimistic free follow-up sending state */}
              {sendingFollowUpText && (
                <div className="space-y-2.5 animate-calm-enter">
                  <div className="flex justify-end">
                    <div className="max-w-[82%] rounded-[22px] rounded-br-md bg-white px-4 py-2.5 text-[15px] text-[#1C1612] shadow-sm ring-1 ring-[#F3DFC8]/80">
                      {sendingFollowUpText}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#9A5B2F]">
                    <span className="inline-flex gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#EA580C] animate-bolo-dot-1" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#EA580C] animate-bolo-dot-2" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[#EA580C] animate-bolo-dot-3" />
                    </span>
                    <span>Menulis penjelasan...</span>
                  </div>
                </div>
              )}

              {/* Pending solve turn — IMG_7205 animated thinking trace + mascot! */}
              {pendingTurn && (
                <div className="flex flex-1 flex-col justify-between space-y-5 animate-calm-enter">
                  <div className="space-y-4">
                    {threadSessions.length > 0 && (
                      <div className="flex items-center gap-3 py-1">
                        <div className="h-px flex-1 bg-[#EBD4BC]" />
                        <span className="text-[11px] font-bold text-[#9A6B46]">
                          Soal baru · {pendingTurn.subject}
                        </span>
                        <div className="h-px flex-1 bg-[#EBD4BC]" />
                      </div>
                    )}

                    {/* Student outgoing bubble */}
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-[24px] rounded-br-lg bg-white px-4 py-3 shadow-[0_6px_18px_-10px_rgba(120,53,15,0.18)] ring-1 ring-[#F3DFC8]/80">
                        <p className="text-[11px] font-bold text-[#C2410C]">
                          {pendingTurn.subject}
                        </p>
                        {pendingTurn.imageDataUrl && (
                          <img
                            src={pendingTurn.imageDataUrl}
                            alt="Foto soal sedang dibaca"
                            className="mt-2 max-h-48 w-full rounded-2xl object-cover ring-1 ring-[#F3DFC8]"
                          />
                        )}
                        {pendingTurn.questionText && (
                          <p className="mt-1.5 whitespace-pre-wrap text-[15px] text-[#1C1612]">
                            {pendingTurn.questionText}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Bolo-style step-by-step Thinking Trace */}
                    <div className="space-y-3 pt-1" aria-live="polite">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#6B5644]">
                        <span className="inline-flex gap-1" aria-hidden="true">
                          <span className="h-2 w-2 rounded-full bg-[#EA580C] animate-bolo-dot-1" />
                          <span className="h-2 w-2 rounded-full bg-[#EA580C] animate-bolo-dot-2" />
                          <span className="h-2 w-2 rounded-full bg-[#EA580C] animate-bolo-dot-3" />
                        </span>
                        <span>Berpikir...</span>
                      </div>

                      <div className="space-y-2.5 pl-0.5 text-sm text-[#4A3B2E]">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#EA580C] shadow-xs ring-1 ring-[#F3DFC8]">
                            <BookOpen className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span>
                            {pendingTurn.imageDataUrl
                              ? 'Membaca tulisan di foto soalmu'
                              : 'Memahami pertanyaan PR kamu'}
                          </span>
                        </div>

                        {processingSeconds >= 2 && (
                          <div className="flex items-center gap-3 animate-calm-enter">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#EA580C] shadow-xs ring-1 ring-[#F3DFC8]">
                              <Compass className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span>Mencocokkan rumus & materi {pendingTurn.subject}</span>
                          </div>
                        )}

                        {processingSeconds >= 7 && (
                          <div className="flex items-center gap-3 animate-calm-enter">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#EA580C] shadow-xs ring-1 ring-[#F3DFC8]">
                              <ListChecks className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span>Menyusun langkah mudah dipahami</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Calm thinking mascot resting right above composer */}
                  <div className="flex justify-center pt-4">
                    {!mascotBroken && (
                      <img
                        src={MASCOT_IMAGES.thinking}
                        alt="Maskot Guru Les sedang berpikir"
                        referrerPolicy="no-referrer"
                        onError={() => setMascotBroken(true)}
                        className="animate-mascot-breathe h-44 w-44 object-contain object-bottom select-none mascot-shadow-soft sm:h-52 sm:w-52"
                      />
                    )}
                  </div>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>
          )}
        </div>
      </main>

      {/* Floating Bottom Chat Composer (IMG_7205 / IMG_7206 signature!) */}
      <div className="relative z-30 shrink-0 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="mx-auto max-w-2xl space-y-2">
          {/* Error / Coin CTA alert */}
          {(solveError || inputError) && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-4 py-2.5 text-xs font-bold text-[#991B1B] shadow-md ring-1 ring-[#FECACA]"
            >
              <span>{solveError || inputError}</span>
              {needsAuth ? (
                <button
                  type="button"
                  onClick={onRelogin}
                  className="rounded-full bg-[#1C1612] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  Masuk Ulang
                </button>
              ) : needsCoins ? (
                <div className="flex items-center gap-1.5">
                  {!student.isAdFree && (
                    <button
                      type="button"
                      disabled={adStarting}
                      onClick={onStartAd}
                      className="inline-flex items-center gap-1 rounded-full bg-[#059669] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                    >
                      <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      +{adRewardStatus?.rewardCoins ?? defaultAdRewardCoins} Gratis
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenCoins}
                    className="inline-flex items-center gap-1 rounded-full bg-[#EA580C] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                    Isi Koin
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {/* + Attachment Popover Menu */}
          {attachMenuOpen && (
            <div className="animate-calm-enter rounded-[26px] bg-white p-3 shadow-[0_16px_40px_-14px_rgba(120,53,15,0.3)] ring-1 ring-[#F3DFC8]">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    onTriggerCamera();
                  }}
                  className="playful-press flex min-h-[50px] items-center gap-2.5 rounded-2xl bg-[#FFF6EC] px-3.5 text-left text-sm font-bold text-[#1C1612] hover:bg-[#FFEAD2] cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                  <span>Kamera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    onTriggerGallery();
                  }}
                  className="playful-press flex min-h-[50px] items-center gap-2.5 rounded-2xl bg-[#FFF6EC] px-3.5 text-left text-sm font-bold text-[#1C1612] hover:bg-[#FFEAD2] cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                  <span>Galeri</span>
                </button>
              </div>

              {/* Quick subject switcher inside attachment menu */}
              <div className="mt-2.5 border-t border-[#F4E6D6] pt-2.5">
                <p className="mb-1.5 px-1 text-[11px] font-bold text-[#9A6B46]">
                  Mata pelajaran soal
                </p>
                <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {subjects.map((subj) => {
                    const active = activeSubject?.id === subj.id;
                    return (
                      <button
                        key={subj.id}
                        type="button"
                        onClick={() => {
                          onSelectSubject(subj);
                          setAttachMenuOpen(false);
                        }}
                        className={`min-h-[34px] shrink-0 rounded-full px-3 text-xs font-bold whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#1C1612] text-white'
                            : 'bg-[#FFF7ED] text-[#5C4938] hover:bg-[#FFEAD2]'
                        }`}
                      >
                        {subj.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {hasMessages && (
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen(false);
                    onStartNewChat();
                  }}
                  className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-2xl border border-[#F3DFC8] text-xs font-bold text-[#9A3412] hover:bg-[#FFF7ED] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mulai Chat PR Baru</span>
                </button>
              )}
            </div>
          )}

          {/* Photo Attachment Preview floating above composer pill */}
          {(imageDataUrl || imageCompressing) && (
            <div className="flex items-center gap-2.5 rounded-2xl bg-white p-2 shadow-sm ring-1 ring-[#F3DFC8]">
              {imageCompressing ? (
                <div className="flex items-center gap-2 px-2 py-1 text-xs font-bold text-[#7C5A3E]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#EA580C]" aria-hidden="true" />
                  <span>Menyiapkan foto soal...</span>
                </div>
              ) : imageDataUrl ? (
                <>
                  <img
                    src={imageDataUrl}
                    alt="Pratinjau lampiran foto soal"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-[#F3DFC8]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#1C1612]">
                      Foto soal siap · {estimateDataUrlKb(imageDataUrl)} KB
                    </p>
                    <p className="text-[11px] text-[#7C6553] tabular-nums">
                      {threadSessions.length > 0
                        ? `Soal baru di chat · ${solveCostCoins} koin`
                        : `${activeSubject?.shortLabel ?? 'PR'} · ${solveCostCoins} koin`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenCrop}
                    className="playful-press inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[#FFF3E6] px-3 text-xs font-bold text-[#9A3412] hover:bg-[#FFE5CC] cursor-pointer"
                  >
                    <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                    Potong
                  </button>
                  <button
                    type="button"
                    onClick={onClearImage}
                    aria-label="Hapus foto lampiran"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#7C6553] hover:bg-[#FEE2E2] hover:text-[#DC2626] cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              ) : null}
            </div>
          )}

          {/* Main Floating Composer Bar */}
          <form
            onSubmit={handleComposerSubmit}
            className="flex items-end gap-1.5 rounded-[28px] bg-white py-1.5 pr-1.5 pl-4 shadow-[0_12px_32px_-12px_rgba(120,53,15,0.24)] ring-1 ring-[#F3DFC8]/80"
          >
            <label htmlFor="chat-composer-input" className="sr-only">
              Tulis soal atau pertanyaan lanjutan
            </label>
            <textarea
              ref={textareaRef}
              id="chat-composer-input"
              rows={1}
              value={questionText}
              onChange={(e) => onQuestionTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleComposerSubmit();
                }
              }}
              maxLength={4000}
              disabled={isBusy}
              placeholder={
                imageDataUrl
                  ? 'Catatan tambahan (opsional)...'
                  : threadSessions.length > 0
                    ? 'Tanya lanjutan gratis di sini...'
                    : 'Ketik soal atau foto PR kamu...'
              }
              className="max-h-28 min-h-[42px] flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-snug text-[#1C1612] placeholder:text-[#9E8B7A] outline-none disabled:opacity-60"
            />

            <button
              type="button"
              onClick={() => setAttachMenuOpen((v) => !v)}
              aria-label="Lampiran foto atau menu soal"
              aria-expanded={attachMenuOpen}
              className={`playful-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                attachMenuOpen
                  ? 'bg-[#FFF3E6] text-[#C2410C]'
                  : 'text-[#5C4938] hover:bg-[#FFF6EC] hover:text-[#1C1612]'
              }`}
            >
              <Plus
                className={`h-5 w-5 transition-transform duration-200 ${
                  attachMenuOpen ? 'rotate-45' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <button
              type="submit"
              disabled={isBusy}
              aria-label={
                canSendTextOrImage
                  ? isFreeFollowUpNext
                    ? 'Kirim pertanyaan lanjutan gratis'
                    : 'Kirim soal PR'
                  : 'Buka kamera foto soal'
              }
              className="playful-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#FF8533] to-[#EA580C] text-white shadow-[0_6px_16px_-4px_rgba(234,88,12,0.6)] hover:brightness-105 disabled:opacity-55 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : canSendTextOrImage ? (
                <Send className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Camera className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </form>

          {/* Subtle single-line cost guidance */}
          <p className="text-center text-[11px] font-semibold text-[#9A6B46] tabular-nums">
            {threadSessions.length > 0
              ? `Tanya teks gratis · Kirim foto soal baru ${solveCostCoins} koin`
              : `1 soal baru = ${solveCostCoins} koin · Tanya lanjutan gratis`}
          </p>
        </div>
      </div>

      {/* Full Solution Bottom Sheet Drawer */}
      {detailSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1612]/45 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={() => setDetailSheet(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Pembahasan lengkap"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[32px] bg-white shadow-2xl sm:rounded-[32px]"
          >
            <div className="shrink-0 border-b border-[#F4E6D6] px-5 pt-3 pb-3.5">
              <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#E6D5C3] sm:hidden" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#C2410C]">
                    {detailSheet.answer.subject} · Jawabannya adalah:
                  </p>
                  <h3 className="truncate font-display text-lg font-bold text-[#1C1612]">
                    {formatReadableMath(detailSheet.answer.shortAnswer)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailSheet(null)}
                  aria-label="Tutup penjelasan"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFF6EC] text-[#5C4938] hover:bg-[#FFEAD2] cursor-pointer"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
              {detailSheet.answer.detectedQuestion && (
                <div>
                  <p className="text-xs font-bold text-[#9A6B46]">Soalnya:</p>
                  <p className="mt-1 whitespace-pre-wrap text-[15px] font-semibold leading-relaxed text-[#1C1612]">
                    {formatReadableMath(detailSheet.answer.detectedQuestion)}
                  </p>
                </div>
              )}

              {detailSheet.answer.given && detailSheet.answer.given.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[#C2410C]">Yang kita tahu:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm leading-relaxed text-[#2D2118]">
                    {detailSheet.answer.given.map((g, idx) => (
                      <li key={idx}>{formatReadableMath(g)}</li>
                    ))}
                  </ul>
                </div>
              )}

              {detailSheet.answer.asked && (
                <div>
                  <p className="text-xs font-bold text-[#C2410C]">Yang dicari:</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-[#2D2118]">
                    {formatReadableMath(detailSheet.answer.asked)}
                  </p>
                </div>
              )}

              {detailSheet.answer.formulas && detailSheet.answer.formulas.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[#C2410C]">
                    {getPracticalRuleHeading(detailSheet.answer.subject)}:
                  </p>
                  <div className="mt-1.5 space-y-1.5">
                    {detailSheet.answer.formulas.map((f, idx) => (
                      <p
                        key={idx}
                        className="overflow-x-auto rounded-2xl bg-[#FFF6EC] px-3.5 py-2 text-sm font-semibold text-[#9A3412]"
                      >
                        {formatReadableMath(f)}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {detailSheet.answer.steps && detailSheet.answer.steps.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[#C2410C]">Kok bisa itu jawabannya:</p>
                  <ol className="mt-2 divide-y divide-[#F4E6D6]">
                    {detailSheet.answer.steps.map((st, idx) => (
                      <li key={idx} className="flex gap-3 py-3 first:pt-1">
                        <span className="shrink-0 pt-0.5 font-mono text-sm font-bold text-[#EA580C] tabular-nums">
                          {String(st.stepNumber || idx + 1).padStart(2, '0')}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-display text-[15px] font-bold text-[#1C1612]">
                            {formatReadableMath(st.title)}
                          </h4>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#4A3B2E]">
                            {formatReadableMath(st.explanation)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {detailSheet.answer.tutorTip && (
                <div className="rounded-2xl bg-[#FFFBEB] px-4 py-3 text-sm leading-relaxed text-[#78350F] ring-1 ring-[#FDE68A]">
                  <p className="text-xs font-bold text-[#B45309]">Cara gampang ingetnya:</p>
                  <p className="mt-1">{formatReadableMath(detailSheet.answer.tutorTip)}</p>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = detailSheet.session;
                  setDetailSheet(null);
                  onStartQuiz(target);
                }}
                className="playful-press flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#2C231D] cursor-pointer"
              >
                <Trophy className="h-4 w-4 text-[#FDBA74]" aria-hidden="true" />
                <span>Tes Pemahaman · Kuis 10 Soal</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Zoom Lightbox */}
      {zoomUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1612]/90 p-4 backdrop-blur-xs"
          onClick={() => setZoomUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Foto soal diperbesar"
        >
          <button
            type="button"
            onClick={() => setZoomUrl(null)}
            aria-label="Tutup foto"
            className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <SecureImage
            src={zoomUrl}
            alt="Foto soal diperbesar"
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
