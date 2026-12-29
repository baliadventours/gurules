import React, { useState, useEffect, useCallback } from 'react';
import { CoinTransaction, PaymentInvoice, UserProfile } from '../types';
import {
  COIN_CONFIG,
  EXPERIMENTAL_PACKAGES,
  FEATURE_COIN_COSTS,
} from '../config/coinConfig';
import {
  QrCode,
  CheckCircle2,
  Crown,
  Play,
  History,
  ShieldCheck,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
} from 'lucide-react';

interface TopUpGatewayProps {
  user: UserProfile;
  onUserUpdated: (updated: UserProfile) => void;
  onWatchRewardedAd: () => void;
}

const PAYMENT_METHODS = [
  { id: 'QRIS', label: 'QRIS (GoPay / OVO / DANA / ShopeePay / Bank)' },
  { id: 'GOPAY', label: 'GoPay E-Wallet' },
  { id: 'DANA', label: 'DANA E-Wallet' },
  { id: 'BCA_VA', label: 'BCA Virtual Account' },
];

export const TopUpGateway: React.FC<TopUpGatewayProps> = ({
  user,
  onUserUpdated,
  onWatchRewardedAd,
}) => {
  const [selectedPkgId, setSelectedPkgId] = useState<string>(EXPERIMENTAL_PACKAGES[0].id);
  const [selectedMethod, setSelectedMethod] = useState('QRIS');
  const [guardianConfirmed, setGuardianConfirmed] = useState(true);
  const [activeInvoice, setActiveInvoice] = useState<PaymentInvoice | null>(null);
  const [transactions, setTransactions] = useState<CoinTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedPkg =
    EXPERIMENTAL_PACKAGES.find((p) => p.id === selectedPkgId) || EXPERIMENTAL_PACKAGES[0];

  const fetchTransactions = useCallback(async () => {
    const idOrPhone = user.bantuprId || user.id || user.phone;
    if (!idOrPhone) return;
    try {
      const res = await fetch(`/api/wallet/transactions/${encodeURIComponent(idOrPhone)}`, {
        headers: { 'x-user-id': idOrPhone },
      });
      const data = await res.json();
      if (res.ok && data.transactions) {
        setTransactions(data.transactions);
      }
    } catch {
      // ignore
    }
  }, [user.bantuprId, user.id, user.phone]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions, user.coins]);

  const handleCreateInvoice = async () => {
    if (!guardianConfirmed) {
      setErrorMsg('Mohon centang konfirmasi izin orang tua/wali sebelum melanjutkan transaksi.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/payment/create-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: user.bantuprId || user.id || user.phone,
          packageId: selectedPkg.id,
          paymentMethod: selectedMethod,
        }),
      });
      const data = await res.json();
      if (res.ok && data.invoice) {
        setActiveInvoice(data.invoice);
      } else {
        setErrorMsg(data.error || 'Gagal membuat tagihan pembayaran.');
      }
    } catch {
      setErrorMsg('Gagal menghubungi server pembayaran.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmPayment = async () => {
    if (!activeInvoice) return;
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/payment/confirm-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: activeInvoice.reference }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setActiveInvoice(data.invoice);
        onUserUpdated(data.user);
        setSuccessMsg(data.message);
        fetchTransactions();
      } else {
        setErrorMsg(data.error || 'Gagal mengonfirmasi pembayaran.');
      }
    } catch {
      setErrorMsg('Gagal memverifikasi pembayaran.');
    } finally {
      setIsLoading(false);
    }
  };

  const bonusBalance = user.bonusCoins ?? user.coins;
  const paidBalance = user.paidCoins ?? 0;

  return (
    <div className="space-y-6">
      {/* 1. RINGKASAN DOMPET KOIN (PEMISAHAN SALDO BONUS & SALDO BERBAYAR) */}
      <div className="rounded-[30px] bg-gradient-to-br from-white via-[#F6FCF7] to-[#EBF9EE] border border-[#B6E2BA] shadow-[0_14px_40px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">
                Dompet Koin PR Pintar · Ledger Server
              </p>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-2xl sm:text-3xl font-extrabold font-mono text-slate-950 tabular-nums">
                  🪙 {user.coins} Koin
                </span>
                {user.isVip && (
                  <span className="text-xs font-bold text-emerald-800">
                    · Langganan Aktif
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onWatchRewardedAd}
            className="min-h-[42px] px-4 py-2 rounded-full study-green-btn font-bold text-xs flex items-center gap-2 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Klaim +{COIN_CONFIG.REWARD_AD_BONUS_COINS} Koin Bonus Gratis</span>
          </button>
        </div>

        {/* Kartu Pemisahan Saldo Bonus vs Saldo Berbayar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-[22px] bg-white/90 border border-slate-200/80 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-emerald-900">Saldo Koin Bonus (Promosi)</p>
              <p className="text-[11px] text-slate-500">
                Bonus pendaftaran +{COIN_CONFIG.INITIAL_BONUS_COINS} koin &amp; klaim harian
              </p>
            </div>
            <span className="text-xl font-mono font-extrabold text-emerald-950 tabular-nums">
              {bonusBalance} 🪙
            </span>
          </div>

          <div className="p-4 rounded-[22px] bg-white/90 border border-slate-200/80 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-blue-900">Saldo Koin Berbayar (Top-Up)</p>
              <p className="text-[11px] text-slate-500">
                Dari pembelian paket koin atau langganan
              </p>
            </div>
            <span className="text-xl font-mono font-extrabold text-blue-950 tabular-nums">
              {paidBalance} 🪙
            </span>
          </div>
        </div>

        {/* Tabel Transparansi Biaya Fitur */}
        <div className="p-4 rounded-[22px] bg-white/90 border border-slate-200/80 space-y-2">
          <p className="text-xs font-bold text-slate-800">
            Daftar Biaya Koin per Fitur (Diproteksi Refund Otomatis):
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {Object.values(FEATURE_COIN_COSTS).map((feat) => (
              <div
                key={feat.taskType}
                className="p-2.5 rounded-xl bg-[#F4F5F6] flex items-center justify-between gap-2"
              >
                <span className="font-semibold text-slate-700 truncate">{feat.label}</span>
                <span className="font-mono font-extrabold text-slate-950 shrink-0 tabular-nums">
                  {feat.coins} 🪙
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2. PILIHAN PAKET KOIN & LANGGANAN */}
      <div className="rounded-[30px] bg-white border border-slate-200/90 shadow-[0_14px_40px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-950 font-display">
              Pilih Paket Koin atau Langganan Belajar
            </h2>
            <p className="text-xs text-slate-500">
              Harga eksperimen transparan untuk siswa &amp; orang tua/wali.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-amber-800 bg-[#FCEEE2] px-3 py-1 rounded-full">
            SIMULasi PEMBAYARAN DEMO
          </span>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-950 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {EXPERIMENTAL_PACKAGES.map((pkg) => {
            const isSelected = selectedPkgId === pkg.id;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => {
                  setSelectedPkgId(pkg.id);
                  setActiveInvoice(null);
                  setSuccessMsg(null);
                }}
                className={`p-4 rounded-[24px] text-left transition-all flex flex-col justify-between gap-3 cursor-pointer border ${
                  isSelected
                    ? 'bg-[#DCE5B7] border-slate-900 shadow-xs'
                    : 'bg-[#F4F5F6] hover:bg-slate-200/70 border-transparent'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-slate-600">
                    <span>{pkg.category === 'subscription' ? 'LANGGANAN' : 'PAKET KOIN'}</span>
                    {pkg.badge && <span className="text-emerald-900">{pkg.badge}</span>}
                  </div>
                  <h3 className="text-base font-extrabold text-slate-950 font-display">
                    {pkg.name}
                  </h3>
                  <p className="text-sm font-mono font-extrabold text-emerald-900 tabular-nums">
                    +{pkg.coins} Koin Berbayar
                  </p>
                  <p className="text-xs text-slate-600">{pkg.description}</p>
                </div>

                <div className="pt-2 border-t border-slate-300/60 flex items-center justify-between">
                  <span className="text-xs text-slate-600">Harga:</span>
                  <span className="text-sm font-mono font-extrabold text-slate-950 tabular-nums">
                    {pkg.priceFormatted}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Konfirmasi Wali & Metode Pembayaran */}
        <div className="p-4 rounded-[24px] bg-[#F4F5F6] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Metode Pembayaran (Simulasi Demo):
              </label>
              <select
                value={selectedMethod}
                onChange={(e) => setSelectedMethod(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center">
              <label className="flex items-start gap-2 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={guardianConfirmed}
                  onChange={(e) => setGuardianConfirmed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>
                  <strong className="text-slate-900">Konfirmasi Orang Tua / Wali:</strong> Pembelian{' '}
                  {selectedPkg.name} ({selectedPkg.priceFormatted}) ini telah disetujui oleh orang tua
                  atau wali.
                </span>
              </label>
            </div>
          </div>

          {!activeInvoice ? (
            <button
              type="button"
              disabled={isLoading}
              onClick={handleCreateInvoice}
              className="w-full min-h-[50px] px-5 py-3 rounded-full study-green-btn font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              <span>
                {isLoading
                  ? 'Membuat Invoice Simulasi...'
                  : `Buat Kode Pembayaran Demo · ${selectedPkg.name} (${selectedPkg.priceFormatted})`}
              </span>
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono font-bold text-slate-700">
                  Invoice: {activeInvoice.reference} ({activeInvoice.paymentMethod})
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 font-mono font-bold text-amber-950">
                  Status: {activeInvoice.status}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Simulasi Pembayaran Demo:</strong> Klik tombol di bawah untuk
                  mensimulasikan webhook pembayaran sukses dan menambah +{activeInvoice.coinsAdded}{' '}
                  Koin Berbayar.
                </span>
              </div>

              {activeInvoice.status !== 'PAID' && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleConfirmPayment}
                  className="w-full min-h-[48px] px-5 py-2.5 rounded-full study-green-btn font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {isLoading
                      ? 'Memverifikasi...'
                      : `Simulasikan Pembayaran Berhasil (+${activeInvoice.coinsAdded} Koin)`}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. RIWAYAT TRANSAKSI LEDGER SERVER */}
      <div className="rounded-[30px] bg-white border border-slate-200/90 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-emerald-700" />
            <div>
              <h3 className="text-base font-extrabold text-slate-950 font-display">
                Buku Besar (Ledger) Riwayat Transaksi Koin
              </h3>
              <p className="text-xs text-slate-500">
                Mencatat setiap bonus awal, pemotongan koin soal, top-up, dan refund otomatis.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchTransactions}
            className="p-2 rounded-full bg-[#F4F5F6] hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Muat Ulang Riwayat"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {transactions.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Belum ada riwayat transaksi koin.
          </p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {transactions.map((tx) => {
              const isPositive = tx.amount > 0;
              return (
                <div
                  key={tx.id}
                  className="p-3.5 rounded-2xl bg-[#F4F5F6] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                        tx.type === 'REFUND'
                          ? 'bg-[#DCE5B7] text-slate-950'
                          : isPositive
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-rose-100 text-rose-900'
                      }`}
                    >
                      {isPositive ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{tx.description}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {tx.type} · {tx.status} ·{' '}
                        {new Date(tx.createdAt).toLocaleString('id-ID')}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <p
                      className={`text-sm font-extrabold ${
                        isPositive ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {isPositive ? `+${tx.amount}` : tx.amount} 🪙
                    </p>
                    <p className="text-[10px] text-slate-500">Saldo: {tx.balanceAfter} 🪙</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface OutOfCoinsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWatchRewardedAd: () => void;
  onGoToTopUp: () => void;
}

export const OutOfCoinsModal: React.FC<OutOfCoinsModalProps> = ({
  isOpen,
  onClose,
  onWatchRewardedAd,
  onGoToTopUp,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-sm rounded-[32px] bg-white p-6 border border-slate-200 shadow-2xl text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-[#FCEEE2] flex items-center justify-center mx-auto text-2xl">
          🪙
        </div>
        <h3 className="text-xl font-extrabold text-slate-950 font-display">
          Saldo Koin Belum Cukup
        </h3>
        <p className="text-xs text-slate-600 leading-relaxed">
          Klaim koin bonus gratis atau pilih paket isi ulang koin belajar untuk melanjutkan
          pembahasan PR.
        </p>

        <div className="space-y-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onWatchRewardedAd();
            }}
            className="w-full min-h-[48px] rounded-full study-green-btn font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Klaim +{COIN_CONFIG.REWARD_AD_BONUS_COINS} Koin Bonus Gratis</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onGoToTopUp();
            }}
            className="w-full min-h-[48px] rounded-full bg-[#DCE5B7] hover:bg-[#d2dca8] text-slate-950 font-bold text-xs cursor-pointer"
          >
            Lihat Paket Koin &amp; Langganan
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Nanti Saja
          </button>
        </div>
      </div>
    </div>
  );
};
