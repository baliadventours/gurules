import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  HelpCircle,
  Send,
  XCircle,
} from 'lucide-react';
import { formatReadableMath } from '../shared/formatMath.ts';
import type { HomeworkSession, StudentProfile } from '../shared/types.ts';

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

  const answer = session.answer;
  if (!answer) {
    return (
      <div className="rounded-[28px] bg-white p-6 shadow-[0_8px_28px_-10px_rgba(37,99,235,0.12)] ring-1 ring-[#D9E8F7] sm:p-8">
        <p className="text-base text-[#334155]">
          Waduh {student.name}, pembahasan buat soal ini belum kebuka nih.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onRetakePhoto}
            className="playful-press inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8]"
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

  return (
    <article className="animate-calm-enter rounded-[28px] bg-white p-6 shadow-[0_8px_28px_-10px_rgba(37,99,235,0.12)] ring-1 ring-[#D9E8F7] sm:p-9">
      {/* Top context row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EFFA] pb-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[#526581]">
            {answer.subject || session.subject} · {student.gradeLabel} · {student.fase}
            {formattedDate ? ` · ${formattedDate}` : ''}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#17253B] sm:text-3xl">
            Beres! Ini jawabannya, {student.name}
          </h2>
        </div>
        {onBackToHistory && (
          <button
            type="button"
            onClick={onBackToHistory}
            className="playful-press inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-3.5 py-2 text-sm font-bold text-[#334155] hover:bg-[#EAF3FF] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            Balik ke Riwayat
          </button>
        )}
      </div>

      {/* Preview mode notice */}
      {session.isDemo && (
        <div className="mt-5 rounded-2xl bg-[#FFFBEB] px-4 py-3 text-sm leading-relaxed text-[#92400E] ring-1 ring-[#FDE68A]">
          <strong className="font-bold">Mode pratinjau lokal.</strong> Jawaban ini masih contoh karena koneksi Cloudflare Workers AI belum aktif di sini. Deploy 1-klik ke Cloudflare Workers atau pasang <code className="font-mono text-xs">CLOUDFLARE_ACCOUNT_ID</code> &amp; <code className="font-mono text-xs">CLOUDFLARE_API_TOKEN</code> biar kakak tutor AI langsung jawab beneran!
        </div>
      )}

      {/* Submitted question & optional thumbnail */}
      <section className="mt-6 flex flex-col gap-4 border-b border-[#E6EFFA] pb-6 sm:flex-row sm:items-start">
        {safeImageUrl && !imageBroken && (
          <div className="w-full shrink-0 overflow-hidden rounded-2xl bg-[#F4F9FF] ring-1 ring-[#D9E8F7] sm:w-44">
            <img
              src={safeImageUrl}
              alt="Foto soal yang kamu kirim"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full object-cover"
              onError={() => setImageBroken(true)}
            />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#64748B]">
            Soal yang lagi kita bahas
          </p>
          <p className="mt-1.5 whitespace-pre-wrap text-base leading-relaxed text-[#17253B]">
            {formatReadableMath(
              answer.detectedQuestion || session.questionText || 'Soal dari foto yang kamu kirim'
            )}
          </p>
        </div>
      </section>

      {/* Quick answer highlight */}
      <section className="mt-6 rounded-3xl bg-[#EEF6FF] px-5 py-5 sm:px-6">
        <p className="text-xs font-bold text-[#1D4ED8]">
          Jawaban cepatnya
        </p>
        <p className="mt-1.5 whitespace-pre-wrap font-display text-xl font-bold leading-snug text-[#17253B] sm:text-2xl">
          {formatReadableMath(answer.shortAnswer)}
        </p>
        {answer.conceptSummary && (
          <p className="mt-3 text-sm leading-relaxed text-[#334155]">
            {formatReadableMath(answer.conceptSummary)}
          </p>
        )}
      </section>

      {/* Formulas / key rules */}
      {answer.formulas && answer.formulas.length > 0 && (
        <section className="mt-7">
          <h3 className="font-display text-lg font-bold text-[#17253B]">
            Rumus / kunci pentingnya
          </h3>
          <div className="mt-2.5 space-y-2 border-y border-[#E6EFFA] py-4">
            {answer.formulas.map((formula, idx) => (
              <p
                key={`${idx}-${formula.slice(0, 12)}`}
                className="overflow-x-auto font-mono text-sm leading-relaxed text-[#1D4ED8] sm:text-[15px]"
              >
                {formatReadableMath(formula)}
              </p>
            ))}
          </div>
        </section>
      )}

      {/* Step-by-step casual explanation */}
      {answer.steps && answer.steps.length > 0 && (
        <section className="mt-7">
          <h3 className="font-display text-lg font-bold text-[#17253B]">
            Cara ngerjainnya (pelan-pelan aja)
          </h3>
          <ol className="mt-3 divide-y divide-[#E6EFFA] border-y border-[#E6EFFA]">
            {answer.steps.map((step, idx) => {
              const num = String(step.stepNumber || idx + 1).padStart(2, '0');
              return (
                <li key={`${num}-${idx}`} className="flex gap-4 py-5">
                  <span className="shrink-0 font-mono text-sm font-bold text-[#2563EB] pt-0.5 tabular-nums">
                    {num}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-display text-base font-bold text-[#17253B]">
                      {formatReadableMath(step.title)}
                    </h4>
                    <p className="mt-1.5 whitespace-pre-wrap text-[15px] leading-relaxed text-[#334155]">
                      {formatReadableMath(step.explanation)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Friendly tutor tip */}
      {answer.tutorTip && (
        <section className="mt-7 rounded-3xl bg-[#FFFBEB] px-5 py-4 ring-1 ring-[#FDE68A]/70">
          <p className="text-xs font-bold text-[#B45309]">
            Trik biar gampang inget
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-[#78350F]">
            {formatReadableMath(answer.tutorTip)}
          </p>
        </section>
      )}

      {/* Interactive practice mini-quiz */}
      {practice && practice.question && Array.isArray(practice.options) && practice.options.length >= 2 && (
        <section className="mt-8 border-t border-[#E6EFFA] pt-7">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-[#2563EB]" />
            <h3 className="font-display text-lg font-bold text-[#17253B]">
              Tes 1 soal mirip yuk!
            </h3>
          </div>
          <p className="mt-2 text-[15px] leading-relaxed text-[#17253B]">
            {formatReadableMath(practice.question)}
          </p>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {practice.options.map((opt, idx) => {
              const isSelected = selectedOption === opt;
              const isCorrect = isOptionCorrect(opt);
              const showFeedback = selectedOption !== null;

              let buttonClasses =
                'playful-press flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left text-sm font-bold transition-colors';
              if (!showFeedback) {
                buttonClasses +=
                  ' border-[#DCE9F7] bg-white text-[#17253B] hover:border-[#2563EB] hover:bg-[#F4F9FF]';
              } else if (isCorrect) {
                buttonClasses +=
                  ' border-[#059669] bg-[#ECFDF5] text-[#065F46]';
              } else if (isSelected && !isCorrect) {
                buttonClasses +=
                  ' border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]';
              } else {
                buttonClasses +=
                  ' border-[#E6EFFA] bg-[#F8FBFF] text-[#64748B]';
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
            <div className="mt-4 rounded-2xl bg-[#F4F9FF] px-4 py-3 text-sm leading-relaxed text-[#334155]">
              <p className="font-bold text-[#17253B]">
                {isOptionCorrect(selectedOption)
                  ? 'Mantap, bener banget!'
                  : `Hampir! Jawaban yang pas: ${formatReadableMath(practice.correctAnswer)}.`}
              </p>
              {practice.explanation && (
                <p className="mt-1">{formatReadableMath(practice.explanation)}</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Follow-up Q&A (Free!) */}
      <section className="mt-8 border-t border-[#E6EFFA] pt-7">
        <h3 className="font-display text-lg font-bold text-[#17253B]">
          Masih ada yang bikin bingung? Tanya aja — gratis!
        </h3>
        <p className="mt-1 text-sm text-[#526581]">
          Nggak usah malu, bilang aja bagian mana yang mau dijelasin lebih santai.
        </p>

        {session.followUps && session.followUps.length > 0 && (
          <div className="mt-4 divide-y divide-[#DCE9F7] rounded-3xl bg-[#F4F9FF] px-5">
            {session.followUps.map((entry, idx) => (
              <div key={`${entry.createdAt}-${idx}`} className="py-4">
                <p className="text-sm font-bold text-[#17253B]">
                  {student.name}: {entry.question}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[#334155]">
                  {formatReadableMath(entry.answer)}
                </p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleFollowUpSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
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
            className="min-h-[48px] flex-1 rounded-2xl border-2 border-[#D9E8F7] bg-[#FAFCFF] px-4 py-2.5 text-sm text-[#17253B] placeholder-[#94A3B8] outline-none transition-colors focus:border-[#2563EB] focus:bg-white"
          />
          <button
            type="submit"
            disabled={sendingFollowUp || !followUpText.trim()}
            className="playful-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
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
      <div className="mt-9 flex flex-wrap items-center gap-3 border-t border-[#E6EFFA] pt-6">
        <button
          type="button"
          onClick={onNewSubject}
          className="playful-press inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-[#2563EB] px-6 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
        >
          Kerjain PR Lainnya
        </button>
        <button
          type="button"
          onClick={onRetakePhoto}
          className="playful-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border-2 border-[#D9E8F7] bg-white px-5 py-2.5 font-display text-sm font-bold text-[#17253B] hover:border-[#93C5FD] hover:bg-[#F4F9FF] whitespace-nowrap shrink-0"
        >
          <Camera className="h-4 w-4 text-[#2563EB]" />
          Foto Soal Baru
        </button>
      </div>
    </article>
  );
};
