import React, { useState, useRef, useEffect, useCallback } from 'react';
import { SubjectItem, SUBJECT_LIST } from '../types';
import {
  COIN_CONFIG,
  FEATURE_COIN_COSTS,
  HomeworkTaskType,
} from '../config/coinConfig';
import {
  Camera,
  Sparkles,
  RotateCcw,
  ArrowLeft,
  Type as TypeIcon,
  BookOpen,
  AlertTriangle,
  Send,
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  Languages,
  TrendingUp,
  Cpu,
  X,
  Image as ImageIcon,
  Scan,
} from 'lucide-react';

export type StudioInputMode = 'camera_scan' | 'text_input' | 'homework_aid';

interface ScannerCropToolProps {
  selectedSubject: SubjectItem;
  onSelectSubject: (subj: SubjectItem) => void;
  initialMode?: StudioInputMode;
  initialTaskType?: HomeworkTaskType;
  educationGrade: string;
  coins: number;
  bonusCoins: number;
  paidCoins: number;
  isVip: boolean;
  isSolving: boolean;
  onBackToDashboard: () => void;
  onSubmitQuestion: (payload: {
    taskType: HomeworkTaskType;
    croppedDataUrl?: string;
    mimeType?: string;
    textQuestion?: string;
    subject: string;
    additionalContext: string;
    forceDemoMode?: boolean;
    simulateProviderFailure?: boolean;
  }) => void;
  onOutOfCoinsTrigger: () => void;
}

const SAMPLE_QUESTIONS: {
  id: string;
  label: string;
  subject: string;
  taskType: HomeworkTaskType;
  questionText: string;
  formulaTop: string;
  formulaMiddleTitle: string;
  formulaMiddle: string;
  formulaBottomTitle: string;
  formulaBottom: string;
  svgLines: string[];
}[] = [
  {
    id: 'rm-fased-numerasi',
    label: 'Aljabar SMP',
    subject: 'Matematika',
    taskType: 'photo_question',
    questionText:
      'Diketahui persamaan linear 3(2x - 4) = 2(x + 6). Tentukan nilai x dan jelaskan langkahnya!',
    formulaTop: '3(2x − 4) = 2(x + 6)',
    formulaMiddleTitle: 'Jabarkan kedua ruas:',
    formulaMiddle: '6x − 12 = 2x + 12  ⇒  4x = 24',
    formulaBottomTitle: 'Penyelesaian:',
    formulaBottom: 'x = 24 / 4 = 6',
    svgLines: [
      'SOAL MATEMATIKA SMP',
      'Persamaan Linear Satu Variabel:',
      '3(2x - 4) = 2(x + 6)',
      'Tentukan nilai x beserta langkahnya!',
    ],
  },
  {
    id: 'rm-fasef-trigonometri',
    label: 'Trigonometri SMA',
    subject: 'Matematika',
    taskType: 'deep_explanation',
    questionText:
      'Buktikan identitas trigonometri sin θ / (1 + cos θ) + (1 + cos θ) / sin θ = 2 csc θ beserta langkah penjabarannya!',
    formulaTop: 'sin θ / (1 + cos θ) + (1 + cos θ) / sin θ',
    formulaMiddleTitle: 'Samakan penyebut & jabarkan:',
    formulaMiddle: '= [ sin²θ + 1 + 2 cos θ + cos²θ ] / [ sin θ (1 + cos θ) ]',
    formulaBottomTitle: 'Gunakan identitas:',
    formulaBottom: 'sin²θ + cos²θ = 1  ⇒  2 csc θ',
    svgLines: [
      'SOAL MATEMATIKA SMA',
      'Buktikan identitas trigonometri:',
      'sin θ/(1+cos θ) + (1+cos θ)/sin θ = 2 csc θ',
      'Gunakan sin²θ + cos²θ = 1',
    ],
  },
  {
    id: 'rm-fasee-fisika',
    label: 'Fisika Gerak',
    subject: 'Fisika & IPA',
    taskType: 'deep_explanation',
    questionText:
      'Sebuah balok bermassa 5 kg ditarik gaya mendatar 30 N di atas lantai licin. Berapakah percepatan balok dan kecepatannya setelah 4 detik?',
    formulaTop: '∑F = m · a   ⇒   30 N = 5 kg · a',
    formulaMiddleTitle: 'Percepatan gerak (a):',
    formulaMiddle: 'a = F / m = 30 / 5 = 6 m/s²',
    formulaBottomTitle: 'Kecepatan saat t = 4 s:',
    formulaBottom: 'v = v₀ + a · t = 0 + 6(4) = 24 m/s',
    svgLines: [
      'SOAL FISIKA & IPA',
      'Massa balok (m) = 5 kg, Gaya (F) = 30 N',
      'Lantai licin tanpa gesekan.',
      'Hitung percepatan (a) dan v saat t = 4 s!',
    ],
  },
  {
    id: 'rm-smk-produktif',
    label: 'Jaringan SMK',
    subject: 'Produktif SMK & Informatika',
    taskType: 'text_simple',
    questionText:
      'Jelaskan cara menghitung jumlah host aktif pada jaringan IPv4 dengan prefix /26 (255.255.255.192)!',
    formulaTop: 'Subnet Mask: 255.255.255.192 (/26)',
    formulaMiddleTitle: 'Sisa bit host (n):',
    formulaMiddle: 'n = 32 − 26 = 6 bit host  ⇒  2⁶ = 64 IP',
    formulaBottomTitle: 'Rumus Host Aktif:',
    formulaBottom: 'Host = 2ⁿ − 2 = 64 − 2 = 62 Host',
    svgLines: [
      'SOAL PRODUKTIF SMK',
      'Network Prefix: /26 (255.255.255.192)',
      'Berapa jumlah host valid yang dapat dipakai?',
    ],
  },
];

