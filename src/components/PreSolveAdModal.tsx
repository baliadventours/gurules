import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coins, ExternalLink, PlayCircle, Sparkles } from 'lucide-react';

interface PreSolveAdModalProps {
  isOpen: boolean;
  /** True while the AI solver is still processing the homework in the background */
  solveInProgress: boolean;
  /** Duration in seconds for the pre-solve ad break (default 15s) */
  durationSeconds?: number;
  /** Web-only safe HTTPS sponsor URL (NEVER passed on native Android/iOS) */
  webAdUrl?: string | null;
  /** True when running inside the native Android/iOS app */
  isNativeApp: boolean;
  /** Optional handler to play a student-safe Google AdMob video ad on native */
  onPlayNativeAd?: () => Promise<void>;
  /** Called when the user clicks "Beli Koin (Hilangkan Iklan)" */
  onBuyCoins: () => void;
  /** Called when the 15s countdown completes and the user is ready to see their answer */
  onContinue: () => void;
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

export const PreSolveAdModal: React.FC<PreSolveAdModalProps> = ({
  isOpen,
  solveInProgress,
  durationSeconds = 15,
  webAdUrl,
  isNativeApp,
  onPlayNativeAd,
  onBuyCoins,
  onContinue,
}) => {
  const safeDuration = Math.max(5, durationSeconds);
  const [secondsLeft, setSecondsLeft] = useState(safeDuration);
  const [nativeAdPlaying, setNativeAdPlaying] = useState(false);
  const [nativeAdNotice, setNativeAdNotice] = useState<string | null>(null);

  const hasWebSponsorLink = !isNativeApp && isSafeHttpsUrl(webAdUrl);

  useEffect(() => {
    if (!isOpen) return;
    setSecondsLeft(safeDuration);
    setNativeAdPlaying(false);
    setNativeAdNotice(null);

    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const next = Math.max(0, safeDuration - elapsed);
      setSecondsLeft(next);
      if (next === 0) {
        window.clearInterval(timer);
      }
    }, 250);

    return () => {
      window.clearInterval(timer);
    };
  }, [isOpen, safeDuration]);

  // Smoothly auto-dismiss as soon as BOTH the countdown and the AI solve finish
  useEffect(() => {
    if (isOpen && secondsLeft === 0 && !solveInProgress) {
      const doneTimer = window.setTimeout(() => {
        onContinue();
      }, 350);
      return () => window.clearTimeout(doneTimer);
    }
    return undefined;
  }, [isOpen, secondsLeft, solveInProgress, onContinue]);

  if (!isOpen) return null;

  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((safeDuration - secondsLeft) / safeDuration) * 100))
  );
  const countdownDone = secondsLeft === 0;

  const handleNativeAdClick = async () => {
    if (!onPlayNativeAd || nativeAdPlaying) return;
    setNativeAdPlaying(true);
    setNativeAdNotice(null);
    try {
      await onPlayNativeAd();
      onContinue();
    } catch (err) {
      setNativeAdNotice(
        err instanceof Error ? err.message : 'Iklan video belum tersedia. Tunggu sebentar ya!'
      );
    } finally {
      setNativeAdPlaying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="presolve-ad-title"
    >
      <div className="animate-calm-enter w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-[#F3DFC8] sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF4E8] text-[#F97316] ring-1 ring-[#FFD8B5]">
            {countdownDone ? (
              <CheckCircle2 className="h-6 w-6 text-[#059669]" aria-hidden="true" />
            ) : (
              <Sparkles className="h-5 w-5 animate-pulse" aria-hidden="true" />
            )}
          </span>
          <div>
            <h2
              id="presolve-ad-title"
              className="font-display text-lg text-[#17253B] sm:text-xl"
            >
              {countdownDone
                ? solveInProgress
                  ? 'Hampir selesai!'
                  : 'PR kamu sudah siap!'
                : 'Jeda Iklan Singkat'}
            </h2>
            <p className="text-xs font-semibold text-[#6B5A4D]">
              {solveInProgress
                ? 'Tenang, PR kamu sudah dikerjain di belakang layar'
                : 'Jawaban sudah beres — tinggal dibuka!'}
            </p>
          </div>
        </div>

        {/* Exact requested Indonesian warning + countdown stage */}
        <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#FFF4E8] via-[#FFFBF7] to-[#FEF3C7]/60 p-5 text-center ring-1 ring-[#F3DFC8]">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-[#FFD8B5]">
            {countdownDone ? (
              <CheckCircle2 className="h-9 w-9 text-[#059669]" aria-hidden="true" />
            ) : (
              <span className="font-display text-2xl text-[#F97316] tabular-nums">
                {secondsLeft}
              </span>
            )}
          </div>

          <p className="mt-3.5 text-sm font-bold leading-relaxed text-[#17253B]">
            Mohon menunggu. PR kamu akan dikerjain setelah iklan ya... Bosan nunggu?{' '}
            <span className="text-[#D94E00]">Beli koin biar iklannya hilang!</span>
          </p>

          {/* Optional policy-compliant sponsor action (never forced click!) */}
          {hasWebSponsorLink && (
            <a
              href={webAdUrl!}
              target="_blank"
              rel="noopener noreferrer"
              className="playful-press mt-3.5 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#F97316] bg-white px-4 py-2 text-xs font-bold text-[#EA580C] hover:bg-[#FFF7ED]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Lihat Sponsor
            </a>
          )}

          {isNativeApp && onPlayNativeAd && !countdownDone && (
            <button
              type="button"
              disabled={nativeAdPlaying}
              onClick={handleNativeAdClick}
              className="playful-press mt-3.5 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#059669] bg-white px-4 py-2 text-xs font-bold text-[#059669] hover:bg-[#ECFDF5] disabled:opacity-60"
            >
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
              {nativeAdPlaying ? 'Memutar video iklan...' : 'Putar Video Iklan (Google AdMob)'}
            </button>
          )}

          {nativeAdNotice && (
            <p className="mt-2 text-xs font-semibold text-[#92400E]">{nativeAdNotice}</p>
          )}

          {/* Progress bar */}
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/90 ring-1 ring-[#F3DFC8]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                countdownDone ? 'bg-[#059669]' : 'bg-[#F97316]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="mt-2 text-[11px] font-semibold text-[#6B5A4D]">
            {countdownDone
              ? solveInProgress
                ? 'Sedang merampungkan jawabanmu...'
                : 'Membuka jawaban PR...'
              : `Melanjutkan otomatis dalam ${secondsLeft} detik`}
          </p>
        </div>

        {/* Actions: prominent upsell + clean continue button when countdown hits 0 */}
        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onBuyCoins}
            className="playful-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#F97316] px-5 py-2.5 font-display text-sm text-white shadow-sm hover:bg-[#EA580C] sm:text-base"
          >
            <Coins className="h-4 w-4" aria-hidden="true" />
            Beli Koin (Hilangkan Iklan)
          </button>

          <button
            type="button"
            disabled={!countdownDone}
            onClick={onContinue}
            className="playful-press inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl bg-[#ECFDF5] px-5 py-2 text-sm font-bold text-[#065F46] ring-1 ring-[#A7F3D0] hover:bg-[#D1FAE5] disabled:cursor-not-allowed disabled:bg-[#F1F5F9] disabled:text-[#64748B] disabled:ring-[#E2E8F0]"
          >
            {countdownDone
              ? solveInProgress
                ? 'Sedang merampungkan jawabanmu...'
                : 'Lihat Jawaban PR'
              : `Tunggu ${secondsLeft} detik...`}
          </button>
        </div>
      </div>
    </div>
  );
};
