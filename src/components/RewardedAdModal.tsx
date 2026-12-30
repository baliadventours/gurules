import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coins, ExternalLink, PlayCircle, Sparkles, X } from 'lucide-react';
import type { AdRewardSessionStart } from '../shared/types.ts';

interface RewardedAdModalProps {
  isOpen: boolean;
  session: AdRewardSessionStart | null;
  remainingAfterClaim?: number;
  onClose: () => void;
  onClaim: (sessionId: string) => Promise<void>;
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

export const RewardedAdModal: React.FC<RewardedAdModalProps> = ({
  isOpen,
  session,
  remainingAfterClaim,
  onClose,
  onClaim,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const watchSeconds = Math.max(5, session?.watchSeconds ?? 15);
  const hasSponsorLink = isSafeHttpsUrl(session?.adUrl);

  useEffect(() => {
    if (!isOpen || !session) return;
    setSecondsLeft(watchSeconds);
    setClaiming(false);
    setErrorMsg(null);

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const next = Math.max(0, watchSeconds - elapsed);
      setSecondsLeft(next);
      if (next === 0) {
        window.clearInterval(timer);
      }
    }, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, [isOpen, session, watchSeconds]);

  if (!isOpen || !session) return null;

  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((watchSeconds - secondsLeft) / watchSeconds) * 100))
  );
  const readyToClaim = secondsLeft === 0;

  const handleClaimClick = async () => {
    if (!readyToClaim || claiming) return;
    setClaiming(true);
    setErrorMsg(null);
    try {
      await onClaim(session.sessionId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Klaim koin belum berhasil. Coba tekan klaim lagi ya!'
      );
      setClaiming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rewarded-ad-title"
    >
      <div className="animate-calm-enter w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-[#D9E8F7] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#059669]">
              <PlayCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="rewarded-ad-title"
                className="font-display text-lg text-[#17253B] sm:text-xl"
              >
                Tonton Iklan (+{session.rewardCoins} Koin)
              </h2>
              <p className="text-xs font-semibold text-[#526581]">
                {session.configured ? 'Iklan sponsor aktif' : 'Mode Simulasi Iklan'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela iklan"
            className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl text-[#526581] hover:bg-[#F1F5F9] hover:text-[#17253B]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Clean sponsor stage (zero innerHTML / no auto-popups) */}
        <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#F2F8FF] via-[#FBF9F4] to-[#ECFDF5] p-5 text-center ring-1 ring-[#D9E8F7]">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[#D9E8F7]">
            {readyToClaim ? (
              <CheckCircle2 className="h-9 w-9 text-[#059669]" aria-hidden="true" />
            ) : (
              <span className="font-display text-2xl text-[#2563EB] tabular-nums">
                {secondsLeft}
              </span>
            )}
          </div>

          <p className="mt-3 font-display text-base text-[#17253B]">
            {readyToClaim
              ? `Yeay! +${session.rewardCoins} Koin siap diklaim`
              : `Tunggu ${secondsLeft} detik lagi untuk klaim koin`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#526581]">
            {session.configured
              ? 'Terima kasih sudah mendukung PR Pintar! Koin gratis otomatis dipakai lebih dulu saat kamu kerjain PR.'
              : 'Link jaringan iklan belum dipasang, jadi ini hitungan simulasi. Durasi tetap dicek oleh server.'}
          </p>

          {hasSponsorLink && (
            <a
              href={session.adUrl!}
              target="_blank"
              rel="noopener noreferrer"
              className="playful-press mt-3.5 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#2563EB] bg-white px-4 py-2 text-xs font-bold text-[#1D4ED8] hover:bg-[#EFF6FF]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Buka Halaman Sponsor
            </a>
          )}

          {/* Progress bar */}
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/90 ring-1 ring-[#D9E8F7]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                readyToClaim ? 'bg-[#059669]' : 'bg-[#2563EB]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {typeof remainingAfterClaim === 'number' && (
            <p className="mt-2 text-[11px] font-semibold text-[#526581]">
              Sisa kuota gratis hari ini setelah klaim:{' '}
              <span className="font-bold text-[#17253B] tabular-nums">
                {Math.max(0, remainingAfterClaim)} Koin
              </span>
            </p>
          )}
        </div>

        {errorMsg && (
          <div
            className="mt-3 rounded-2xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B] ring-1 ring-[#FECACA]"
            role="alert"
          >
            {errorMsg}
          </div>
        )}

        <div className="mt-4 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="playful-press min-h-[44px] rounded-2xl px-4 py-2 text-sm font-bold text-[#526581] hover:bg-[#F1F5F9]"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!readyToClaim || claiming}
            onClick={handleClaimClick}
            className="playful-press inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#059669] px-5 py-2 font-display text-sm text-white shadow-sm hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#CBD5E1] disabled:text-[#64748B]"
          >
            {claiming ? (
              <>
                <Sparkles className="h-4 w-4 animate-pulse" aria-hidden="true" />
                Mengklaim...
              </>
            ) : readyToClaim ? (
              <>
                <Coins className="h-4 w-4" aria-hidden="true" />
                Klaim +{session.rewardCoins} Koin
              </>
            ) : (
              `Tunggu ${secondsLeft}d`
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
