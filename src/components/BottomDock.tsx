import React from 'react';
import { BookOpen, Clock, Coins, Plus, UserRound } from 'lucide-react';

export type DockTab = 'work' | 'history' | 'coins' | 'profile';

interface BottomDockProps {
  activeTab: DockTab;
  coins: number;
  onSelectWork: () => void;
  onNewHomework: () => void;
  onSelectHistory: () => void;
  onSelectCoins: () => void;
  onOpenProfile: () => void;
}

export const BottomDock: React.FC<BottomDockProps> = ({
  activeTab,
  coins,
  onSelectWork,
  onNewHomework,
  onSelectHistory,
  onSelectCoins,
  onOpenProfile,
}) => {
  const itemBase =
    'playful-press relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[10px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap';

  return (
    <nav
      aria-label="Menu utama bawah"
      className="shrink-0 z-40 px-3 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex h-[58px] max-w-md items-center justify-between gap-1 rounded-[26px] bg-[#182233]/96 px-2 shadow-[0_12px_28px_-10px_rgba(24,34,51,0.45)] ring-1 ring-white/12 backdrop-blur-md">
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
          <BookOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Belajar</span>
          {activeTab === 'work' && (
            <span className="absolute bottom-0.5 h-0.5 w-3.5 rounded-full bg-[#60A5FA]" aria-hidden="true" />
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
          <Clock className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Riwayat</span>
          {activeTab === 'history' && (
            <span className="absolute bottom-0.5 h-0.5 w-3.5 rounded-full bg-[#60A5FA]" aria-hidden="true" />
          )}
        </button>

        {/* Center raised + button to start a fresh homework problem */}
        <div className="flex shrink-0 flex-col items-center justify-center px-1.5">
          <button
            type="button"
            onClick={onNewHomework}
            aria-label="Kerjakan PR baru"
            title="Kerjakan PR baru"
            className="playful-press -mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] text-white shadow-[0_10px_20px_-4px_rgba(37,99,235,0.65)] ring-[3px] ring-[#FBF9F4] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <Plus className="h-6 w-6 stroke-[2.75]" aria-hidden="true" />
          </button>
          <span className="mt-0.5 text-[9.5px] font-bold text-[#93C5FD] whitespace-nowrap">
            PR Baru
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
          <Coins className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="tabular-nums">{coins} Koin</span>
          {activeTab === 'coins' && (
            <span className="absolute bottom-0.5 h-0.5 w-3.5 rounded-full bg-[#FBBF24]" aria-hidden="true" />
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
          <UserRound className="h-[18px] w-[18px]" aria-hidden="true" />
          <span>Profil</span>
          {activeTab === 'profile' && (
            <span className="absolute bottom-0.5 h-0.5 w-3.5 rounded-full bg-[#60A5FA]" aria-hidden="true" />
          )}
        </button>
      </div>
    </nav>
  );
};
