import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Coins, CreditCard, RotateCcw } from 'lucide-react';
import {
  COIN_PACKAGES,
  PAYMENT_METHODS,
  SOLVE_COST_COINS,
  formatRupiah,
} from '../shared/coins.ts';
import type { CoinTransaction, PaymentMethodId } from '../shared/types.ts';

interface CoinShopViewProps {
  studentName: string;
  coins: number;
  transactions: CoinTransaction[];
  loading: boolean;
  paymentMode: 'sandbox-preview' | 'gateway';
  onBuyPackage: (packageId: string, paymentMethod: PaymentMethodId) => Promise<void>;
  onBackToStudy: () => void;
}

export const CoinShopView: React.FC<CoinShopViewProps> = ({
  studentName,
  coins,
  transactions,
  loading,
  paymentMode,
  onBuyPackage,
  onBackToStudy,
}) => {
  const [selectedPkgId, setSelectedPkgId] = useState<string>(
    COIN_PACKAGES.find((p) => p.featured)?.id ?? COIN_PACKAGES[0].id
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('qris');
  const [buying, setBuying] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePkg =
    COIN_PACKAGES.find((p) => p.id === selectedPkgId) ?? COIN_PACKAGES[0];

  const handleCheckout = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBuying(true);
    try {
      await onBuyPackage(activePkg.id, paymentMethod);
      setSuccessMsg(
        `Yeay! +${activePkg.coins} Koin dari ${activePkg.name} udah langsung masuk ke akun kamu.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Yah, top-up koin gagal diproses. Coba lagi ya!'
      );
    } finally {
      setBuying(false);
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
    <section className="animate-calm-enter space-y-6">
      {/* Wallet balance hero card */}
      <div className="rounded-[28px] bg-white p-6 shadow-[0_8px_28px_-10px_rgba(37,99,235,0.12)] ring-1 ring-[#D9E8F7] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#526581]">
              Celengan Koin {studentName}
            </p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#D97706]">
                <Coins className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="font-display text-4xl font-bold tracking-tight text-[#17253B] tabular-nums sm:text-5xl">
                {coins}
              </span>
              <span className="font-display text-xl font-semibold text-[#526581]">
                Koin
              </span>
            </div>
            <p className="mt-2 text-sm text-[#526581]">
              1 soal PR = {SOLVE_COST_COINS} Koin · Tanya lanjutan gratis · Gagal dijawab? Koin otomatis balik!
            </p>
          </div>

          <button
            type="button"
            onClick={onBackToStudy}
            className="playful-press inline-flex min-h-[46px] items-center justify-center rounded-2xl bg-[#EAF3FF] px-5 py-2.5 text-sm font-bold text-[#1D4ED8] hover:bg-[#DBEAFE] whitespace-nowrap shrink-0"
          >
            Lanjut Kerjain PR
          </button>
        </div>
      </div>

      {/* Package picker */}
      <div className="rounded-[28px] bg-white p-6 shadow-[0_8px_28px_-10px_rgba(37,99,235,0.12)] ring-1 ring-[#D9E8F7] sm:p-8">
        <h2 className="font-display text-2xl font-bold text-[#17253B]">
          Isi Koin Buat Beresin PR
        </h2>
        <p className="mt-1 text-sm text-[#526581]">
          Pilih paket yang paling pas buat kamu — koin nggak pernah hangus kok!
        </p>

        {paymentMode === 'sandbox-preview' && (
          <div className="mt-4 rounded-2xl bg-[#FFFBEB] px-4 py-3 text-xs leading-relaxed text-[#92400E] ring-1 ring-[#FDE68A]">
            <strong className="font-bold">Mode Simulasi Pembayaran:</strong> Kamu bisa langsung tes beli koin tanpa bayar beneran dulu. Nanti saat live, tinggal hubungkan payment gateway (QRIS / Midtrans / Xendit) di server environment.
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {COIN_PACKAGES.map((pkg) => {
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
                className={`playful-press flex flex-col justify-between rounded-3xl border-2 p-5 text-left transition-colors ${
                  active
                    ? 'border-[#2563EB] bg-[#F2F8FF]'
                    : 'border-[#E2ECF8] bg-white hover:border-[#93C5FD]'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-lg font-bold text-[#17253B]">
                      {pkg.name}
                    </span>
                    {pkg.bonusLabel && (
                      <span className="text-xs font-bold text-[#D97706] whitespace-nowrap">
                        {pkg.featured ? `Favorit · ${pkg.bonusLabel}` : pkg.bonusLabel}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#526581]">
                    {pkg.tagline}
                  </p>
                </div>

                <div className="mt-4 flex items-baseline justify-between border-t border-[#E6EFFA] pt-3">
                  <span className="font-display text-2xl font-bold text-[#1D4ED8] tabular-nums">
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

        {/* Payment method buttons */}
        <div className="mt-7">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-[#17253B]">
              Pilih cara bayarnya
            </h3>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PAYMENT_METHODS.map((method) => {
              const selected = paymentMethod === method.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => setPaymentMethod(method.id)}
                  className={`playful-press min-h-[42px] rounded-2xl border px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-[#D9E8F7] bg-[#F8FBFF] text-[#334155] hover:border-[#93C5FD]'
                  }`}
                >
                  {method.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-[#526581]">
            {PAYMENT_METHODS.find((m) => m.id === paymentMethod)?.note}
          </p>
        </div>

        {successMsg && (
          <div
            className="mt-5 flex items-start gap-2.5 rounded-2xl bg-[#ECFDF5] px-4 py-3 text-sm font-semibold text-[#065F46] ring-1 ring-[#A7F3D0]"
            role="status"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
            <span>{successMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            className="mt-5 rounded-2xl bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#991B1B] ring-1 ring-[#FECACA]"
            role="alert"
          >
            {errorMsg}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E6EFFA] pt-5">
          <div>
            <p className="text-xs text-[#526581]">Total bayar</p>
            <p className="font-display text-2xl font-bold text-[#17253B] tabular-nums">
              {formatRupiah(activePkg.priceIdr)}{' '}
              <span className="text-sm font-semibold text-[#526581]">
                untuk +{activePkg.coins} Koin
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={buying}
            onClick={handleCheckout}
            className="playful-press inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-[#2563EB] px-7 py-3 font-display text-base font-bold text-white shadow-sm hover:bg-[#1D4ED8] disabled:opacity-50 sm:w-auto whitespace-nowrap shrink-0"
          >
            {buying ? 'Memproses...' : `Beli ${activePkg.name}`}
          </button>
        </div>
      </div>

      {/* Transaction ledger */}
      <div className="rounded-[28px] bg-white p-6 shadow-[0_8px_28px_-10px_rgba(37,99,235,0.12)] ring-1 ring-[#D9E8F7] sm:p-8">
        <h3 className="font-display text-xl font-bold text-[#17253B]">
          Catatan Koin Kamu
        </h3>

        {loading ? (
          <p className="mt-4 text-sm text-[#526581]">Lagi ngambil catatan koinmu...</p>
        ) : transactions.length === 0 ? (
          <p className="mt-4 text-sm text-[#526581]">
            Belum ada riwayat transaksi koin nih.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[#EAF1FA]">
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
                          ? 'bg-[#EAF3FF] text-[#2563EB]'
                          : isCredit
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-[#FFFBEB] text-[#D97706]'
                      }`}
                    >
                      {tx.type === 'refund' ? (
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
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
