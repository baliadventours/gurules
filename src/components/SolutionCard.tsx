import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Send,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { cleanHomeworkAnswer } from '../shared/cleanAnswer.ts';
import { formatReadableMath } from '../shared/formatMath.ts';
import type { HomeworkSession, StudentProfile } from '../shared/types.ts';
import { SecureImage } from './SecureImage.tsx';

interface SolutionCardProps {
  student: StudentProfile;
  session: HomeworkSession;
  onFollowUp: (sessionId: string, question: string) => Promise<void>;
  onNewSubject: () => void;
  onRetakePhoto: () => void;
  onBackToHistory?: () => void;
}

export const SolutionCard: React.FC<SolutionCardProps> = ({
  student,
  session,
  onFollowUp,
  onNewSubject,
  onRetakePhoto,
  onBackToHistory,
}) => {
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [followUpText, setFollowUpText] = useState('');
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [imageBroken, setImageBroken] = useState(false);
  const [photoZoomOpen, setPhotoZoomOpen] = useState(false);
  const [questionExpanded, setQuestionExpanded] = useState(true);

  const answer = session.answer
    ? cleanHomeworkAnswer(session.answer, session.subject, session.questionText)
    : null;
  if (!answer) {
    return (
      <div className="rounded-[28px] bg-white p-6 shadow-[0_8px_28px_-10px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-8">
        <p className="text-base text-[#334155]">
          Waduh {student.name}, pembahasan buat soal ini belum kebuka nih.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetakePhoto}
            className="playful-press inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#F97316] px-5 py-2.5 font-display text-sm font-bold text-white hover:bg-[#EA580C]"
          >
            <Camera className="h-4 w-4" />
            Coba Soal Lain
          </button>
        </div>
      </div>
    );
  }

  const practice = answer.practice;
  const normalizedCorrect = practice?.correctAnswer?.trim().toLowerCase() ?? '';

  const isOptionCorrect = (option: string) => {
    const cleanOpt = option.trim().toLowerCase();
    if (!normalizedCorrect) return false;
    if (cleanOpt === normalizedCorrect) return true;
    const optLetter = cleanOpt.match(/^([a-d])[\.\)\s:]/i)?.[1]?.toLowerCase();
    const correctLetter = normalizedCorrect.match(/^([a-d])(?:[\.\)\s:]|$)/i)?.[1]?.toLowerCase();
    if (optLetter && correctLetter && optLetter === correctLetter) return true;
    return false;
  };

  const formattedDate = (() => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(session.createdAt));
    } catch {
      return '';
    }
  })();

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = followUpText.trim();
    if (!trimmed) return;
    setFollowUpError(null);
    setSendingFollowUp(true);
    try {
      await onFollowUp(session.id, trimmed);
      setFollowUpText('');
    } catch (err) {
      setFollowUpError(
        err instanceof Error ? err.message : 'Yah, pertanyaanmu gagal terkirim. Coba lagi ya!'
      );
    } finally {
      setSendingFollowUp(false);
    }
  };

  const safeImageUrl =
    session.imageUrl &&
    (session.imageUrl.startsWith('/api/images/') || session.imageUrl.startsWith('data:image/'))
      ? session.imageUrl
      : null;

  const questionDisplay = formatReadableMath(
    answer.detectedQuestion || session.questionText || 'Soal dari foto yang kamu kirim'
  );
  const isLongQuestion = questionDisplay.length > 140;
  const hasGiven = Array.isArray(answer.given) && answer.given.length > 0;
  const hasAsked = Boolean(answer.asked && answer.asked.trim());
  const hasFormulas = Array.isArray(answer.formulas) && answer.formulas.length > 0;
  const hasSteps = Array.isArray(answer.steps) && answer.steps.length > 0;

  return (
    <div className="animate-calm-enter">
      {/* Pinned question strip — stays visible at the top while scrolling through steps */}
      <div className="sticky top-0 z-20 -mx-3.5 border-b border-[#F3DFC8] bg-[#FFF8F1]/95 px-3.5 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="mx-auto flex items-start gap-2.5 rounded-2xl bg-white px-3 py-2.5 shadow-[0_4px_16px_-10px_rgba(249,115,22,0.2)] ring-1 ring-[#F3DFC8]">
          {safeImageUrl && !imageBroken && (
            <button
              type="button"
              onClick={() => setPhotoZoomOpen(true)}
              aria-label="Perbesar foto soal"
              className="group relative w-14 shrink-0 overflow-hidden rounded-xl bg-[#FFF7ED] ring-1 ring-[#F3DFC8] sm:w-20"
            >
              <SecureImage
                src={safeImageUrl}
                alt="Foto soal yang kamu kirim"
                className="aspect-[4/3] w-full object-cover"
                onBroken={() => setImageBroken(true)}
              />
              <span className="absolute inset-0 flex items-center justify-center bg-[#182233]/0 text-white transition-colors group-hover:bg-[#182233]/35">
                <ZoomIn className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
              </span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#D94E00]">
                Soal · {answer.subject || session.subject}
              </p>
              <div className="flex items-center gap-1 shrink-0">
                {isLongQuestion && (
                  <button
                    type="button"
                    onClick={() => setQuestionExpanded((v) => !v)}
                    className="inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 text-[11px] font-bold text-[#6B5A4D] hover:bg-[#FFF0E0] hover:text-[#C2410C]"
                  >
                    {questionExpanded ? (
                      <>
                        Ringkas
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Penuh
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                )}
                {onBackToHistory && (
                  <button
                    type="button"
                    onClick={onBackToHistory}
                    className="playful-press inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold text-[#334155] hover:bg-[#FFF0E0] whitespace-nowrap"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Riwayat
                  </button>
                )}
              </div>
            </div>
            <p
              className={`mt-0.5 whitespace-pre-wrap text-sm font-semibold leading-snug text-[#17253B] sm:text-[15px] ${
                isLongQuestion && !questionExpanded ? 'line-clamp-2' : ''
              }`}
            >
              {questionDisplay}
            </p>
          </div>
        </div>
      </div>

      <article className="mt-3 rounded-3xl bg-white p-4 shadow-[0_8px_24px_-12px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-6">
        {/* Top context row */}
        <div className="border-b border-[#F6E6D4] pb-3.5">
          <p className="text-xs font-semibold text-[#6B5A4D]">
            {student.gradeLabel} · {student.fase}
            {formattedDate ? ` · ${formattedDate}` : ''}
          </p>
          <h2 className="mt-0.5 font-display text-xl text-[#17253B] sm:text-2xl">
            Beres! Ini jawabannya, {student.name}
          </h2>
        </div>

        {/* Preview mode notice */}
        {session.isDemo && (
          <div className="mt-3.5 rounded-2xl bg-[#FFFBEB] px-4 py-3 text-sm leading-relaxed text-[#92400E] ring-1 ring-[#FDE68A]">
            <strong className="font-bold">Mode pratinjau lokal.</strong> Sambungkan Cloudflare Workers AI biar jawaban langsung dihitung otomatis.
          </div>
        )}

        {/* Answer highlight */}
        <section className="mt-4 rounded-2xl bg-[#FFF4E8] px-4 py-3.5 ring-1 ring-[#FFD8B5]">
          <p className="text-xs font-bold text-[#C2410C]">
            Jawaban:
          </p>
          <p className="mt-0.5 whitespace-pre-wrap font-display text-xl leading-snug text-[#17253B] sm:text-2xl">
            {formatReadableMath(answer.shortAnswer)}
          </p>
          {answer.conceptSummary && (
            <p className="mt-1.5 text-sm leading-relaxed text-[#334155]">
              {formatReadableMath(answer.conceptSummary)}
            </p>
          )}
        </section>

        {/* Kurikulum Merdeka style breakdown: Diketahui -> Ditanya -> Rumus -> Dijawab */}
        {(hasGiven || hasAsked || hasFormulas || hasSteps) && (
          <section className="mt-5">
            <h3 className="font-display text-base text-[#17253B] sm:text-lg">
              Pembahasan
            </h3>

            <div className="mt-2 divide-y divide-[#F6E6D4] overflow-hidden rounded-2xl border border-[#F3DFC8] bg-[#FFFBF7]">
              {hasGiven && (
                <div className="px-4 py-3">
                  <p className="font-display text-sm text-[#C2410C] sm:text-[15px]">
                    Diketahui:
                  </p>
                  <ul className="mt-1 space-y-0.5 pl-5 text-[15px] leading-relaxed text-[#17253B] list-disc marker:text-[#FB923C]">
                    {answer.given!.map((item, idx) => (
                      <li key={`${idx}-${item.slice(0, 12)}`}>{formatReadableMath(item)}</li>
                    ))}
                  </ul>
                </div>
              )}

              {hasAsked && (
                <div className="px-4 py-3">
                  <p className="font-display text-sm text-[#C2410C] sm:text-[15px]">
                    Ditanya:
                  </p>
                  <p className="mt-0.5 text-[15px] leading-relaxed text-[#17253B]">
                    {formatReadableMath(answer.asked!)}
                  </p>
                </div>
              )}

              {hasFormulas && (
                <div className="px-4 py-3">
                  <p className="font-display text-sm text-[#C2410C] sm:text-[15px]">
                    Rumus:
                  </p>
                  <div className="mt-1 space-y-1">
                    {answer.formulas.map((formula, idx) => (
                      <p
                        key={`${idx}-${formula.slice(0, 12)}`}
                        className="overflow-x-auto font-mono text-sm leading-relaxed text-[#C2410C] sm:text-base"
                      >
                        {formatReadableMath(formula)}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {hasSteps && (
                <div className="bg-white px-4 py-3">
                  <p className="font-display text-sm text-[#C2410C] sm:text-[15px]">
                    Dijawab:
                  </p>
                  <ol className="mt-1.5 divide-y divide-[#F6E6D4]">
                    {answer.steps.map((step, idx) => {
                      const num = String(step.stepNumber || idx + 1).padStart(2, '0');
                      return (
                        <li key={`${num}-${idx}`} className="flex gap-3 py-3 first:pt-1 last:pb-0.5">
                          <span className="shrink-0 pt-0.5 font-mono text-sm font-bold text-[#EA580C] tabular-nums">
                            {num}.
                          </span>
                          <div className="min-w-0 flex-1">
                            <h4 className="font-display text-[15px] text-[#17253B] sm:text-base">
                              {formatReadableMath(step.title)}
                            </h4>
                            <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed text-[#334155]">
                              {formatReadableMath(step.explanation)}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
            </div>
          </section>
        )}

      {/* Friendly tutor tip */}
      {answer.tutorTip && (
        <section className="mt-4 rounded-2xl bg-[#FFFBEB] px-4 py-3.5 ring-1 ring-[#FDE68A]/70">
          <p className="text-xs font-bold text-[#B45309]">
            Trik biar gampang inget
          </p>
          <p className="mt-1 text-sm leading-relaxed text-[#78350F]">
            {formatReadableMath(answer.tutorTip)}
          </p>
        </section>
      )}

      {/* Interactive practice mini-quiz */}
      {practice && practice.question && Array.isArray(practice.options) && practice.options.length >= 2 && (
        <section className="mt-5 border-t border-[#F6E6D4] pt-4">
          <div className="flex items-center gap-1.5">
            <HelpCircle className="h-5 w-5 text-[#F97316]" />
            <h3 className="font-display text-base text-[#17253B] sm:text-lg">
              Tes 1 soal mirip yuk!
            </h3>
          </div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-[#17253B]">
            {formatReadableMath(practice.question)}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {practice.options.map((opt, idx) => {
              const isSelected = selectedOption === opt;
              const isCorrect = isOptionCorrect(opt);
              const showFeedback = selectedOption !== null;

              let buttonClasses =
                'playful-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-bold transition-colors';
              if (!showFeedback) {
                buttonClasses +=
                  ' border-[#F3DFC8] bg-white text-[#17253B] hover:border-[#F97316] hover:bg-[#FFF7ED]';
              } else if (isCorrect) {
                buttonClasses +=
                  ' border-[#059669] bg-[#ECFDF5] text-[#065F46]';
              } else if (isSelected && !isCorrect) {
                buttonClasses +=
                  ' border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]';
              } else {
                buttonClasses +=
                  ' border-[#F6E6D4] bg-[#FFFBF7] text-[#64748B]';
              }

              return (
                <button
                  key={`${idx}-${opt.slice(0, 12)}`}
                  type="button"
                  onClick={() => setSelectedOption(opt)}
                  className={buttonClasses}
                >
                  <span>{formatReadableMath(opt)}</span>
                  {showFeedback && isCorrect && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
                  )}
                  {showFeedback && isSelected && !isCorrect && (
                    <XCircle className="h-4 w-4 shrink-0 text-[#DC2626]" />
                  )}
                </button>
              );
            })}
          </div>
          {selectedOption !== null && (
            <div className="mt-3 rounded-2xl bg-[#FFF7ED] px-4 py-3 text-sm leading-relaxed text-[#334155]">
              <p className="font-bold text-[#17253B]">
                {isOptionCorrect(selectedOption)
                  ? 'Mantap, bener banget!'
                  : `Hampir! Jawaban yang pas: ${formatReadableMath(practice.correctAnswer)}.`}
              </p>
              {practice.explanation && (
                <p className="mt-0.5">{formatReadableMath(practice.explanation)}</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Follow-up Q&A (Free!) */}
      <section className="mt-5 border-t border-[#F6E6D4] pt-4">
        <h3 className="font-display text-base text-[#17253B] sm:text-lg">
          Masih bingung? Tanya lanjutan (gratis!)
        </h3>

        {session.followUps && session.followUps.length > 0 && (
          <div className="mt-3 divide-y divide-[#F3DFC8] rounded-2xl bg-[#FFF7ED] px-4">
            {session.followUps.map((entry, idx) => (
              <div key={`${entry.createdAt}-${idx}`} className="py-3">
                <p className="text-sm font-bold text-[#17253B]">
                  {student.name}: {entry.question}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#334155]">
                  {formatReadableMath(entry.answer)}
                </p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleFollowUpSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="followup-input" className="sr-only">
            Tanya lanjutan
          </label>
          <input
            id="followup-input"
            type="text"
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            maxLength={500}
            placeholder="Contoh: Kok angka 7 pindah ruas jadi positif sih?"
            className="min-h-[46px] flex-1 rounded-2xl border border-[#F3DFC8] bg-[#FFFBF7] px-4 py-2.5 text-base text-[#17253B] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#F97316] focus:bg-white sm:text-sm"
          />
          <button
            type="submit"
            disabled={sendingFollowUp || !followUpText.trim()}
            className="playful-press inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#F97316] px-5 py-2.5 font-display text-sm text-white hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" />
            {sendingFollowUp ? 'Mengirim...' : 'Tanya Gratis'}
          </button>
        </form>
        {followUpError && (
          <p className="mt-2 text-sm font-semibold text-[#B91C1C]" role="alert">
            {followUpError}
          </p>
        )}
      </section>

      {/* Bottom next actions */}
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#F6E6D4] pt-4">
        <button
          type="button"
          onClick={onNewSubject}
          className="playful-press inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#F97316] px-5 py-2.5 font-display text-sm text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 sm:text-base"
        >
          Kerjain PR Lainnya
        </button>
        <button
          type="button"
          onClick={onRetakePhoto}
          className="playful-press inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl border border-[#F3DFC8] bg-white px-5 py-2.5 font-display text-sm text-[#17253B] hover:border-[#FDBA74] hover:bg-[#FFF7ED] whitespace-nowrap shrink-0 sm:text-base"
        >
          <Camera className="h-4 w-4 text-[#F97316]" />
          Foto Soal Baru
        </button>
      </div>
      </article>

      {/* Photo zoom lightbox */}
      {photoZoomOpen && safeImageUrl && !imageBroken && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/85 p-4 backdrop-blur-xs"
          onClick={() => setPhotoZoomOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Foto soal diperbesar"
        >
          <button
            type="button"
            onClick={() => setPhotoZoomOpen(false)}
            aria-label="Tutup foto"
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <SecureImage
            src={safeImageUrl}
            alt="Foto soal diperbesar"
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain shadow-2xl"
            onBroken={() => setImageBroken(true)}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
