import React, { useEffect, useRef, useState } from 'react';
import { Check, Crop, RotateCw, X } from 'lucide-react';

interface ImageCropModalProps {
  isOpen: boolean;
  imageDataUrl: string | null;
  onClose: () => void;
  onApply: (croppedDataUrl: string) => void;
}

interface CropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const MIN_SIZE = 0.14;

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isOpen,
  imageDataUrl,
  onClose,
  onApply,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [workingSrc, setWorkingSrc] = useState<string | null>(imageDataUrl);
  const [crop, setCrop] = useState<CropRect>({ x: 0.06, y: 0.08, w: 0.88, h: 0.84 });
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startRect: CropRect;
  } | null>(null);

  useEffect(() => {
    if (isOpen && imageDataUrl) {
      setWorkingSrc(imageDataUrl);
      setCrop({ x: 0.06, y: 0.08, w: 0.88, h: 0.84 });
    }
  }, [isOpen, imageDataUrl]);

  if (!isOpen || !workingSrc) return null;

  const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...crop },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;

    const bounds = stage.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const dx = (e.clientX - drag.startX) / bounds.width;
    const dy = (e.clientY - drag.startY) / bounds.height;
    const r = drag.startRect;

    if (drag.mode === 'move') {
      const nextX = Math.max(0, Math.min(1 - r.w, r.x + dx));
      const nextY = Math.max(0, Math.min(1 - r.h, r.y + dy));
      setCrop({ x: nextX, y: nextY, w: r.w, h: r.h });
      return;
    }

    let left = r.x;
    let top = r.y;
    let right = r.x + r.w;
    let bottom = r.y + r.h;

    if (drag.mode === 'nw' || drag.mode === 'sw') {
      left = Math.max(0, Math.min(right - MIN_SIZE, r.x + dx));
    }
    if (drag.mode === 'ne' || drag.mode === 'se') {
      right = Math.min(1, Math.max(left + MIN_SIZE, r.x + r.w + dx));
    }
    if (drag.mode === 'nw' || drag.mode === 'ne') {
      top = Math.max(0, Math.min(bottom - MIN_SIZE, r.y + dy));
    }
    if (drag.mode === 'sw' || drag.mode === 'se') {
      bottom = Math.min(1, Math.max(top + MIN_SIZE, r.y + r.h + dy));
    }

    setCrop({ x: left, y: top, w: right - left, h: bottom - top });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleRotate90 = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalHeight;
    canvas.height = img.naturalWidth;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    setWorkingSrc(canvas.toDataURL('image/jpeg', 0.88));
    setCrop({ x: 0.06, y: 0.08, w: 0.88, h: 0.84 });
  };

  const handleApplyCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      onApply(workingSrc);
      onClose();
      return;
    }

    const sx = Math.round(crop.x * img.naturalWidth);
    const sy = Math.round(crop.y * img.naturalHeight);
    const sw = Math.max(32, Math.round(crop.w * img.naturalWidth));
    const sh = Math.max(32, Math.round(crop.h * img.naturalHeight));

    const maxDim = 1152;
    let outW = sw;
    let outH = sh;
    if (Math.max(sw, sh) > maxDim) {
      const ratio = maxDim / Math.max(sw, sh);
      outW = Math.max(1, Math.round(sw * ratio));
      outH = Math.max(1, Math.round(sh * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onApply(workingSrc);
      onClose();
      return;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    if ('filter' in ctx) {
      ctx.filter = 'contrast(1.12) brightness(1.02)';
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    let output = canvas.toDataURL('image/jpeg', 0.86);
    if (output.length > 320_000) {
      output = canvas.toDataURL('image/jpeg', 0.74);
    }
    onApply(output);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Potong area soal"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl ring-1 ring-[#E7E2D8]">
        <div className="flex items-center justify-between border-b border-[#E7E2D8] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Crop className="h-5 w-5 text-[#F97316]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#182233]">
                Potong 1 Soal Saja
              </h2>
              <p className="text-xs text-[#5B6472]">
                Geser kotak oranye pas ke soal yang mau dijawab biar bacaannya super akurat.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemotong foto"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#5B6472] hover:bg-[#F3EFE6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-hidden bg-[#111827] p-4">
          <div
            ref={stageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="relative inline-block max-h-[56dvh] select-none touch-none"
          >
            <img
              ref={imgRef}
              src={workingSrc}
              alt="Foto soal yang akan dipotong"
              draggable={false}
              className="block max-h-[56dvh] max-w-full rounded-lg object-contain"
            />

            {/* Dimmed backdrop outside selection via box-shadow */}
            <div
              onPointerDown={startDrag('move')}
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.56)',
              }}
              className="absolute cursor-move rounded-lg border-2 border-[#FB923C]"
            >
              {/* Subtle rule-of-thirds guides */}
              <div className="pointer-events-none absolute inset-x-0 top-1/3 border-t border-white/25" />
              <div className="pointer-events-none absolute inset-x-0 top-2/3 border-t border-white/25" />

              {/* Four corner handles (large touch targets) */}
              <button
                type="button"
                aria-label="Tarik sudut kiri atas"
                onPointerDown={startDrag('nw')}
                className="absolute -left-3 -top-3 flex h-7 w-7 cursor-nwse-resize items-center justify-center rounded-full bg-[#F97316] shadow ring-2 ring-white"
              />
              <button
                type="button"
                aria-label="Tarik sudut kanan atas"
                onPointerDown={startDrag('ne')}
                className="absolute -right-3 -top-3 flex h-7 w-7 cursor-nesw-resize items-center justify-center rounded-full bg-[#F97316] shadow ring-2 ring-white"
              />
              <button
                type="button"
                aria-label="Tarik sudut kiri bawah"
                onPointerDown={startDrag('sw')}
                className="absolute -bottom-3 -left-3 flex h-7 w-7 cursor-nesw-resize items-center justify-center rounded-full bg-[#F97316] shadow ring-2 ring-white"
              />
              <button
                type="button"
                aria-label="Tarik sudut kanan bawah"
                onPointerDown={startDrag('se')}
                className="absolute -bottom-3 -right-3 flex h-7 w-7 cursor-nwse-resize items-center justify-center rounded-full bg-[#F97316] shadow ring-2 ring-white"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E7E2D8] bg-[#FFFBF7] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRotate90}
              className="playful-press inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-[#F3DFC8] bg-white px-3.5 py-2 text-xs font-bold text-[#182233] hover:border-[#F97316] whitespace-nowrap shrink-0"
            >
              <RotateCw className="h-4 w-4 text-[#5B6472]" />
              Putar
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(workingSrc);
                onClose();
              }}
              className="playful-press inline-flex min-h-[42px] items-center rounded-2xl border border-[#F3DFC8] bg-white px-3.5 py-2 text-xs font-bold text-[#5B6472] hover:text-[#182233] whitespace-nowrap shrink-0"
            >
              Pakai Penuh
            </button>
          </div>

          <button
            type="button"
            onClick={handleApplyCrop}
            className="playful-press inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-[#F97316] px-5 py-2 font-display text-sm font-bold text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0"
          >
            <Check className="h-4 w-4" />
            Potong &amp; Pakai
          </button>
        </div>
      </div>
    </div>
  );
};
