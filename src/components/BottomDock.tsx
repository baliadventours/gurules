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
    'playful-press relative flex min-h-[46px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1 text-[11px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap';

  return (
    <nav
      aria-label="Menu utama bawah"
      className="shrink-0 z-40 px-3 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto flex h-[62px] max-w-md items-center justify-between gap-1 rounded-[28px] bg-[#182233]/96 px-2 shadow-[0_12px_28px_-10px_rgba(24,34,51,0.45)] ring-1 ring-white/12 backdrop-blur-md">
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
          <BookOpen className="h-5 w-5" aria-hidden="true" />
          <span>Belajar</span>
          {activeTab === 'work' && (
            <span className="absolute bottom-0.5 h-0.5 w-4 rounded-full bg-[#FB923C]" aria-hidden="true" />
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
          <Clock className="h-5 w-5" aria-hidden="true" />
          <span>Riwayat</span>
          {activeTab === 'history' && (
            <span className="absolute bottom-0.5 h-0.5 w-4 rounded-full bg-[#FB923C]" aria-hidden="true" />
          )}
        </button>

        {/* Center raised + button to start a fresh homework problem */}
        <div className="flex shrink-0 flex-col items-center justify-center px-1.5">
          <button
            type="button"
            onClick={onNewHomework}
            aria-label="Kerjakan PR baru"
            title="Kerjakan PR baru"
            className="playful-press -mt-6 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-gradient-to-b from-[#FF8533] to-[#EA580C] text-white shadow-[0_10px_20px_-4px_rgba(249,115,22,0.65)] ring-[3px] ring-[#FBF9F4] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F97316] cursor-pointer"
          >
            <Plus className="h-6 w-6 stroke-[2.75]" aria-hidden="true" />
          </button>
          <span className="mt-0.5 text-[10.5px] font-bold text-[#FDBA74] whitespace-nowrap">
            PR Baru
          </span>
        </div>

        <button
          type="button"
          onClick={onSelectCoins}
          aria-current={activeTab === 'coins' ? 'page' : undefined}
          className={`${itemBase} ${
            activeTab === 'coins'
              ? 'bg-[#F97316]/20 text-[#FED7AA]'
              : 'text-[#FDBA74]/90 hover:text-[#FED7AA]'
          }`}
        >
          <Coins className="h-5 w-5" aria-hidden="true" />
          <span className="tabular-nums">{coins} Koin</span>
          {activeTab === 'coins' && (
            <span className="absolute bottom-0.5 h-0.5 w-4 rounded-full bg-[#FB923C]" aria-hidden="true" />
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
          <UserRound className="h-5 w-5" aria-hidden="true" />
          <span>Profil</span>
          {activeTab === 'profile' && (
            <span className="absolute bottom-0.5 h-0.5 w-4 rounded-full bg-[#FB923C]" aria-hidden="true" />
          )}
        </button>
      </div>
    </nav>
  );
};
