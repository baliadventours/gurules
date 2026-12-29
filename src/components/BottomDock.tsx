import React from 'react';
import { BookOpen, Camera, Clock, Coins, UserRound } from 'lucide-react';

export type DockTab = 'work' | 'history' | 'coins' | 'profile';

interface BottomDockProps {
  activeTab: DockTab;
  coins: number;
  onSelectWork: () => void;
  onQuickCamera: () => void;
  onSelectHistory: () => void;
  onSelectCoins: () => void;
  onOpenProfile: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  activeTab,
  coins,
  onSelectWork,
  onQuickCamera,
  onSelectHistory,
  onSelectCoins,
  onOpenProfile,
}) => {
  const itemBase =
    'playful-press flex min-h-[48px] min-w-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap';

  return (
    <nav
      aria-label="Menu bawah"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto mx-auto flex h-[64px] max-w-md items-center justify-between gap-1 rounded-[28px] bg-white/95 px-2.5 shadow-[0_12px_32px_-8px_rgba(37,99,235,0.22)] ring-1 ring-[#D7E8FA] backdrop-blur-md">
        <button
          type="button"
          onClick={onSelectWork}
          aria-current={activeTab === 'work' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'work'
              ? 'bg-[#EAF3FF] text-[#1D4ED8]'
              : 'text-[#526581] hover:bg-[#F4F9FF] hover:text-[#17253B]'
          }`}
        >
          <BookOpen className="h-[20px] w-[20px]" aria-hidden="true" />
          <span>Belajar</span>
        </button>

        <button
          type="button"
          onClick={onSelectHistory}
          aria-current={activeTab === 'history' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'history'
              ? 'bg-[#EAF3FF] text-[#1D4ED8]'
              : 'text-[#526581] hover:bg-[#F4F9FF] hover:text-[#17253B]'
          }`}
        >
          <Clock className="h-[20px] w-[20px]" aria-hidden="true" />
          <span>Riwayat</span>
        </button>

        {/* Center lifted playful camera action */}
        <div className="flex shrink-0 flex-col items-center justify-center px-1">
          <button
            type="button"
            onClick={onQuickCamera}
            aria-label="Foto soal sekarang"
            className="playful-press -mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-[0_10px_20px_-4px_rgba(37,99,235,0.5)] ring-4 ring-[#F4F9FF] hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <Camera className="h-6 w-6" aria-hidden="true" />
          </button>
          <span className="mt-0.5 text-[10px] font-bold text-[#1D4ED8] whitespace-nowrap">
            Foto
          </span>
        </div>

        <button
          type="button"
          onClick={onSelectCoins}
          aria-current={activeTab === 'coins' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'coins'
              ? 'bg-[#FEF3C7] text-[#92400E]'
              : 'text-[#526581] hover:bg-[#FFFBEB] hover:text-[#92400E]'
          }`}
        >
          <Coins className="h-[20px] w-[20px]" aria-hidden="true" />
          <span className="tabular-nums">{coins} Koin</span>
        </button>

        <button
          type="button"
          onClick={onOpenProfile}
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'profile'
              ? 'bg-[#EAF3FF] text-[#1D4ED8]'
              : 'text-[#526581] hover:bg-[#F4F9FF] hover:text-[#17253B]'
          }`}
        >
          <UserRound className="h-[20px] w-[20px]" aria-hidden="true" />
          <span>Profil</span>
        </button>
      </div>
    </nav>
  );
};
