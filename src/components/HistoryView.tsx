import React, { useState } from 'react';
import { BookOpen, FileText, Trash2 } from 'lucide-react';
import { formatReadableMath } from '../shared/formatMath.ts';
import type { HomeworkSession } from '../shared/types.ts';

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
      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3FF] text-[#2563EB]">
        <FileText className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={`Foto soal ${subject}`}
      referrerPolicy="no-referrer"
      className="h-16 w-16 shrink-0 rounded-2xl bg-[#F4F9FF] object-cover ring-1 ring-[#D9E8F7]"
      onError={() => setBroken(true)}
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
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#17253B] sm:text-4xl">
            Catatan PR {studentName}
          </h1>
          <p className="mt-1 text-sm text-[#526581]">
            Semua pembahasan yang udah beres tersimpan rapi buat bahan belajar ulangan.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartNew}
          className="playful-press inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#2563EB] px-5 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0"
        >
          Kerjain PR Baru
        </button>
      </div>

      {error && (
        <div
          className="mb-5 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
          role="alert"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-[28px] bg-white p-8 text-center text-sm text-[#526581] shadow-[0_8px_28px_-10px_rgba(37,99,235,0.1)] ring-1 ring-[#D9E8F7]">
          Lagi nyiapin catatan PR kamu...
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-[28px] bg-white px-6 py-14 text-center shadow-[0_8px_28px_-10px_rgba(37,99,235,0.1)] ring-1 ring-[#D9E8F7]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF3FF] text-[#2563EB]">
            <BookOpen className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-display text-2xl font-bold text-[#17253B]">
            Belum ada PR tersimpan nih
          </h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-[#526581]">
            Yuk foto atau ketik soal pertamamu! Nanti pembahasannya otomatis ke-save di sini biar gampang dibaca lagi.
          </p>
          <button
            type="button"
            onClick={onStartNew}
            className="playful-press mt-6 inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-[#2563EB] px-6 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8]"
          >
            Mulai Kerjain PR
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#E6EFFA] overflow-hidden rounded-[28px] bg-white shadow-[0_8px_28px_-10px_rgba(37,99,235,0.1)] ring-1 ring-[#D9E8F7]">
          {sessions.map((item) => {
            const previewText = formatReadableMath(
              item.answer?.detectedQuestion ||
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
                className="flex cursor-pointer items-center gap-4 px-5 py-4 transition-colors hover:bg-[#F5FAFF] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB] sm:px-6"
              >
                <HistoryThumbnail imageUrl={item.imageUrl} subject={item.subject} />

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#64748B]">
                    {item.subject} · {formatDate(item.createdAt)}
                    {item.coinsSpent > 0 ? ` · ${item.coinsSpent} Koin` : ''}
                    {item.isDemo ? ' · Contoh lokal' : ''}
                  </p>
                  <p className="mt-0.5 truncate font-display text-base font-bold text-[#17253B]">
                    {previewText}
                  </p>
                  {item.answer?.shortAnswer && (
                    <p className="mt-0.5 truncate text-sm font-medium text-[#1D4ED8]">
                      {formatReadableMath(item.answer.shortAnswer)}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => handleDelete(e, item.id)}
                  disabled={deletingId === item.id}
                  aria-label={`Hapus soal ${item.subject}`}
                  className="playful-press flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl text-[#64748B] transition-colors hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-40"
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
