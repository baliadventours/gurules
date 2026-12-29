import React, { useEffect, useState, useRef } from 'react';
import { MonetagConfig } from '../types';
import {
  Play,
  Coins,
  CheckCircle2,
  ExternalLink,
  Code2,
  ShieldCheck,
  Sparkles,
  Copy,
  Check,
  X,
  Volume2,
  VolumeX,
} from 'lucide-react';

const STORAGE_KEY = 'bantupr_monetag_config_v1';

export const DEFAULT_MONETAG_CONFIG: MonetagConfig = {
  enabled: true,
  metaVerification: import.meta.env.VITE_MONETAG_META_VERIFICATION || 'monetag-verification-token',
  rewardedZoneId: import.meta.env.VITE_MONETAG_REWARDED_ZONE_ID || '8849201',
  bannerZoneId: import.meta.env.VITE_MONETAG_BANNER_ZONE_ID || '8849202',
  vignetteZoneId: '8849203',
  directLinkUrl:
    import.meta.env.VITE_MONETAG_DIRECT_LINK || 'https://monetag.com/?utm_source=bantupr_pwa',
  adServerDomain: 'alwingulla.com',
  customScriptHtml: `<!-- Tempel Kode Iklan Monetag MultiTag / In-Page Push / Vignette di sini -->\n<script src="https://alwingulla.com/88/tag.min.js" data-zone="8849202" async data-cfasync="false"></script>`,
};

export function loadMonetagConfig(): MonetagConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_MONETAG_CONFIG, ...JSON.parse(raw) };
    }
  } catch (e) {
    console.warn('Failed to load Monetag config:', e);
  }
  return DEFAULT_MONETAG_CONFIG;
}

export function saveMonetagConfig(config: MonetagConfig) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.warn('Failed to save Monetag config:', e);
  }
}

/**
 * Dynamically injects Monetag meta verification and zone scripts into document.head
 * Automatically disables ads if user is VIP.
 */
export function useMonetagScriptInjector(config: MonetagConfig, isVip: boolean) {
  useEffect(() => {
    // Remove existing injected tags first
    const existingNodes = document.querySelectorAll('[data-bantupr-monetag="true"]');
    existingNodes.forEach((node) => node.remove());

    if (!config.enabled || isVip) {
      return;
    }

    // 1. Inject <meta name="monetag" content="...">
    if (config.metaVerification.trim()) {
      const meta = document.createElement('meta');
      meta.name = 'monetag';
      meta.content = config.metaVerification.trim();
      meta.setAttribute('data-bantupr-monetag', 'true');
      document.head.appendChild(meta);
    }

    // 2. Inject Rewarded Interstitial SDK script if Zone ID is provided
    if (config.rewardedZoneId.trim()) {
      const rewardedScript = document.createElement('script');
      rewardedScript.src = `https://${config.adServerDomain || 'alwingulla.com'}/vignette.min.js`;
      rewardedScript.setAttribute('data-zone', config.rewardedZoneId.trim());
      rewardedScript.setAttribute('data-bantupr-monetag', 'true');
      rewardedScript.async = true;
      document.head.appendChild(rewardedScript);
    }

    // 3. Inject Custom HTML/Script snippets configured by admin
    if (config.customScriptHtml.trim()) {
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = config.customScriptHtml;
      const scripts = tempDiv.querySelectorAll('script');
      scripts.forEach((oldScript) => {
        const newScript = document.createElement('script');
        Array.from(oldScript.attributes).forEach((attr) => {
          newScript.setAttribute(attr.name, attr.value);
        });
        newScript.setAttribute('data-bantupr-monetag', 'true');
        if (oldScript.innerHTML) {
          newScript.innerHTML = oldScript.innerHTML;
        }
        document.head.appendChild(newScript);
      });
    }

    return () => {
      const nodes = document.querySelectorAll('[data-bantupr-monetag="true"]');
      nodes.forEach((n) => n.remove());
    };
  }, [config, isVip]);
}

/**
 * Non-intrusive Banner / Native Ad Slot for Free users.
 * Hidden automatically when user is VIP.
 */
