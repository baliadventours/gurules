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
    'playful-press relative flex min-h-[48px] min-w-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap';

  return (
    <nav
      aria-label="Menu utama bawah"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="pointer-events-auto mx-auto flex h-[66px] max-w-md items-center justify-between gap-1 rounded-[30px] bg-[#182233]/96 px-2.5 shadow-[0_18px_38px_-10px_rgba(24,34,51,0.48)] ring-1 ring-white/12 backdrop-blur-md">
        <button
          type="button"
          onClick={onSelectWork}
          aria-current={activeTab === 'work' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'work'
              ? 'bg-white/14 text-white'
              : 'text-[#9AA8BE] hover:text-white'
          }`}
        >
          <BookOpen className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Belajar</span>
          {activeTab === 'work' && (
            <span className="absolute bottom-1 h-0.5 w-4 rounded-full bg-[#60A5FA]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onSelectHistory}
          aria-current={activeTab === 'history' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'history'
              ? 'bg-white/14 text-white'
              : 'text-[#9AA8BE] hover:text-white'
          }`}
        >
          <Clock className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Riwayat</span>
          {activeTab === 'history' && (
            <span className="absolute bottom-1 h-0.5 w-4 rounded-full bg-[#60A5FA]" aria-hidden="true" />
          )}
        </button>

        {/* Center raised tactile camera shutter trigger */}
        <div className="flex shrink-0 flex-col items-center justify-center px-1.5">
          <button
            type="button"
            onClick={onQuickCamera}
            aria-label="Foto soal sekarang"
            className="playful-press -mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] text-white shadow-[0_12px_24px_-4px_rgba(37,99,235,0.65)] ring-4 ring-[#FBF9F4] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <Camera className="h-6 w-6" aria-hidden="true" />
          </button>
          <span className="mt-0.5 text-[10px] font-bold text-[#93C5FD] whitespace-nowrap">
            Foto
          </span>
        </div>

        <button
          type="button"
          onClick={onSelectCoins}
          aria-current={activeTab === 'coins' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'coins'
              ? 'bg-[#F59E0B]/20 text-[#FDE68A]'
              : 'text-[#FCD34D]/85 hover:text-[#FDE68A]'
          }`}
        >
          <Coins className="h-[19px] w-[19px]" aria-hidden="true" />
          <span className="tabular-nums">{coins} Koin</span>
          {activeTab === 'coins' && (
            <span className="absolute bottom-1 h-0.5 w-4 rounded-full bg-[#FBBF24]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenProfile}
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'profile'
              ? 'bg-white/14 text-white'
              : 'text-[#9AA8BE] hover:text-white'
          }`}
        >
          <UserRound className="h-[19px] w-[19px]" aria-hidden="true" />
          <span>Profil</span>
          {activeTab === 'profile' && (
            <span className="absolute bottom-1 h-0.5 w-4 rounded-full bg-[#60A5FA]" aria-hidden="true" />
          )}
        </button>
      </div>
    </nav>
  );
};
