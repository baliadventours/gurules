import React, { useState } from 'react';
import { Camera } from 'lucide-react';
import { MASCOT_IMAGES } from './MascotAssets.ts';

interface CameraPermissionSheetProps {
  isOpen: boolean;
  onAllow: () => void;
  onDismiss: () => void;
}

export const CameraPermissionSheet: React.FC<CameraPermissionSheetProps> = ({
  isOpen,
  onAllow,
  onDismiss,
}) => {
  const [imgBroken, setImgBroken] = useState(false);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bolo-camera-canvas text-white animate-calm-enter"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-perm-title"
    >
      {/* Top thin decorative progress indicator */}
      <div className="mx-auto w-full max-w-md px-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <h2
          id="camera-perm-title"
          className="font-chat-display text-[2rem] leading-[1.12] font-medium tracking-tight text-white sm:text-[2.35rem]"
        >
          Boleh pakai kamera saat kamu mau foto PR?
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-[#FFEDD5]/90">
          Hanya aktif saat kamu tekan tombol kamera. Tidak pernah sebelum atau sesudahnya.
        </p>
      </div>

      {/* Centered mascot pointing at its glowing bulb */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-6">
        {imgBroken ? (
          <div className="flex h-44 w-44 items-center justify-center rounded-full bg-white/15">
            <Camera className="h-16 w-16 text-white" aria-hidden="true" />
          </div>
        ) : (
          <img
            src={MASCOT_IMAGES.cameraTip}
            alt="Maskot Guru Les memegang kamera untuk memfoto PR"
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="animate-mascot-breathe max-h-[46dvh] w-auto max-w-[300px] object-contain select-none mascot-shadow-hero"
          />
        )}
      </div>

      {/* Clean Bolo-style stacked decision buttons */}
      <div className="mx-auto w-full max-w-md space-y-2.5 px-6 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={onAllow}
          className="playful-press flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[#1C1612] px-6 text-[15px] font-bold text-white shadow-[0_12px_28px_-10px_rgba(28,22,18,0.5)] hover:bg-[#2B221C] cursor-pointer"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          <span>Ya, buka kamera</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="playful-press flex min-h-[52px] w-full items-center justify-center rounded-full bg-white px-6 text-[15px] font-bold text-[#1C1612] shadow-sm hover:bg-[#FFF7ED] cursor-pointer"
        >
          Nanti dulu
        </button>
      </div>
    </div>
  );
};
