import React, { useState } from 'react';
import { BookOpen, FileText, Trash2, Trophy } from 'lucide-react';
import { cleanHomeworkAnswer } from '../shared/cleanAnswer.ts';
import { formatReadableMath } from '../shared/formatMath.ts';
import type { HomeworkSession } from '../shared/types.ts';
import { SecureImage } from './SecureImage.tsx';

interface HistoryViewProps {
  studentName: string;
  sessions: HomeworkSession[];
  loading: boolean;
  error: string | null;
  onOpenSession: (session: HomeworkSession) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onStartNew: () => void;
}

const HistoryThumbnail: React.FC<{ imageUrl?: string | null; subject: string }> = ({
  imageUrl,
  subject,
}) => {
  const [broken, setBroken] = useState(false);
  const safeSrc =
    imageUrl && (imageUrl.startsWith('/api/images/') || imageUrl.startsWith('data:image/'))
      ? imageUrl
      : null;

  if (!safeSrc || broken) {
    return (
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#FFF4E8] text-[#F97316]">
        <FileText className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  }

  return (
    <SecureImage
      src={safeSrc}
      alt={`Foto soal ${subject}`}
      className="h-16 w-16 shrink-0 rounded-2xl bg-[#FFF7ED] object-cover ring-1 ring-[#FED7AA]"
      onBroken={() => setBroken(true)}
    />
  );
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  studentName,
  sessions,
  loading,
  error,
  onOpenSession,
  onDeleteSession,
  onStartNew,
}) => {
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      await onDeleteSession(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="animate-calm-enter">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-[#182233] sm:text-[1.7rem]">
            Catatan PR {studentName}
          </h1>
          <p className="mt-0.5 text-sm text-[#5B6472]">
            Semua pembahasan tersimpan rapi buat belajar ulangan.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartNew}
          className="playful-press inline-flex min-h-[42px] items-center justify-center rounded-2xl bg-[#F97316] px-4 py-2 font-display text-sm text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Kerjain PR Baru
        </button>
      </div>

      {error && (
        <div
          className="mb-3.5 rounded-2xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
          role="alert"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl bg-white p-6 text-center text-sm text-[#5B6472] shadow-[0_8px_24px_-12px_rgba(234,88,12,0.12)] ring-1 ring-[#F3DFC8]">
          Lagi nyiapin catatan PR kamu...
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-3xl bg-white px-5 py-10 text-center shadow-[0_8px_24px_-12px_rgba(234,88,12,0.12)] ring-1 ring-[#F3DFC8]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF4E8] text-[#F97316]">
            <BookOpen className="h-7 w-7" />
          </div>
          <h2 className="mt-3.5 font-display text-xl text-[#182233]">
            Belum ada PR tersimpan nih
          </h2>
          <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-[#5B6472]">
            Foto atau ketik soal pertamamu! Nanti pembahasannya otomatis ke-save di sini.
          </p>
          <button
            type="button"
            onClick={onStartNew}
            className="playful-press mt-5 inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#F97316] px-6 py-2.5 font-display text-sm text-white hover:bg-[#EA580C] cursor-pointer"
          >
            Mulai Kerjain PR
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#F5EAE0] overflow-hidden rounded-3xl bg-white shadow-[0_8px_24px_-12px_rgba(234,88,12,0.12)] ring-1 ring-[#F3DFC8]">
          {sessions.map((item) => {
            const cleanedAnswer = item.answer
              ? cleanHomeworkAnswer(item.answer, item.subject, item.questionText)
              : null;
            const previewText = formatReadableMath(
              cleanedAnswer?.detectedQuestion ||
                item.questionText ||
                'Soal dari foto yang dikirim'
            );
            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenSession(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenSession(item);
                  }
                }}
                className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-[#FFF9F2] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#F97316] sm:px-5"
              >
                <HistoryThumbnail imageUrl={item.imageUrl} subject={item.subject} />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#64748B]">
                    <span>
                      {item.subject} · {formatDate(item.createdAt)}
                      {item.coinsSpent > 0 ? ` · ${item.coinsSpent} Koin` : ''}
                      {item.isDemo ? ' · Contoh lokal' : ''}
                    </span>
                    {item.quiz && item.quiz.attemptsCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-extrabold text-[#047857] tabular-nums">
                        <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                        Kuis {item.quiz.bestScore}/{item.quiz.totalQuestions}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate font-display text-base text-[#182233]">
                    {previewText}
                  </p>
                  {cleanedAnswer?.shortAnswer && (
                    <p className="mt-0.5 truncate text-sm font-medium text-[#D94E00]">
                      {formatReadableMath(cleanedAnswer.shortAnswer)}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => handleDelete(e, item.id)}
                  disabled={deletingId === item.id}
                  aria-label={`Hapus soal ${item.subject}`}
                  className="playful-press flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-[#64748B] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
