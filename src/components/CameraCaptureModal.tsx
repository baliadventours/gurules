import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Upload, X } from 'lucide-react';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

export function compressImageToDataUrl(
  source: HTMLVideoElement | HTMLImageElement,
  maxDimension = 1280,
  quality = 0.85
): string {
  const srcWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  if (!srcWidth || !srcHeight) {
    throw new Error('Kameranya masih siap-siap nih. Coba sebentar lagi ya!');
  }

  let targetW = srcWidth;
  let targetH = srcHeight;
  if (Math.max(srcWidth, srcHeight) > maxDimension) {
    const ratio = maxDimension / Math.max(srcWidth, srcHeight);
    targetW = Math.round(srcWidth * ratio);
    targetH = Math.round(srcHeight * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser belum dukung pemrosesan gambar.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

export function readAndCompressFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Pilih file foto JPG, PNG, atau WebP ya!'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Fotonya kegedean nih. Maksimal 10 MB ya!'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File ini bukan gambar yang valid.'));
      img.onload = () => {
        try {
          resolve(compressImageToDataUrl(img, 1280, 0.85));
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onClose,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [ready, setReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setReady(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      return;
    }

    let cancelled = false;
    setErrorMsg(null);
    setReady(false);

    async function openCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setErrorMsg('Kamera langsung belum kebuka di browser ini. Pakai tombol kamera / galeri HP di bawah aja ya!');
        }
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          setErrorMsg('Izin kameranya belum nyala nih. Izinin dulu di browser, atau langsung jepret lewat kamera HP di bawah!');
        }
      }
    }

    openCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, facingMode]);

  if (!isOpen) return null;

  const handleSnap = () => {
    if (!videoRef.current || !ready) return;
    try {
      const dataUrl = compressImageToDataUrl(videoRef.current, 1280, 0.85);
      stopStream();
      onCapture(dataUrl);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal ambil foto.');
    }
  };

  const handleFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndCompressFile(file);
      stopStream();
      onCapture(dataUrl);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses foto.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Foto soal dengan kamera"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-[28px] bg-white shadow-2xl ring-1 ring-[#D9E8F7]">
        <div className="flex items-center justify-between border-b border-[#E6EFFA] px-5 py-4">
          <h2 className="font-display text-xl font-bold text-[#17253B]">
            Jepret Soal Kamu
          </h2>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[#526581] hover:bg-[#EAF3FF]"
            aria-label="Tutup kamera"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative aspect-[4/3] w-full bg-[#17253B]">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${errorMsg ? 'hidden' : 'block'}`}
          />
          {!ready && !errorMsg && (
            <div className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-white/85">
              Lagi nyalain kamera...
            </div>
          )}
          {errorMsg && (
            <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center text-sm text-white/90">
              <p className="max-w-xs leading-relaxed">{errorMsg}</p>
              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="playful-press inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8]"
              >
                <Upload className="h-4 w-4" />
                Buka Kamera / Galeri HP
              </button>
            </div>
          )}
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={handleFallbackFile}
          />
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            className="playful-press inline-flex min-h-[44px] items-center gap-2 rounded-2xl border-2 border-[#D9E8F7] px-4 py-2 text-sm font-bold text-[#334155] hover:bg-[#F4F9FF] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-4 w-4" />
            Balik kamera
          </button>

          <button
            type="button"
            onClick={handleSnap}
            disabled={!ready}
            className="playful-press inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#2563EB] px-6 py-2.5 font-display text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Camera className="h-4 w-4" />
            Ambil Foto
          </button>
        </div>
      </div>
    </div>
  );
};