export const MonetagBannerSlot: React.FC<{
  config: MonetagConfig;
  isVip: boolean;
  onWatchRewardedAd: () => void;
  onUpgradeVip: () => void;
}> = ({ config, isVip, onWatchRewardedAd, onUpgradeVip }) => {
  if (isVip || !config.enabled) {
    return null;
  }

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-xs">
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-2">
        <span>Sponsor · Monetag Zone #{config.bannerZoneId || 'Default'}</span>
        <button
          type="button"
          onClick={onUpgradeVip}
          className="text-blue-600 hover:underline font-medium cursor-pointer"
        >
          Hilangkan Iklan (VIP)
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-slate-800">
            Butuh Tambahan Koin Gratis untuk Scan PR?
          </p>
          <p className="text-xs text-slate-600">
            Tonton video sponsor 30 detik via Monetag Rewarded & klaim +2 Koin sekarang.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onWatchRewardedAd}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Nonton Iklan (+2 Koin)</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * 30-Second Rewarded Video / Interstitial Ad Player Modal
 * Connects to Monetag Rewarded SDK callback or built-in 30s verified countdown.
 */
export const MonetagRewardedAdModal: React.FC<{
  isOpen: boolean;
  config: MonetagConfig;
  onClose: () => void;
  onClaimReward: () => Promise<void>;
}> = ({ isOpen, config, onClose, onClaimReward }) => {
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [muted, setMuted] = useState(true);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }

    setSecondsLeft(30);
    setIsCompleted(false);
    setIsClaiming(false);

    // Attempt to invoke Monetag native Rewarded Interstitial function if available on window
    const fnName = `show_${config.rewardedZoneId}`;
    const globalWin = window as unknown as Record<string, (() => Promise<void>) | undefined>;
    if (typeof globalWin[fnName] === 'function') {
      try {
        globalWin[fnName]!().catch(() => {
          // Fallback to built-in 30-second countdown player
        });
      } catch {
        // Fallback to built-in 30-second countdown player
      }
    }

    timerRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          setIsCompleted(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [isOpen, config.rewardedZoneId]);

  if (!isOpen) return null;

  const progressPercent = Math.round(((30 - secondsLeft) / 30) * 100);

  const handleClaim = async () => {
    if (!isCompleted || isClaiming) return;
    setIsClaiming(true);
    try {
      await onClaimReward();
      onClose();
    } finally {
      setIsClaiming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 text-white border border-slate-800 shadow-2xl overflow-hidden">
        {/* Top Ad Status Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 font-mono text-[11px]">
              Monetag Zone #{config.rewardedZoneId || '8849201'}
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">
              {isCompleted ? 'Selesai (00:00)' : `00:${secondsLeft.toString().padStart(2, '0')}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted(!muted)}
              className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
              title={muted ? 'Nyalakan Suara' : 'Bisukan'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {isCompleted && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Simulated Video / Interactive Monetag Rewarded Canvas */}
        <div className="relative p-6 bg-gradient-to-br from-blue-950 via-slate-900 to-slate-950 min-h-[250px] flex flex-col justify-between">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-blue-400">
              Iklan Video Rewarded · Kurikulum Pelajar Indonesia
            </p>
            <h3 className="text-lg font-bold text-white leading-snug">
              Belajar Lebih Cepat dengan Bimbel Interaktif & Tryout UTBK SNBT
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Tonton tayangan sponsor ini selama 30 detik sampai selesai untuk mendapatkan{' '}
              <strong className="text-amber-400">+2 Koin Gratis</strong> secara otomatis ke dompet
              BantuPR.id kamu.
            </p>
          </div>

          {/* Animated Visual Progress Card */}
          <div className="my-5 rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0 font-mono font-bold text-base tabular-nums">
                {isCompleted ? '✓' : `${secondsLeft}s`}
              </div>
              <div>
                <p className="text-xs font-bold text-white">
                  {isCompleted
                    ? 'Reward +2 Koin Siap Diklaim!'
                    : 'Sedang Memutar Tayangan Sponsor...'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {isCompleted
                    ? 'Klik tombol Klaim +2 Koin Gratis di bawah'
                    : 'Jangan tutup jendela ini sebelum waktu habis'}
                </p>
              </div>
            </div>

            {!isCompleted && (
              <button
                type="button"
                onClick={() => setSecondsLeft((s) => Math.max(1, s - 10))}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 font-medium shrink-0 cursor-pointer"
                title="Percepat 10 detik (Mode Demo)"
              >
                +10d Demo
              </button>
            )}
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-5 bg-slate-950 border-t border-slate-800 flex flex-col gap-2.5">
          {isCompleted ? (
            <button
              type="button"
              disabled={isClaiming}
              onClick={handleClaim}
              className="w-full min-h-[48px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <Coins className="w-5 h-5" />
              <span>{isClaiming ? 'Menambahkan Koin...' : 'Klaim +2 Koin Gratis Sekarang'}</span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-3">
              {config.directLinkUrl && (
                <a
                  href={config.directLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Kunjungi Sponsor</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 text-xs font-medium cursor-pointer"
              >
                Batal (Tanpa Koin)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Monetag Ad Code Manager Panel (Allows pasting Monetag Zone IDs, Direct Links, and Script Tags)
 */
export const MonetagSettingsPanel: React.FC<{
  config: MonetagConfig;
  onChange: (newConfig: MonetagConfig) => void;
  onTestRewardedAd: () => void;
}> = ({ config, onChange, onTestRewardedAd }) => {
  const [draft, setDraft] = useState<MonetagConfig>(config);
  const [savedToast, setSavedToast] = useState(false);
  const [copiedSw, setCopiedSw] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveMonetagConfig(draft);
    onChange(draft);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 3000);
  };

  const swSnippet = `self.options = {\n  "domain": "${draft.adServerDomain || 'alwingulla.com'}",\n  "zoneId": ${Number(draft.rewardedZoneId) || 8849201}\n};\nself.lary = "";\nimportScripts('https://${draft.adServerDomain || 'alwingulla.com'}/act/files/service-worker.min.js?r=sw');`;

  const copySwSnippet = () => {
    navigator.clipboard.writeText(swSnippet);
    setCopiedSw(true);
    setTimeout(() => setCopiedSw(false), 2500);
  };

  return (
    <form
      onSubmit={handleSave}
      className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Code2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Sistem Integrasi & Kode Iklan Monetag
            </h3>
            <p className="text-xs text-slate-500">
              Sisipkan Zone ID, Meta Tag Verifikasi, Direct Link, atau Script HTML Monetag Anda
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
          />
          <span className="text-xs font-semibold text-slate-800">
            Aktifkan Iklan (Non-VIP)
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Monetag Rewarded Interstitial Zone ID
          </label>
          <input
            type="text"
            value={draft.rewardedZoneId}
            onChange={(e) => setDraft({ ...draft, rewardedZoneId: e.target.value })}
            placeholder="Contoh: 8849201"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Digunakan untuk callback video 30 detik (+2 Koin Gratis).
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            In-Page Push / Native Banner Zone ID
          </label>
          <input
            type="text"
            value={draft.bannerZoneId}
            onChange={(e) => setDraft({ ...draft, bannerZoneId: e.target.value })}
            placeholder="Contoh: 8849202"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Tampil otomatis pada pengguna Free (otomatis hilang saat VIP).
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Meta Verification Tag Content
          </label>
          <input
            type="text"
            value={draft.metaVerification}
            onChange={(e) => setDraft({ ...draft, metaVerification: e.target.value })}
            placeholder="Isi atribut content dari <meta name='monetag' ...>"
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Monetag Direct Link (SmartLink) URL
          </label>
          <input
            type="url"
            value={draft.directLinkUrl}
            onChange={(e) => setDraft({ ...draft, directLinkUrl: e.target.value })}
            placeholder="https://..."
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Custom Script Tag Monetag (MultiTag / OnClick / Vignette / In-Page Push)
        </label>
        <textarea
          rows={4}
          value={draft.customScriptHtml}
          onChange={(e) => setDraft({ ...draft, customScriptHtml: e.target.value })}
          placeholder='<script src="https://alwingulla.com/88/tag.min.js" data-zone="XXXX" async data-cfasync="false"></script>'
          className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800 focus:outline-none focus:border-blue-600"
        />
        <p className="mt-1 text-[11px] text-slate-500">
          Kode script di atas otomatis disisipkan ke <code>&lt;head&gt;</code> saat aplikasi berjalan
          untuk akun Free, dan otomatis dinonaktifkan untuk akun VIP.
        </p>
      </div>

      {/* Service Worker Push Monetag Helper */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            Snippet Service Worker Monetag (`sw.js`)
          </span>
          <button
            type="button"
            onClick={copySwSnippet}
            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
          >
            {copiedSw ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSw ? 'Tersalin' : 'Salin Kode SW'}</span>
          </button>
        </div>
        <pre className="text-[11px] font-mono text-slate-600 overflow-x-auto leading-relaxed">
          {swSnippet}
        </pre>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={onTestRewardedAd}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-amber-600" />
          <span>Uji Coba Video Rewarded (+2 Koin)</span>
        </button>

        <div className="flex items-center gap-3">
          {savedToast && (
            <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
              <CheckCircle2 className="w-4 h-4" />
              Konfigurasi Monetag Tersimpan!
            </span>
          )}
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Simpan Kode Iklan Monetag</span>
          </button>
        </div>
      </div>
    </form>
  );
};