const SUBJECT_PILL_STYLES: Record<
  string,
  { color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  matematika: { color: 'text-rose-600', icon: Calculator },
  fisika: { color: 'text-blue-600', icon: Atom },
  kimia: { color: 'text-amber-600', icon: FlaskConical },
  biologi: { color: 'text-emerald-600', icon: Dna },
  bindo: { color: 'text-orange-600', icon: BookOpen },
  bing: { color: 'text-purple-600', icon: Languages },
  ekonomi: { color: 'text-teal-600', icon: TrendingUp },
  smk_produktif: { color: 'text-indigo-600', icon: Cpu },
};

function createWorksheetDataUrl(lines: string[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#E2F5E6';
  ctx.lineWidth = 1.5;
  for (let y = 42; y < canvas.height; y += 34) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#15803D';
  ctx.font = 'bold 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(lines[0] || 'LEMBAR SOAL PR PINTAR', 34, 60);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  lines.slice(1).forEach((line, idx) => {
    ctx.fillText(line, 34, 112 + idx * 46);
  });

  return canvas.toDataURL('image/jpeg', 0.75);
}

function compressImageDataUrl(
  rawDataUrl: string,
  maxDimension = 1280,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export const ScannerCropTool: React.FC<ScannerCropToolProps> = ({
  selectedSubject,
  onSelectSubject,
  initialMode = 'text_input',
  initialTaskType = 'text_simple',
  coins,
  isVip,
  isSolving,
  onBackToDashboard,
  onSubmitQuestion,
  onOutOfCoinsTrigger,
}) => {
  const [inputMode, setInputMode] = useState<StudioInputMode>(initialMode);
  const [taskType, setTaskType] = useState<HomeworkTaskType>(initialTaskType);

  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [isCustomUserPhoto, setIsCustomUserPhoto] = useState<boolean>(false);
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [cameraActive, setCameraActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [selectedSampleIndex, setSelectedSampleIndex] = useState(0);
  const [textQuestionInput, setTextQuestionInput] = useState('');
  const [additionalContext, setAdditionalContext] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setInputMode(initialMode);
    setTaskType(initialTaskType);
  }, [initialMode, initialTaskType]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    setFileError(null);
    try {
      let mediaStream: MediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      streamRef.current = mediaStream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);
    } catch {
      setFileError(
        'Akses kamera langsung tidak tersedia di browser ini. Silakan pilih atau ambil foto soal dari Galeri/Kamera perangkatmu.'
      );
      fileInputRef.current?.click();
    }
  };

  const captureCameraFrame = () => {
    if (cameraActive && videoRef.current) {
      const video = videoRef.current;
      const rawW = video.videoWidth || 1280;
      const rawH = video.videoHeight || 720;
      const scale = Math.min(1, 1280 / Math.max(rawW, rawH));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(rawW * scale);
      canvas.height = Math.round(rawH * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setSourceImage(dataUrl);
        setIsCustomUserPhoto(true);
        setImageMimeType('image/jpeg');
        setAdditionalContext('');
        stopCamera();
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      !COIN_CONFIG.ALLOWED_IMAGE_MIME_TYPES.includes(
        file.type as (typeof COIN_CONFIG.ALLOWED_IMAGE_MIME_TYPES)[number]
      )
    ) {
      setFileError(
        `Format file tidak didukung. Gunakan foto JPG, PNG, atau WEBP.`
      );
      return;
    }

    const maxBytes = COIN_CONFIG.MAX_UPLOAD_BYTES;
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    if (file.size > maxBytes) {
      setFileError(`Ukuran foto terlalu besar. Maksimal ${maxMb} MB.`);
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        stopCamera();
        const compressed = await compressImageDataUrl(reader.result, 1280, 0.85);
        setSourceImage(compressed);
        setIsCustomUserPhoto(true);
        setImageMimeType('image/jpeg');
        setAdditionalContext('');
        setInputMode('camera_scan');
        setTaskType('photo_question');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const activeCostInfo = FEATURE_COIN_COSTS[taskType] || FEATURE_COIN_COSTS.text_simple;
  const requiredCoins = isVip ? 0 : activeCostInfo.coins;

  const handleModeSwitch = (mode: StudioInputMode) => {
    stopCamera();
    setFileError(null);
    setInputMode(mode);
    if (mode === 'camera_scan') {
      setTaskType('photo_question');
    } else if (mode === 'text_input') {
      setTaskType('text_simple');
    } else {
      setTaskType('chapter_summary');
    }
  };

  const handleSubmitSamplePreset = (idx: number) => {
    if (!isVip && coins < requiredCoins) {
      onOutOfCoinsTrigger();
      return;
    }
    const sample = SAMPLE_QUESTIONS[idx] || SAMPLE_QUESTIONS[0];
    const sampleImg = createWorksheetDataUrl(sample.svgLines);
    onSubmitQuestion({
      taskType: sample.taskType,
      croppedDataUrl: sampleImg,
      mimeType: 'image/jpeg',
      textQuestion: sample.questionText,
      subject: sample.subject,
      additionalContext: '',
    });
  };

  const handleProcessSubmit = () => {
    if (!isVip && coins < requiredCoins) {
      onOutOfCoinsTrigger();
      return;
    }

    if (inputMode === 'camera_scan') {
      if (sourceImage && isCustomUserPhoto) {
        // PENTING: Foto asli dari siswa -> JANGAN kirim teks sample soal!
        // Biarkan AI Vision membaca langsung isi foto yang diunggah siswa.
        onSubmitQuestion({
          taskType: 'photo_question',
          croppedDataUrl: sourceImage,
          mimeType: imageMimeType,
          textQuestion: '',
          subject: selectedSubject.name,
          additionalContext: additionalContext.trim(),
        });
        return;
      }

      // Jika belum ada foto yang diunggah, buka pemilih foto agar tidak salah mengirim contoh soal
      fileInputRef.current?.click();
      return;
    } else {
      if (!textQuestionInput.trim()) return;
      onSubmitQuestion({
        taskType,
        textQuestion: textQuestionInput.trim(),
        subject: selectedSubject.name,
        additionalContext: additionalContext.trim(),
      });
    }
  };

  const isSubmitDisabled =
    isSolving || (inputMode !== 'camera_scan' && !textQuestionInput.trim());

  const activeSample = SAMPLE_QUESTIONS[selectedSampleIndex] || SAMPLE_QUESTIONS[0];

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Simple 3-Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 max-w-sm mx-auto bg-white p-1.5 rounded-full border border-slate-200/80">
        <button
          type="button"
          onClick={() => handleModeSwitch('camera_scan')}
          className={`min-h-[38px] px-3 py-1 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            inputMode === 'camera_scan'
              ? 'study-green-btn'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Foto Soal</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('text_input')}
          className={`min-h-[38px] px-3 py-1 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            inputMode === 'text_input'
              ? 'study-green-btn'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <TypeIcon className="w-3.5 h-3.5" />
          <span>Ketik Soal</span>
        </button>

        <button
          type="button"
          onClick={() => handleModeSwitch('homework_aid')}
          className={`min-h-[38px] px-3 py-1 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            inputMode === 'homework_aid'
              ? 'study-green-btn'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Rangkuman</span>
        </button>
      </div>

      {/* MODE 1: FOTO SOAL */}
      {inputMode === 'camera_scan' ? (
        <div className="rounded-[32px] overflow-hidden border border-slate-200/90 shadow-sm bg-white">
          <div className="p-5 sm:p-6 bg-[#F4F7F5] border-b border-slate-200/70 space-y-4">
            {/* Simple Top Row */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBackToDashboard}
                aria-label="Kembali"
                className="w-10 h-10 rounded-full bg-white border border-slate-200/80 flex items-center justify-center text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="text-center">
                <h2 className="text-base font-extrabold text-slate-950 font-display">
                  Pindai Foto Soal
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedSubject.name} · {isVip ? 'Gratis VIP' : `${requiredCoins} Koin`}
                </p>
              </div>

              <div className="w-10" />
            </div>

            {/* Subject Pills so user can pick the right subject for their photo */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {SUBJECT_LIST.map((subj) => {
                const active = selectedSubject.id === subj.id;
                const style = SUBJECT_PILL_STYLES[subj.id] || SUBJECT_PILL_STYLES.matematika;
                const IconComp = style.icon;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => onSelectSubject(subj)}
                    className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200/80 hover:bg-slate-100'
                    }`}
                  >
                    <IconComp
                      className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : style.color}`}
                    />
                    <span>{subj.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Clean Focus Card */}
            <div className="max-w-md mx-auto rounded-[24px] bg-white border border-slate-200/90 shadow-xs overflow-hidden">
              {cameraActive ? (
                <div className="relative">
                  <video
                    ref={videoRef}
                    className="w-full h-60 object-cover"
                    playsInline
                    muted
                  />
                  <div className="p-2.5 bg-slate-900 text-white text-xs font-semibold flex items-center justify-between">
                    <span>Arahkan jelas ke teks/angka soal PR</span>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-2.5 py-1 rounded-full bg-white/20 text-[11px] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : sourceImage && isCustomUserPhoto ? (
                <div className="p-3.5 bg-white space-y-3">
                  <div className="relative">
                    <img
                      src={sourceImage}
                      alt="Hasil Pindai Soal PR"
                      className="w-full max-h-64 object-contain mx-auto rounded-xl border border-slate-100 bg-slate-50"
                    />
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[10px] font-extrabold shadow-xs">
                      Foto Soal Siap Dipindai AI
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceImage(null);
                        setIsCustomUserPhoto(false);
                        setAdditionalContext('');
                      }}
                      className="absolute top-2.5 right-2.5 px-3 py-1.5 rounded-full bg-white/95 shadow-xs border border-slate-200 text-xs font-bold text-slate-800 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Ganti Foto</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    value={additionalContext}
                    onChange={(e) => setAdditionalContext(e.target.value)}
                    placeholder="Catatan opsional (misal: kerjakan nomor 2 saja)..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/90 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
                  />
                </div>
              ) : (
                <div className="p-6 text-center space-y-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-14 h-14 rounded-2xl bg-[#EAF7DF] border border-[#CBE8B5] flex items-center justify-center text-emerald-800 mx-auto hover:scale-105 transition-transform cursor-pointer"
                  >
                    <Camera className="w-6 h-6" />
                  </button>
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-slate-900">
                      Unggah atau Ambil Foto Soal PR Kamu
                    </p>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      Pilih foto soal dari Galeri atau buka Kamera agar AI membaca soalmu secara akurat.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* 4 Clean Sample Chips (Explicit Demo/Sample Trigger) */}
            {!isCustomUserPhoto && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-bold text-slate-400 text-center">
                  Atau uji coba cepat dengan contoh soal:
                </p>
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {SAMPLE_QUESTIONS.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isSolving}
                      onClick={() => {
                        setSelectedSampleIndex(idx);
                        handleSubmitSamplePreset(idx);
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-bold bg-white text-slate-700 border border-slate-200/80 hover:bg-slate-900 hover:text-white transition-all cursor-pointer disabled:opacity-50"
                    >
                      Contoh: {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {fileError && (
            <div className="mx-5 mt-4 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{fileError}</span>
            </div>
          )}

          {/* Clean 3-Button Action Bar */}
          <div className="p-5 sm:p-6 flex flex-col items-center gap-3">
            <div className="flex items-center justify-center gap-6 sm:gap-8">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-1 text-xs font-bold text-slate-700 cursor-pointer group"
              >
                <span className="w-12 h-12 rounded-full bg-[#F4F5F6] group-hover:bg-slate-200/80 border border-slate-200/80 flex items-center justify-center text-slate-800 transition-colors">
                  <ImageIcon className="w-5 h-5" />
                </span>
                <span>Galeri</span>
              </button>

              <button
                type="button"
                disabled={isSolving}
                onClick={() => {
                  if (cameraActive) {
                    captureCameraFrame();
                  } else if (sourceImage && isCustomUserPhoto) {
                    handleProcessSubmit();
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
                className="min-h-[56px] px-7 rounded-full study-green-btn font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {isSolving
                    ? 'Memindai Soal...'
                    : cameraActive
                    ? 'Ambil Foto'
                    : sourceImage && isCustomUserPhoto
                    ? 'Pindai & Jawab Foto Ini'
                    : 'Pilih Foto Soal'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (cameraActive) {
                    captureCameraFrame();
                  } else {
                    startCamera();
                  }
                }}
                className="flex flex-col items-center gap-1 text-xs font-bold text-slate-700 cursor-pointer group"
              >
                <span className="w-12 h-12 rounded-full bg-[#F4F5F6] group-hover:bg-slate-200/80 border border-slate-200/80 flex items-center justify-center text-slate-800 transition-colors">
                  <Scan className="w-5 h-5" />
                </span>
                <span>Kamera</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* MODE 2 & 3: KETIK SOAL / RANGKUMAN TUGAS */
        <div className="rounded-[32px] bg-white border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="w-10 h-10 rounded-full bg-[#F4F5F6] flex items-center justify-center text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
              aria-label="Kembali ke Beranda"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="text-center">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-950 font-display">
                {inputMode === 'homework_aid' ? 'Rangkuman & Tugas' : 'Tanya Tutor AI'}
              </h2>
              <p className="text-xs text-slate-500">
                {selectedSubject.name} · {isVip ? 'Gratis VIP' : `${requiredCoins} Koin`}
              </p>
            </div>

            <div className="w-10" />
          </div>

          {/* Horizontal Subject Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {SUBJECT_LIST.map((subj) => {
              const active = selectedSubject.id === subj.id;
              const style = SUBJECT_PILL_STYLES[subj.id] || SUBJECT_PILL_STYLES.matematika;
              const IconComp = style.icon;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => onSelectSubject(subj)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-[#F4F5F6] text-slate-700 border-transparent hover:bg-slate-200/70'
                  }`}
                >
                  <IconComp
                    className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : style.color}`}
                  />
                  <span>{subj.name}</span>
                </button>
              );
            })}
          </div>

          {inputMode === 'homework_aid' && (
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'chapter_summary', title: 'Rangkuman Bab' },
                  { id: 'essay_outline', title: 'Kerangka Esai' },
                  { id: 'practice_pack', title: '5 Soal Latihan' },
                ] as { id: HomeworkTaskType; title: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTaskType(item.id)}
                  className={`min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                    taskType === item.id
                      ? 'bg-[#DCE5B7] border-slate-900 text-slate-950'
                      : 'bg-[#F4F5F6] border-transparent text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>
          )}

          {/* Clean Question Input Box */}
          <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/90 p-4 space-y-3 focus-within:bg-white focus-within:border-emerald-500 transition-colors">
            <textarea
              rows={4}
              value={textQuestionInput}
              onChange={(e) => setTextQuestionInput(e.target.value)}
              placeholder={
                inputMode === 'homework_aid'
                  ? 'Tulis topik bab atau materi yang ingin dirangkum...'
                  : 'Ketik soal PR yang ingin dijelaskan langkah demi langkah...'
              }
              className="w-full resize-none bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none leading-relaxed"
            />

            {/* Quick Sample Prompts */}
            <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-200/60 no-scrollbar">
              <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1">
                Contoh:
              </span>
              {SAMPLE_QUESTIONS.map((sq) => (
                <button
                  key={sq.id}
                  type="button"
                  onClick={() => setTextQuestionInput(sq.questionText)}
                  className="px-2.5 py-1 rounded-full bg-white border border-slate-200/80 hover:border-slate-300 text-[11px] font-bold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sq.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitDisabled}
            onClick={handleProcessSubmit}
            className="w-full min-h-[50px] px-5 py-3 rounded-full study-green-btn font-extrabold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.99] cursor-pointer disabled:opacity-45"
          >
            <span>
              {isSolving
                ? 'Sedang Menyiapkan Pembahasan...'
                : `Jelaskan Sekarang (${isVip ? 'Gratis' : `${requiredCoins} Koin`})`}
            </span>
            <Send className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
