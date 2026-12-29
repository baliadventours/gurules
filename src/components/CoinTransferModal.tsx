import React, { useEffect, useState } from 'react';
import { UserProfile, CoinTransferItem } from '../types';
import { logTransferToFirestore, syncUserToFirestore } from '../firebase';
import {
  Send,
  Copy,
  Check,
  X,
  Coins,
  UserCheck,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';

interface CoinTransferModalProps {
  isOpen: boolean;
  user: UserProfile;
  onClose: () => void;
  onTransferSuccess: (updatedSender: UserProfile, message: string) => void;
}

interface DirectoryUser {
  bantuprId: string;
  name: string;
  educationGrade: string;
}

export const CoinTransferModal: React.FC<CoinTransferModalProps> = ({
  isOpen,
  user,
  onClose,
  onTransferSuccess,
}) => {
  const [targetId, setTargetId] = useState('BPR-100001');
  const [amount, setAmount] = useState<number>(1);
  const [note, setNote] = useState('');
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [transfers, setTransfers] = useState<CoinTransferItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedMyId, setCopiedMyId] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    fetch('/api/users/directory')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.users) {
          setDirectory(
            (data.users as DirectoryUser[]).filter((u) => u.bantuprId !== user.bantuprId)
          );
        }
      })
      .catch(() => {});

    fetch(`/api/wallet/transfers/${encodeURIComponent(user.bantuprId || user.id || user.phone)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.transfers) {
          setTransfers(data.transfers);
        }
      })
      .catch(() => {});
  }, [isOpen, user.bantuprId, user.id, user.phone]);

  if (!isOpen) return null;

  const handleCopyMyId = () => {
    navigator.clipboard.writeText(user.bantuprId);
    setCopiedMyId(true);
    setTimeout(() => setCopiedMyId(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!targetId.trim()) {
      setErrorMsg('Masukkan ID Pengguna tujuan (contoh: BPR-100001).');
      return;
    }
    if (amount < 1) {
      setErrorMsg('Jumlah transfer minimal 1 Koin.');
      return;
    }
    if (user.coins < amount) {
      setErrorMsg(`Saldo koin kamu tidak mencukupi (Tersedia: ${user.coins} Koin).`);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/wallet/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderIdentifier: user.bantuprId || user.id || user.phone,
          targetIdentifier: targetId.trim(),
          amount,
          note: note.trim() || 'Transfer Koin Belajar',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengirim koin.');
      } else if (data.sender) {
        // Also sync to Firestore if signed in with Firebase Auth
        logTransferToFirestore({
          recipientBantuprId: data.recipient?.bantuprId || targetId.trim(),
          amount,
          note: note.trim(),
        }).catch(() => {});

        syncUserToFirestore({
          bantuprId: data.sender.bantuprId,
          displayName: data.sender.name,
          educationStage: data.sender.educationStage,
          educationGrade: data.sender.educationGrade,
          coins: data.sender.coins,
          isVip: data.sender.isVip,
        }).catch(() => {});

        setSuccessMsg(data.message);
        if (data.transfer) {
          setTransfers((prev) => [data.transfer, ...prev]);
        }
        onTransferSuccess(data.sender, data.message);
      }
    } catch {
      setErrorMsg('Gagal menghubungi server transfer koin.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Transfer Koin ke Pengguna Lain
              </h3>
              <p className="text-xs text-slate-500">
                Kirim koin ke teman belajar menggunakan ID Pengguna
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* My ID & Current Balance Bar */}
        <div className="p-4 rounded-2xl bg-slate-900 text-white flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-slate-400">ID Kamu · Saldo Saat Ini</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="font-mono font-extrabold text-sm text-white">
                {user.bantuprId}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-mono font-extrabold text-sm text-amber-400 tabular-nums">
                🪙 {user.coins} Koin
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyMyId}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            {copiedMyId ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin ID</span>
              </>
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              ID Pengguna Tujuan / Email / No. WhatsApp
            </label>
            <input
              type="text"
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              placeholder="Contoh: BPR-100001"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-2xl border border-slate-200 bg-slate-50 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
            />

            {/* Quick Select Recipient Friends */}
            {directory.length > 0 && (
              <div className="mt-2 space-y-1">
                <p className="text-[11px] text-slate-500">Pilih cepat ID teman terdaftar:</p>
                <div className="flex flex-wrap gap-1.5">
                  {directory.slice(0, 4).map((friend) => (
                    <button
                      key={friend.bantuprId}
                      type="button"
                      onClick={() => setTargetId(friend.bantuprId)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
                        targetId === friend.bantuprId
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <UserCheck className="w-3 h-3 text-blue-600" />
                      <span>
                        {friend.name} ({friend.bantuprId})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Jumlah Koin yang Ditransfer
            </label>
            <div className="grid grid-cols-4 gap-2 mb-2">
              {[1, 2, 5, 10].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className={`min-h-[40px] rounded-xl font-mono text-xs font-bold border transition-colors cursor-pointer ${
                    amount === preset
                      ? 'border-blue-600 bg-rose-600 text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  🪙 {preset}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={1}
              max={Math.max(1, user.coins)}
              value={amount}
              onChange={(e) => setAmount(Math.max(1, Number(e.target.value)))}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl border border-slate-200 bg-slate-50 font-mono text-sm font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
            />
            <p className="mt-1 text-[11px] text-slate-500 font-mono">
              Estimasi sisa koin setelah transfer:{' '}
              <strong className="text-slate-800">
                {Math.max(0, user.coins - amount)} Koin
              </strong>
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Buat bantu kerjakan PR Matematika ya!"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting || user.coins < 1}
            className="w-full min-h-[48px] rounded-2xl bg-rose-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer disabled:opacity-50"
          >
            <Coins className="w-4 h-4 text-amber-300" />
            <span>
              {isSubmitting
                ? 'Memproses Transfer...'
                : `Kirim ${amount} Koin ke ${targetId || 'Tujuan'}`}
            </span>
          </button>
        </form>

        {/* Recent Transfer History */}
        {transfers.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-extrabold text-slate-800">Riwayat Transfer Koin:</p>
            <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
              {transfers.map((tx) => {
                const isSender = tx.senderBantuprId === user.bantuprId;
                return (
                  <div
                    key={tx.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isSender ? (
                        <ArrowUpRight className="w-4 h-4 text-rose-500 shrink-0" />
                      ) : (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <div className="truncate">
                        <p className="font-bold text-slate-800 truncate">
                          {isSender
                            ? `Ke ${tx.recipientName} (${tx.recipientBantuprId})`
                            : `Dari ${tx.senderName} (${tx.senderBantuprId})`}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">{tx.note}</p>
                      </div>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        isSender ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {isSender ? `-${tx.amount}` : `+${tx.amount}`} Koin
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
