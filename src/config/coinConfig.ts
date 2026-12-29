/**
 * PR PINTAR — CENTRALIZED COIN & PRICING CONFIGURATION
 * Sesuai dengan PR_PINTAR_PRODUCT_MEMORY.md Bagian 7 & 15:
 * Semua angka di bawah adalah konfigurasi awal terpusat untuk diuji (eksperimen),
 * bukan nilai yang tersebar di banyak komponen.
 */

export type HomeworkTaskType =
  | 'text_simple'
  | 'photo_question'
  | 'deep_explanation'
  | 'chapter_summary'
  | 'essay_outline'
  | 'document_analysis'
  | 'practice_pack';

export interface FeatureCostItem {
  taskType: HomeworkTaskType;
  label: string;
  shortLabel: string;
  coins: number;
  description: string;
  recommendedModelTier: 'fast_economical' | 'vision_accurate' | 'strong_reasoning';
  requiresVerifier: boolean;
}

export const COIN_CONFIG = {
  /** Bonus pendaftaran awal pengguna baru (Konfigurasi awal: 50 koin) */
  INITIAL_BONUS_COINS: 50,

  /** Bonus latihan/rewarded harian terbatas */
  REWARD_AD_BONUS_COINS: 5,

  /** Membuka kembali jawaban tersimpan di Riwayat selalu 0 koin */
  SAVED_HISTORY_OPEN_COST: 0,

  /** Batas pemakaian koin harian default per akun untuk proteksi biaya & anak */
  DEFAULT_DAILY_COIN_LIMIT: 150,

  /** Batas ukuran unggah foto soal (5 MB) */
  MAX_UPLOAD_BYTES: 5 * 1024 * 1024,

  /** Tipe MIME gambar yang diizinkan */
  ALLOWED_IMAGE_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
} as const;

export const FEATURE_COIN_COSTS: Record<HomeworkTaskType, FeatureCostItem> = {
  text_simple: {
    taskType: 'text_simple',
    label: 'Pertanyaan Teks Sederhana',
    shortLabel: 'Tanya AI Tutor (Teks)',
    coins: 3,
    description: 'Tanya soal konsep, definisi, atau matematika dasar melalui ketikan teks.',
    recommendedModelTier: 'fast_economical',
    requiresVerifier: false,
  },
  photo_question: {
    taskType: 'photo_question',
    label: 'Foto Satu Soal',
    shortLabel: 'Foto Soal PR',
    coins: 5,
    description: 'Unggah atau foto 1 soal dari buku/catatan beserta konfirmasi bacaan OCR.',
    recommendedModelTier: 'vision_accurate',
    requiresVerifier: false,
  },
  deep_explanation: {
    taskType: 'deep_explanation',
    label: 'Penjelasan Mendalam & Verifikasi',
    shortLabel: 'Penjelasan Mendalam',
    coins: 8,
    description: 'Pembahasan soal kompleks dengan pemeriksaan rumus & verifikasi langkah.',
    recommendedModelTier: 'strong_reasoning',
    requiresVerifier: true,
  },
  chapter_summary: {
    taskType: 'chapter_summary',
    label: 'Rangkuman Satu Bab',
    shortLabel: 'Rangkuman Bab',
    coins: 10,
    description: 'Ringkasan poin penting satu bab materi sekolah untuk persiapan ulangan.',
    recommendedModelTier: 'fast_economical',
    requiresVerifier: false,
  },
  essay_outline: {
    taskType: 'essay_outline',
    label: 'Kerangka Esai & Tugas Tulis',
    shortLabel: 'Kerangka Esai',
    coins: 10,
    description: 'Panduan ide pokok, struktur paragraf, dan poin argumen agar kamu menulis mandiri.',
    recommendedModelTier: 'fast_economical',
    requiresVerifier: false,
  },
  document_analysis: {
    taskType: 'document_analysis',
    label: 'Analisis Dokumen / Lembar Kerja',
    shortLabel: 'Analisis Dokumen',
    coins: 15,
    description: 'Bedah materi panjang atau gambar lembar tugas multi-bagian.',
    recommendedModelTier: 'strong_reasoning',
    requiresVerifier: true,
  },
  practice_pack: {
    taskType: 'practice_pack',
    label: 'Paket Latihan & Kuis Pemahaman',
    shortLabel: 'Latihan Soal Serupa',
    coins: 10,
    description: 'Kumpulan latihan soal bertahap dengan kunci dan pembahasan konsep.',
    recommendedModelTier: 'fast_economical',
    requiresVerifier: false,
  },
};

export interface ExperimentalCoinPackage {
  id: string;
  name: string;
  amountIdr: number;
  priceFormatted: string;
  coins: number;
  vipDays: number;
  category: 'coin_pack' | 'subscription';
  badge: string;
  description: string;
}

/**
 * Paket koin & langganan kuota awal untuk eksperimen (PR_PINTAR_PRODUCT_MEMORY.md Bagian 7)
 * Catatan: Tidak menjanjikan pemakaian AI tanpa batas; menggunakan kuota koin yang jelas.
 */
export const EXPERIMENTAL_PACKAGES: ExperimentalCoinPackage[] = [
  {
    id: 'pack_40',
    name: 'Paket Hemat 40 Koin',
    amountIdr: 5000,
    priceFormatted: 'Rp5.000',
    coins: 40,
    vipDays: 0,
    category: 'coin_pack',
    badge: 'Uji Coba',
    description: 'Cukup untuk ~13 tanya teks (3 koin) atau 8 foto soal (5 koin). Saldo berbayar aktif selamanya.',
  },
  {
    id: 'pack_100',
    name: 'Paket Pelajar 100 Koin',
    amountIdr: 10000,
    priceFormatted: 'Rp10.000',
    coins: 100,
    vipDays: 0,
    category: 'coin_pack',
    badge: 'Populer',
    description: 'Cukup untuk ~20 foto soal atau 10 rangkuman bab. Cocok untuk PR mingguan.',
  },
  {
    id: 'pack_220',
    name: 'Paket Semester 220 Koin',
    amountIdr: 20000,
    priceFormatted: 'Rp20.000',
    coins: 220,
    vipDays: 0,
    category: 'coin_pack',
    badge: 'Hemat 10%',
    description: 'Termasuk 20 koin ekstra untuk persiapan PTS/PAS dan latihan soal.',
  },
  {
    id: 'pack_400',
    name: 'Paket Intensif 400 Koin',
    amountIdr: 35000,
    priceFormatted: 'Rp35.000',
    coins: 400,
    vipDays: 0,
    category: 'coin_pack',
    badge: 'Hemat 15%',
    description: 'Pilihan hemat untuk latihan ujian intensif SMP, SMA, dan SMK.',
  },
  {
    id: 'sub_student_monthly',
    name: 'Langganan Pelajar Bulanan (Kuota 500 Koin)',
    amountIdr: 29000,
    priceFormatted: 'Rp29.000 / bulan',
    coins: 500,
    vipDays: 30,
    category: 'subscription',
    badge: 'Kuota Bulanan',
    description: 'Kuota wajar 500 Koin/bulan + bebas banner promosi selama 30 hari.',
  },
  {
    id: 'sub_family_monthly',
    name: 'Paket Keluarga & Kontrol Wali (Kuota 1.200 Koin)',
    amountIdr: 59000,
    priceFormatted: 'Rp59.000 / bulan',
    coins: 1200,
    vipDays: 30,
    category: 'subscription',
    badge: 'Keluarga',
    description: 'Kuota 1.200 Koin/bulan untuk adik-kakak disertai laporan & batas harian wali.',
  },
];
