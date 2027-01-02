import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Coins, ExternalLink, PlayCircle, Sparkles, X } from 'lucide-react';
import type { AdRewardSessionStart } from '../shared/types.ts';

interface RewardedAdModalProps {
  isOpen: boolean;
  session: AdRewardSessionStart | null;
  /** True while the ad session is being registered in the background */
  starting?: boolean;
  /** Instant optimistic defaults so the modal opens with zero delay */
  fallbackRewardCoins?: number;
  fallbackWatchSeconds?: number;
  fallbackAdUrl?: string | null;
  /** Optional error while starting the ad session in the background */
  startError?: string | null;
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
  starting = false,
  fallbackRewardCoins = 1,
  fallbackWatchSeconds = 15,
  fallbackAdUrl = null,
  startError = null,
  remainingAfterClaim,
  onClose,
  onClaim,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const startedAtRef = useRef<number>(0);

  const rewardCoins = session?.rewardCoins ?? fallbackRewardCoins;
  const watchSeconds = Math.max(5, session?.watchSeconds ?? fallbackWatchSeconds);
  const effectiveAdUrl = session?.adUrl ?? fallbackAdUrl;
  const hasSponsorLink = isSafeHttpsUrl(effectiveAdUrl);
  const isConfigured = session ? session.configured : Boolean(hasSponsorLink);

  // Reset countdown strictly when the modal transitions from closed -> open
  useEffect(() => {
    if (!isOpen) {
      startedAtRef.current = 0;
      return;
    }
    startedAtRef.current = Date.now();
    setSecondsLeft(watchSeconds);
    setClaiming(false);
    setErrorMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (!startedAtRef.current) startedAtRef.current = Date.now();

    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const next = Math.max(0, watchSeconds - elapsed);
      setSecondsLeft(next);
      if (next === 0) {
        window.clearInterval(timer);
      }
    }, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, [isOpen, watchSeconds]);

  if (!isOpen) return null;

  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((watchSeconds - secondsLeft) / watchSeconds) * 100))
  );
  const readyToClaim = secondsLeft === 0 && Boolean(session) && !starting && !startError;
  const displayError = errorMsg || startError;

  const handleClaimClick = async () => {
    if (!readyToClaim || claiming || !session) return;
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
      <div className="animate-calm-enter w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-[#FED7AA] sm:p-6">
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
                Tonton Iklan (+{rewardCoins} Koin)
              </h2>
              <p className="text-xs font-semibold text-[#526581]">
                {isConfigured ? 'Iklan sponsor aktif' : 'Mode Simulasi Iklan'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela iklan"
            className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl text-[#526581] hover:bg-[#FFF7ED] hover:text-[#EA580C]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Clean sponsor stage (zero innerHTML / instant countdown) */}
        <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#FFF4E8] via-[#FBF9F4] to-[#ECFDF5] p-5 text-center ring-1 ring-[#FED7AA]">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[#FED7AA]">
            {readyToClaim ? (
              <CheckCircle2 className="h-9 w-9 text-[#059669]" aria-hidden="true" />
            ) : (
              <span className="font-display text-2xl text-[#F97316] tabular-nums">
                {secondsLeft}
              </span>
            )}
          </div>

          <p className="mt-3 font-display text-base text-[#17253B]">
            {readyToClaim
              ? `Yeay! +${rewardCoins} Koin siap diklaim`
              : secondsLeft === 0 && starting
                ? 'Menyambungkan klaim koin...'
                : `Tunggu ${secondsLeft} detik lagi untuk klaim koin`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#526581]">
            {isConfigured
              ? 'Terima kasih sudah mendukung Guru Les! Koin gratis otomatis dipakai lebih dulu saat kamu kerjain PR.'
              : 'Link jaringan iklan belum dipasang, jadi ini hitungan simulasi. Durasi tetap dicek oleh server.'}
          </p>

          {hasSponsorLink && (
            <div className="mt-3.5 flex flex-col items-center gap-1.5">
              <a
                href={effectiveAdUrl!}
                target="_blank"
                rel="noopener noreferrer"
                className="playful-press inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#F97316] bg-white px-4 py-2 text-xs font-bold text-[#EA580C] hover:bg-[#FFF7ED]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Buka Halaman Sponsor
              </a>
              <a
                href={effectiveAdUrl!}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-semibold text-[#6B5A4D] underline decoration-[#FDBA74] underline-offset-2 hover:text-[#EA580C]"
              >
                Tab iklan belum terbuka? Buka ulang halaman iklan
              </a>
            </div>
          )}

          {/* Progress bar */}
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/90 ring-1 ring-[#FED7AA]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                readyToClaim ? 'bg-[#059669]' : 'bg-[#F97316]'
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

        {displayError && (
          <div
            className="mt-3 rounded-2xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B] ring-1 ring-[#FECACA]"
            role="alert"
          >
            {displayError}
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
                Klaim +{rewardCoins} Koin
              </>
            ) : secondsLeft > 0 ? (
              `Tunggu ${secondsLeft}d`
            ) : startError ? (
              'Tidak Tersedia'
            ) : (
              'Menyambungkan...'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
