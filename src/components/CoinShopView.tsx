import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  AD_REWARD_COINS,
  AD_REWARD_COOLDOWN_SECONDS,
  AD_REWARD_DAILY_CAP,
  COIN_PACKAGES,
  PAYMENT_METHODS,
  SOLVE_COST_COINS,
  formatRupiah,
} from '../shared/coins.ts';
import type {
  AdRewardStatus,
  CoinPackage,
  CoinTransaction,
  PaymentMethodId,
  PaymentOrder,
} from '../shared/types.ts';

interface CoinShopViewProps {
  studentName: string;
  coins: number;
  freeCoins?: number;
  paidCoins?: number;
  isAdFree?: boolean;
  transactions: CoinTransaction[];
  loading: boolean;
  paymentMode: 'sandbox-preview' | 'binderpay';
  packages?: CoinPackage[];
  solveCost?: number;
  adRewardStatus: AdRewardStatus | null;
  adStarting?: boolean;
  isNativeApp?: boolean;
  nativePlatform?: 'ios' | 'android' | 'web';
  nativeBillingConfigured?: boolean;
  onWatchAd: () => Promise<void>;
  onNativePurchase?: (
    packageId: string
  ) => Promise<{ purchased: boolean; cancelled?: boolean; synced: boolean }>;
  onCreateCheckout: (
    packageId: string,
    paymentMethod: PaymentMethodId
  ) => Promise<{
    order: PaymentOrder | null;
    coins: number;
    transaction?: CoinTransaction | null;
    isSandbox?: boolean;
  }>;
  onCheckOrderStatus: (orderId: string) => Promise<{
    order: PaymentOrder;
    coins: number;
    transaction?: CoinTransaction | null;
  }>;
  onCancelOrder?: (orderId: string) => Promise<void>;
  onBackToStudy: () => void;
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

export const CoinShopView: React.FC<CoinShopViewProps> = ({
  studentName,
  coins,
  freeCoins,
  paidCoins,
  isAdFree,
  transactions,
  loading,
  paymentMode,
  packages,
  solveCost = SOLVE_COST_COINS,
  adRewardStatus,
  adStarting = false,
  isNativeApp = false,
  nativePlatform = 'web',
  nativeBillingConfigured = false,
  onWatchAd,
  onNativePurchase,
  onCreateCheckout,
  onCheckOrderStatus,
  onCancelOrder,
  onBackToStudy,
}) => {
  const storeName = nativePlatform === 'ios' ? 'App Store' : 'Google Play';
  const availablePackages = packages && packages.length > 0 ? packages : COIN_PACKAGES;
  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    availablePackages.find((p) => p.featured)?.id ?? availablePackages[0].id
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('qris');
  const [buying, setBuying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [adErrorMsg, setAdErrorMsg] = useState<string | null>(null);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [orderSecondsLeft, setOrderSecondsLeft] = useState<number | null>(null);

  const activePkg =
    availablePackages.find((p) => p.id === selectedPkgId) ?? availablePackages[0];

  // Live cooldown countdown for next rewarded ad claim
  useEffect(() => {
    const nextIso = adRewardStatus?.nextClaimAt;
    if (!nextIso) {
      setCooldownLeft(0);
      return;
    }
    const targetMs = Date.parse(nextIso);
    if (!Number.isFinite(targetMs)) {
      setCooldownLeft(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setCooldownLeft(diff);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [adRewardStatus?.nextClaimAt]);

  const rewardCoins = adRewardStatus?.rewardCoins ?? AD_REWARD_COINS;
  const dailyCap = adRewardStatus?.dailyCap ?? AD_REWARD_DAILY_CAP;
  const claimedToday = adRewardStatus?.claimedToday ?? 0;
  const remainingToday = adRewardStatus?.remainingToday ?? dailyCap;
  const adCooldownRule = adRewardStatus?.cooldownSeconds ?? AD_REWARD_COOLDOWN_SECONDS;
  const quotaExhausted = remainingToday < rewardCoins;
  const adProgressPct = Math.min(100, Math.max(0, Math.round((claimedToday / dailyCap) * 100)));

  const displayPaid = typeof paidCoins === 'number' ? Math.max(0, paidCoins) : 0;
  const displayFree =
    typeof freeCoins === 'number' ? Math.max(0, freeCoins) : Math.max(0, coins - displayPaid);
  const showWalletSplit = displayPaid > 0 || displayFree > 0;
  const adFreeActive = Boolean(isAdFree || displayPaid > 0);

  const handleWatchAdClick = async () => {
    setAdErrorMsg(null);
    try {
      await onWatchAd();
    } catch (err) {
      setAdErrorMsg(
        err instanceof Error
          ? err.message
          : 'Belum bisa membuka iklan sekarang. Coba sebentar lagi ya!'
      );
    }
  };

  // Live expiry countdown for pending BinderPay orders
  useEffect(() => {
    const expIso = activeOrder?.expiresAt;
    if (!activeOrder || activeOrder.status !== 'pending' || !expIso) {
      setOrderSecondsLeft(null);
      return;
    }
    const targetMs = Date.parse(expIso);
    if (!Number.isFinite(targetMs)) {
      setOrderSecondsLeft(null);
      return;
    }
    const tick = () => {
      setOrderSecondsLeft(Math.max(0, Math.ceil((targetMs - Date.now()) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeOrder?.id, activeOrder?.status, activeOrder?.expiresAt]);

  // Generate local scannable QR image whenever a BinderPay QRIS string arrives
  useEffect(() => {
    let active = true;
    if (!activeOrder?.qrString) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(activeOrder.qrString, {
      width: 240,
      margin: 2,
      color: { dark: '#17253B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [activeOrder?.qrString]);

  // Poll pending BinderPay order status automatically every 3.5s
  useEffect(() => {
    if (!activeOrder || activeOrder.status !== 'pending' || activeOrder.provider !== 'binderpay') {
      return;
    }
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const res = await onCheckOrderStatus(activeOrder.id);
        if (cancelled) return;
        setActiveOrder(res.order);
        if (res.order.status === 'paid') {
          setSuccessMsg(
            `Pembayaran berhasil! +${res.order.coins} Koin dari ${res.order.packageName} sudah masuk ke akun kamu.`
          );
          setActiveOrder(null);
        } else if (res.order.status === 'expired' || res.order.status === 'failed') {
          setErrorMsg(
            res.order.status === 'expired'
              ? 'Waktu pembayaran sudah habis. Yuk buat pesanan baru lagi ya!'
              : 'Pembayaran belum berhasil. Coba pilih metode lain atau ulangi ya!'
          );
          setActiveOrder(null);
        }
      } catch {
        // Keep polling gently on transient failure
      }
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeOrder, onCheckOrderStatus]);

  const handleCheckout = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBuying(true);
    try {
      if (isNativeApp) {
        if (!onNativePurchase) {
          throw new Error(`Pembelian ${storeName} belum tersedia.`);
        }
        const res = await onNativePurchase(activePkg.id);
        if (res.cancelled) return;
        setSuccessMsg(
          res.synced
            ? `Yeay! +${activePkg.coins} Koin dari ${activePkg.name} via ${storeName} udah masuk ke akun kamu.`
            : `Pembelian ${storeName} berhasil! Koin kamu sedang disinkronkan dalam beberapa detik.`
        );
        return;
      }

      const res = await onCreateCheckout(activePkg.id, paymentMethod);
      if (res.order && res.order.status === 'pending') {
        setActiveOrder(res.order);
      } else {
        setActiveOrder(null);
        setSuccessMsg(
          `Yeay! +${activePkg.coins} Koin dari ${activePkg.name} udah langsung masuk ke akun kamu.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Yah, top-up koin gagal diproses. Coba lagi ya!'
      );
    } finally {
      setBuying(false);
    }
  };

  const handleManualCheck = async () => {
    if (!activeOrder) return;
    setChecking(true);
    setErrorMsg(null);
    try {
      const res = await onCheckOrderStatus(activeOrder.id);
      setActiveOrder(res.order);
      if (res.order.status === 'paid') {
        setSuccessMsg(
          `Pembayaran berhasil! +${res.order.coins} Koin dari ${res.order.packageName} sudah masuk ke akun kamu.`
        );
        setActiveOrder(null);
      } else if (res.order.status === 'pending') {
        setErrorMsg('Pembayaran belum terkonfirmasi. Kalau sudah bayar, tunggu sebentar lalu cek lagi ya!');
      } else {
        setErrorMsg('Pesanan ini sudah kedaluwarsa atau gagal. Yuk buat pesanan baru!');
        setActiveOrder(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal cek status pembayaran.');
    } finally {
      setChecking(false);
    }
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return '';
    }
  };

  return (
    <section className="animate-calm-enter space-y-4">
      {/* Wallet balance card */}
      <div className="rounded-3xl bg-white p-5 shadow-[0_8px_24px_-12px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#6B5A4D]">
              Celengan Koin {studentName}
            </p>
            <div className="mt-1 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#D97706]">
                <Coins className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-display text-3xl text-[#17253B] tabular-nums sm:text-4xl">
                {coins}
              </span>
              <span className="font-display text-lg text-[#6B5A4D]">
                Koin
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[#6B5A4D] sm:text-sm">
              1 soal PR = {solveCost} Koin · Tanya lanjutan gratis · Gagal dijawab? Koin otomatis balik!
            </p>
            {(showWalletSplit || adFreeActive) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                {showWalletSplit && (
                  <span className="rounded-xl bg-[#FFF4E8] px-2.5 py-1 font-semibold text-[#9A3412] ring-1 ring-[#FFD8B5] tabular-nums">
                    Koin Beli: {displayPaid} · Koin Gratis: {displayFree}
                  </span>
                )}
                {adFreeActive && (
                  <span className="inline-flex items-center gap-1 rounded-xl bg-[#ECFDF5] px-2.5 py-1 font-bold text-[#065F46] ring-1 ring-[#A7F3D0]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" aria-hidden="true" />
                    Bebas Iklan Aktif
                  </span>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onBackToStudy}
            className="playful-press inline-flex min-h-[42px] items-center justify-center rounded-2xl bg-[#FFF0E0] px-4 py-2 text-sm font-bold text-[#C2410C] hover:bg-[#FFE2C6] whitespace-nowrap shrink-0"
          >
            Lanjut Kerjain PR
          </button>
        </div>
      </div>

      {/* Pending BinderPay payment view */}
      {activeOrder ? (
        <div className="rounded-3xl bg-white p-5 shadow-[0_8px_24px_-12px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D97706]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Menunggu Pembayaran · BinderPay
                {typeof orderSecondsLeft === 'number' && orderSecondsLeft > 0 && (
                  <span className="ml-1 font-mono text-[#17253B] tabular-nums">
                    ({String(Math.floor(orderSecondsLeft / 60)).padStart(2, '0')}:
                    {String(orderSecondsLeft % 60).padStart(2, '0')})
                  </span>
                )}
              </p>
              <h2 className="mt-1 font-display text-xl text-[#17253B] sm:text-2xl">
                {activeOrder.packageName} (+{activeOrder.coins} Koin)
              </h2>
              <p className="mt-0.5 font-mono text-xs text-[#6B5A4D]">
                Ref: {activeOrder.partnerRef}
              </p>
            </div>
            <p className="font-display text-2xl text-[#D94E00] tabular-nums">
              {formatRupiah(activeOrder.amountIdr)}
            </p>
          </div>

          {activeOrder.isSandbox && (
            <div className="mt-3 rounded-2xl bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E] ring-1 ring-[#FDE68A]">
              Mode sandbox BinderPay aktif (tidak ada saldo asli yang terpotong). Simulasi bayar bisa dicoba lewat{' '}
              <a
                href="https://testing.binderpay.id/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold underline"
              >
                testing.binderpay.id
              </a>
              .
            </div>
          )}

          <div className="mt-4 space-y-4">
            {qrDataUrl && (
              <div className="flex flex-col items-center rounded-2xl bg-[#FFF9F3] p-4 ring-1 ring-[#F3DFC8]">
                <img
                  src={qrDataUrl}
                  alt="Kode QRIS BinderPay"
                  className="h-52 w-52 rounded-xl bg-white p-2 shadow-sm"
                />
                <p className="mt-2.5 text-center text-sm font-semibold text-[#334155]">
                  Scan QRIS ini pakai GoPay, DANA, OVO, ShopeePay, atau m-banking
                </p>
                {activeOrder.qrString && (
                  <button
                    type="button"
                    onClick={() => copyValue('qris', activeOrder.qrString!)}
                    className="playful-press mt-2.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#F3DFC8] bg-white px-3 py-1.5 text-xs font-bold text-[#17253B] hover:border-[#F97316]"
                  >
                    {copiedKey === 'qris' ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'qris' ? 'Kode QRIS disalin' : 'Salin Kode QRIS'}
                  </button>
                )}
              </div>
            )}

            {activeOrder.vaNumber && (
              <div className="rounded-2xl bg-[#FFF9F3] p-4 ring-1 ring-[#F3DFC8]">
                <p className="text-xs font-semibold text-[#6B5A4D]">
                  Virtual Account {activeOrder.vaBank || 'Bank'}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-2xl font-bold tracking-wider text-[#17253B] tabular-nums">
                    {activeOrder.vaNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue('va', activeOrder.vaNumber!)}
                    className="playful-press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#EA580C]"
                  >
                    {copiedKey === 'va' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'va' ? 'Tersalin' : 'Salin Nomor VA'}
                  </button>
                </div>
              </div>
            )}

            {isSafeHttpsUrl(activeOrder.paymentUrl) && (
              <a
                href={activeOrder.paymentUrl!}
                target="_blank"
                rel="noopener noreferrer"
                className="playful-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[#F97316] bg-[#FFF4E8] px-5 py-2.5 text-sm font-bold text-[#C2410C] hover:bg-[#FFE6CE]"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Buka Halaman Pembayaran BinderPay
              </a>
            )}
          </div>

          {errorMsg && (
            <div
              className="mt-3.5 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
              role="alert"
            >
              {errorMsg}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F6E6D4] pt-4">
            <button
              type="button"
              disabled={cancelling}
              onClick={async () => {
                if (activeOrder && onCancelOrder) {
                  setCancelling(true);
                  await onCancelOrder(activeOrder.id).catch(() => {});
                  setCancelling(false);
                }
                setActiveOrder(null);
                setErrorMsg(null);
              }}
              className="playful-press min-h-[44px] rounded-2xl px-4 py-2 text-sm font-bold text-[#6B5A4D] hover:bg-[#FFF4E8] disabled:opacity-50"
            >
              {cancelling ? 'Membatalkan...' : 'Batalkan & Pilih Paket Lain'}
            </button>
            <button
              type="button"
              disabled={checking || cancelling}
              onClick={handleManualCheck}
              className="playful-press inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#F97316] px-5 py-2.5 font-display text-sm text-white hover:bg-[#EA580C] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
              {checking ? 'Mengecek...' : 'Cek Status Bayar'}
            </button>
          </div>
        </div>
      ) : (
        /* Package picker */
        <div className="rounded-3xl bg-white p-5 shadow-[0_8px_24px_-12px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-6">
          <h2 className="font-display text-xl text-[#17253B] sm:text-2xl">
            Isi Koin Buat Beresin PR
          </h2>
          <p className="mt-0.5 text-sm text-[#6B5A4D]">
            {isNativeApp
              ? `Pembayaran aman lewat ${storeName} (mendukung GoPay, DANA, OVO, ShopeePay, pulsa & kartu).`
              : 'Pilih paket yang pas — pembayaran diproses aman lewat BinderPay.'}
          </p>

          {isNativeApp && !nativeBillingConfigured && (
            <div className="mt-3 rounded-2xl bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E] ring-1 ring-[#FDE68A]">
              <strong className="font-bold">Menunggu Konfigurasi {storeName}:</strong> Kunci publik RevenueCat belum diisi pada build aplikasi ini. Kamu tetap bisa kumpulkan koin gratis dari iklan video di bawah!
            </div>
          )}

          {!isNativeApp && paymentMode === 'sandbox-preview' && (
            <div className="mt-3 rounded-2xl bg-[#FFFBEB] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400E] ring-1 ring-[#FDE68A]">
              <strong className="font-bold">Mode Simulasi:</strong> Kunci API BinderPay belum diisi, jadi kamu bisa langsung tes beli koin tanpa bayar beneran.
            </div>
          )}

          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            {availablePackages.map((pkg) => {
              const active = pkg.id === activePkg.id;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => {
                    setSelectedPkgId(pkg.id);
                    setSuccessMsg(null);
                    setErrorMsg(null);
                  }}
                  className={`playful-press flex flex-col justify-between rounded-2xl border-2 p-3 text-left transition-colors sm:p-4 ${
                    active
                      ? 'border-[#F97316] bg-[#FFF4E8]'
                      : 'border-[#F3DFC8] bg-white hover:border-[#FDBA74]'
                  }`}
                >
                  <div>
                    <span className="font-display text-base text-[#17253B] sm:text-lg">
                      {pkg.name}
                    </span>
                    {pkg.bonusLabel && (
                      <p className="mt-0.5 text-xs font-bold text-[#D97706]">
                        {pkg.featured ? `Favorit · ${pkg.bonusLabel}` : pkg.bonusLabel}
                      </p>
                    )}
                    <p className="mt-1 hidden text-xs leading-snug text-[#6B5A4D] sm:block">
                      {pkg.tagline}
                    </p>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-1 border-t border-[#F6E6D4] pt-2">
                    <span className="font-display text-lg text-[#D94E00] tabular-nums sm:text-xl">
                      +{pkg.coins} Koin
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#17253B] tabular-nums">
                      {formatRupiah(pkg.priceIdr)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Payment method buttons (Web BinderPay only — Play Store/App Store uses native billing sheet) */}
          {!isNativeApp && (
            <div className="mt-4">
              <div className="flex items-center gap-1.5">
                <CreditCard className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
                <h3 className="font-display text-base text-[#17253B]">
                  Pilih cara bayar
                </h3>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {PAYMENT_METHODS.map((method) => {
                  const selected = paymentMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setPaymentMethod(method.id)}
                      className={`playful-press min-h-[40px] rounded-xl border px-3.5 py-1.5 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'border-[#F97316] bg-[#F97316] text-white'
                          : 'border-[#F3DFC8] bg-[#FFFBF7] text-[#334155] hover:border-[#FDBA74]'
                      }`}
                    >
                      {method.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-[#6B5A4D]">
                {PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.note}
              </p>
            </div>
          )}

          {successMsg && (
            <div
              className="mt-3.5 flex items-start gap-2 rounded-2xl bg-[#ECFDF5] px-4 py-3 text-sm font-semibold text-[#065F46] ring-1 ring-[#A7F3D0]"
              role="status"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              className="mt-3.5 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
              role="alert"
            >
              {errorMsg}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F6E6D4] pt-4">
            <div>
              <p className="text-xs text-[#6B5A4D]">Total bayar</p>
              <p className="font-display text-xl text-[#17253B] tabular-nums">
                {formatRupiah(activePkg.priceIdr)}{' '}
                <span className="text-sm font-semibold text-[#6B5A4D]">
                  (+{activePkg.coins} Koin)
                </span>
              </p>
            </div>
            <button
              type="button"
              disabled={buying || (isNativeApp && !nativeBillingConfigured)}
              onClick={handleCheckout}
              className="playful-press inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#F97316] px-6 py-2.5 font-display text-base text-white shadow-sm hover:bg-[#EA580C] disabled:opacity-50 sm:w-auto whitespace-nowrap shrink-0"
            >
              {buying
                ? 'Menyiapkan Pembayaran...'
                : isNativeApp
                  ? `Beli via ${storeName}`
                  : paymentMode === 'binderpay'
                    ? 'Bayar via BinderPay'
                    : `Beli ${activePkg.name}`}
            </button>
          </div>
        </div>
      )}

      {/* Optional Free Coins via Rewarded Ad card */}
      <div className="rounded-3xl bg-white p-5 shadow-[0_8px_24px_-12px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#059669]">
              <PlayCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-lg text-[#17253B]">
                Koin Gratis (Nonton Iklan)
              </h3>
              <p className="mt-0.5 text-xs text-[#6B5A4D] sm:text-sm">
                {isNativeApp
                  ? `Video iklan aman siswa (Google AdMob) · 1 iklan = +${rewardCoins} Koin · maks ${dailyCap}/hari`
                  : `1 iklan = +${rewardCoins} Koin · maks ${dailyCap} Koin/hari · jeda ${adCooldownRule} detik`}
              </p>
            </div>
          </div>

          <span className="rounded-xl bg-[#FFF4E8] px-2.5 py-1 text-xs font-bold text-[#C2410C] ring-1 ring-[#FFD8B5] tabular-nums whitespace-nowrap shrink-0">
            {claimedToday}/{dailyCap} Koin hari ini
          </span>
        </div>

        <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#F6E6D4]">
          <div
            className="h-full rounded-full bg-[#059669] transition-all duration-300"
            style={{ width: `${adProgressPct}%` }}
          />
        </div>

        {adFreeActive && (
          <p className="mt-2.5 text-xs font-semibold text-[#065F46]">
            Karena kamu punya Koin Beli, tawaran iklan di layar belajar otomatis dimatikan. Opsi ini tetap tersedia kalau kamu mau tambah koin gratis.
          </p>
        )}

        {adErrorMsg && (
          <div
            className="mt-3 rounded-2xl bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B] ring-1 ring-[#FECACA]"
            role="alert"
          >
            {adErrorMsg}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#6B5A4D]">
            Koin gratis otomatis dipakai lebih dulu saat mengerjakan PR.
          </p>
          <button
            type="button"
            disabled={adStarting || quotaExhausted || cooldownLeft > 0}
            onClick={handleWatchAdClick}
            className="playful-press inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl bg-[#059669] px-5 py-2 font-display text-sm text-white shadow-sm hover:bg-[#047857] disabled:cursor-not-allowed disabled:bg-[#E2E8F0] disabled:text-[#64748B] sm:w-auto whitespace-nowrap shrink-0"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            {adStarting
              ? 'Menyiapkan...'
              : quotaExhausted
                ? 'Kuota hari ini habis — balik besok ya!'
                : cooldownLeft > 0
                  ? `Tunggu ${cooldownLeft} detik`
                  : `Tonton Iklan (+${rewardCoins} Koin)`}
          </button>
        </div>
      </div>

      {/* Transaction ledger */}
      <div className="rounded-3xl bg-white p-5 shadow-[0_8px_24px_-12px_rgba(249,115,22,0.14)] ring-1 ring-[#F3DFC8] sm:p-6">
        <h3 className="font-display text-lg text-[#17253B]">
          Catatan Koin Kamu
        </h3>

        {loading ? (
          <p className="mt-3 text-xs text-[#6B5A4D]">Lagi ngambil catatan koinmu...</p>
        ) : transactions.length === 0 ? (
          <p className="mt-3 text-xs text-[#6B5A4D]">
            Belum ada riwayat transaksi koin nih.
          </p>
        ) : (
          <ul className="mt-2.5 divide-y divide-[#F6E6D4]">
            {transactions.map((tx) => {
              const isCredit = tx.amount > 0;
              return (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        tx.type === 'refund'
                          ? 'bg-[#FFF0E0] text-[#EA580C]'
                          : isCredit
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-[#FFFBEB] text-[#D97706]'
                      }`}
                    >
                      {tx.type === 'refund' ? (
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      ) : tx.type === 'ad_reward' ? (
                        <PlayCircle className="h-4 w-4" aria-hidden="true" />
                      ) : tx.type === 'admin_adjust' ? (
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      ) : isCredit ? (
                        <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#17253B]">
                        {tx.description}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {formatDate(tx.createdAt)} · Sisa {tx.balanceAfter} Koin
                        {tx.isSandbox ? ' · Simulasi' : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${
                      isCredit ? 'text-[#059669]' : 'text-[#D97706]'
                    }`}
                  >
                    {isCredit ? `+${tx.amount}` : tx.amount}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
};
