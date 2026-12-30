import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Upload, X } from 'lucide-react';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

const MAX_TARGET_DATA_URL_CHARS = 320_000; // ~240 KB binary image (sharp OCR + fast upload)

function renderCanvasToJpeg(
  source: HTMLVideoElement | HTMLImageElement | ImageBitmap,
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
  quality: number
): string {
  let targetW = srcWidth;
  let targetH = srcHeight;
  if (Math.max(srcWidth, srcHeight) > maxDimension) {
    const ratio = maxDimension / Math.max(srcWidth, srcHeight);
    targetW = Math.max(1, Math.round(srcWidth * ratio));
    targetH = Math.max(1, Math.round(srcHeight * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser belum dukung pemrosesan gambar.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  // Mild contrast boost helps math signs (-, +, ²) stand out on paper & screen photos
  if ('filter' in ctx) {
    ctx.filter = 'contrast(1.1) brightness(1.02)';
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

export function compressImageToDataUrl(
  source: HTMLVideoElement | HTMLImageElement | ImageBitmap,
  maxDimension = 1152,
  initialQuality = 0.84
): string {
  const srcWidth =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcHeight =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

  if (!srcWidth || !srcHeight) {
    throw new Error('Kameranya masih siap-siap nih. Coba sebentar lagi ya!');
  }

  // Adaptive compression keeps exponents & signs crisp while staying lightweight (~90-240 KB)
  const attempts: Array<{ dim: number; q: number }> = [
    { dim: maxDimension, q: initialQuality },
    { dim: maxDimension, q: 0.74 },
    { dim: Math.min(maxDimension, 960), q: 0.68 },
    { dim: 840, q: 0.62 },
  ];

  let result = '';
  for (const { dim, q } of attempts) {
    result = renderCanvasToJpeg(source, srcWidth, srcHeight, dim, q);
    if (result.length <= MAX_TARGET_DATA_URL_CHARS) {
      return result;
    }
  }
  return result;
}

export async function readAndCompressFile(file: File): Promise<string> {
  const isImageByType = !file.type || file.type.startsWith('image/');
  const isImageByName = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || '');
  if (!isImageByType && !isImageByName) {
    throw new Error('Pilih file foto gambar (JPG, PNG, atau WebP) ya!');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Fotonya kegedean nih. Maksimal 15 MB ya!');
  }

  // Fast native decode path (handles EXIF orientation & large mobile photos smoothly)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        return compressImageToDataUrl(bitmap, 1152, 0.84);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTMLImageElement fallback
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Format foto ini belum terbaca browser. Coba screenshot atau pakai JPG/PNG ya!'));
    };
    img.onload = () => {
      try {
        const compressed = compressImageToDataUrl(img, 1152, 0.84);
        URL.revokeObjectURL(objectUrl);
        resolve(compressed);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.src = objectUrl;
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
      const dataUrl = compressImageToDataUrl(videoRef.current, 1152, 0.84);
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
      <div className="w-full max-w-lg overflow-hidden rounded-[28px] bg-white shadow-2xl ring-1 ring-[#F3DFC8]">
        <div className="flex items-center justify-between border-b border-[#F6E6D4] px-5 py-4">
          <h2 className="font-display text-xl font-bold text-[#17253B]">
            Jepret Soal Kamu
          </h2>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[#6B5A4D] hover:bg-[#FFF0E0]"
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
                className="playful-press inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[#F97316] px-5 py-2.5 font-display text-sm font-bold text-white hover:bg-[#EA580C]"
              >
                <Upload className="h-4 w-4" />
                Buka Kamera / Galeri HP
              </button>
            </div>
          )}
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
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
            className="playful-press inline-flex min-h-[44px] items-center gap-2 rounded-2xl border-2 border-[#F3DFC8] px-4 py-2 text-sm font-bold text-[#334155] hover:bg-[#FFF7ED] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-4 w-4" />
            Balik kamera
          </button>

          <button
            type="button"
            onClick={handleSnap}
            disabled={!ready}
            className="playful-press inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#F97316] px-6 py-2.5 font-display text-sm font-bold text-white hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Camera className="h-4 w-4" />
            Ambil Foto
          </button>
        </div>
      </div>
    </div>
  );
};
