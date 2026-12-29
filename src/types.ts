import type { HomeworkTaskType } from './config/coinConfig.ts';

export type EducationStage = 'SMP' | 'SMA' | 'SMK' | 'SD';
export type AuthProvider = 'whatsapp' | 'google' | 'email' | 'demo';
export type GuardianConsentStatus = 'approved' | 'pending' | 'self_teen';

export interface UserProfile {
  id?: string;
  bantuprId: string; // e.g., PRP-100001 / BPR-100001
  phone: string;
  email?: string;
  name: string;
  avatarUrl?: string;
  authProvider?: AuthProvider;
  role?: 'student' | 'superadmin';
  educationStage: EducationStage | '';
  educationGrade: string;
  smkMajor?: string;
  preferredSubjects?: string[];
  guardianStatus?: GuardianConsentStatus;
  guardianEmailOrPhone?: string;
  /** Total saldo koin = bonusCoins + paidCoins */
  coins: number;
  /** Saldo bonus pendaftaran / reward harian */
  bonusCoins: number;
  /** Saldo koin berbayar (pembelian paket) */
  paidCoins: number;
  /** Batas pemakaian koin harian per akun */
  dailyCoinLimit: number;
  /** Pemakaian koin hari ini */
  dailyCoinsUsed: number;
  isVip: boolean;
  vipExpiresAt: string | null;
  totalSolved: number;
  createdAt: string;
}

export interface CoinTransaction {
  id: string;
  userId: string;
  requestId: string;
  type: 'RESERVE' | 'DEBIT' | 'REFUND' | 'BONUS' | 'TOPUP_DEMO' | 'TRANSFER';
  taskType?: HomeworkTaskType;
  amount: number;
  bonusDelta: number;
  paidDelta: number;
  balanceAfter: number;
  status: 'RESERVED' | 'SETTLED' | 'REFUNDED';
  description: string;
  isDemoTransaction?: boolean;
  createdAt: string;
}

export interface CoinTransferItem {
  id: string;
  senderBantuprId: string;
  senderName: string;
  recipientBantuprId: string;
  recipientName: string;
  amount: number;
  note: string;
  createdAt: string;
}

export interface AgentNode {
  id: string;
  name: string;
  provider?: 'gemini' | 'groq' | 'openrouter' | 'demo';
  envSlot: 'PRIMARY_KEY' | 'BACKUP_KEY_1' | 'BACKUP_KEY_2' | 'BACKUP_KEY_3';
  model: 'gemini-flash-latest' | 'gemini-3.8-flash' | 'gemini-3.1-flash-lite';
  priority: number;
  status: 'ACTIVE' | 'STANDBY' | 'QUOTA_EXHAUSTED' | 'DISABLED';
  tokensUsed: number;
  tokenLimit: number;
  totalRequests: number;
  lastUsedAt: string | null;
  lastError: string | null;
}

export interface AgentFailoverLog {
  id: string;
  timestamp: string;
  fromAgentName: string;
  toAgentName: string;
  reason: string;
}

export interface ProviderUsageLog {
  id: string;
  requestId: string;
  userId: string;
  provider: string;
  model: string;
  taskType: HomeworkTaskType;
  routeReason: string;
  verifierCalled: boolean;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostIdr: number;
  isDemoMode: boolean;
  status: 'SUCCESS' | 'FALLBACK' | 'FAILED_REFUNDED';
  createdAt: string;
}

export interface SolutionStep {
  stepNumber: number;
  title: string;
  explanation: string;
}

export interface SimilarPracticeItem {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface AISolutionResult {
  subject: string;
  detectedQuestion: string;
  ocrConfidence?: 'HIGH' | 'MEDIUM' | 'LOW';
  ocrUncertaintyNote?: string;
  shortAnswer: string;
  conceptSummary?: string;
  formulasUsed: string[];
  steps: SolutionStep[];
  tutorTip: string;
  similarPractice?: SimilarPracticeItem[];
  isDemoMode?: boolean;
  routeModelUsed?: string;
  verifierChecked?: boolean;
  disclaimer?: string;
}

export interface SolvedHistoryItem {
  id: string;
  requestId?: string;
  createdAt: string;
  educationGrade: string;
  smkMajor?: string;
  taskType?: HomeworkTaskType;
  croppedImageDataUrl?: string;
  result: AISolutionResult;
  coinsDeducted?: number;
  remainingCoins?: number;
  agentUsedName?: string;
  isDemoMode?: boolean;
  reported?: boolean;
  reportReason?: string;
  followUps?: Array<{ question: string; answer: string }>;
}

export interface PaymentInvoice {
  reference: string;
  userId?: string;
  phone?: string;
  packageId: string;
  packageName: string;
  amount: number;
  paymentMethod: string;
  paymentCode: string;
  status: 'UNPAID' | 'PAID' | 'EXPIRED';
  coinsAdded: number;
  vipDays: number;
  isDemoSimulation?: boolean;
  createdAt: string;
  paidAt?: string;
}

export interface MonetagConfig {
  enabled: boolean;
  metaVerification: string;
  rewardedZoneId: string;
  bannerZoneId: string;
  vignetteZoneId: string;
  directLinkUrl: string;
  customScriptHtml: string;
  adServerDomain: string;
}

export interface TestCaseResult {
  id: string;
  name: string;
  category: string;
  passed: boolean;
  detail: string;
}

export interface SubjectItem {
  id: string;
  name: string;
  subtitle: string;
  sampleText: string;
  stages: EducationStage[];
}

export const SMK_MAJORS: string[] = [
  'Teknik Komputer & Jaringan (TKJ)',
  'Rekayasa Perangkat Lunak (RPL / PPLG)',
  'Akuntansi & Keuangan Lembaga (AKL)',
  'Bisnis Daring & Pemasaran (BDP)',
  'Teknik Kendaraan Ringan / Otomotif (TKRO)',
  'Desain Komunikasi Visual (DKV)',
  'Perhotelan & Pariwisata',
  'Jurusan SMK Lainnya',
];

export const SUBJECT_LIST: SubjectItem[] = [
  {
    id: 'matematika',
    name: 'Matematika',
    subtitle: 'Aljabar, Fungsi, Geometri, Trigonometri & Statistika',
    sampleText:
      'Diketahui persamaan kuadrat 2x² - 7x + 3 = 0 memiliki akar-akar x₁ dan x₂. Tentukan nilai x₁, x₂, serta nilai dari (x₁² + x₂²)!',
    stages: ['SMP', 'SMA', 'SMK', 'SD'],
  },
  {
    id: 'fisika',
    name: 'Fisika & IPA',
    subtitle: 'Mekanika, Listrik, Kalor, Gelombang & Energi',
    sampleText:
      'Sebuah balok bermassa 6 kg terletak di atas bidang datar licin dan ditarik gaya mendatar F = 24 N selama 5 detik dari keadaan diam. Hitung percepatan dan kecepatan akhirnya!',
    stages: ['SMP', 'SMA', 'SMK', 'SD'],
  },
  {
    id: 'kimia',
    name: 'Kimia',
    subtitle: 'Stoikiometri, Larutan, Asam Basa & Ikatan Kimia',
    sampleText:
      'Berapa gram massa NaOH (Mr = 40) yang diperlukan untuk membuat 500 mL larutan NaOH dengan konsentrasi 0,2 M?',
    stages: ['SMA', 'SMK', 'SMP'],
  },
  {
    id: 'biologi',
    name: 'Biologi',
    subtitle: 'Sel, Genetika, Ekosistem, Bioteknologi & Anatomi',
    sampleText:
      'Jelaskan perbedaan utama antara pembelahan sel Mitosis dan Meiosis beserta tempat terjadinya pada makhluk hidup!',
    stages: ['SMP', 'SMA', 'SMK', 'SD'],
  },
  {
    id: 'bindo',
    name: 'Bahasa Indonesia',
    subtitle: 'Teks Eksposisi, Karya Ilmiah, Kerangka Esai & PUEBI',
    sampleText:
      'Buatkan kerangka esai singkat dan struktur utama Teks Eksposisi tentang "Pentingnya Literasi Digital bagi Pelajar Indonesia" beserta contoh kalimat fakta dan opini!',
    stages: ['SMP', 'SMA', 'SMK', 'SD'],
  },
  {
    id: 'bing',
    name: 'Bahasa Inggris',
    subtitle: 'Grammar, Tenses, Analytical Exposition & Reading',
    sampleText:
      'Ubahlah kalimat aktif berikut menjadi kalimat pasif (Passive Voice) dan jelaskan rumusnya: "The vocational students have completed the network installation project."',
    stages: ['SMP', 'SMA', 'SMK', 'SD'],
  },
  {
    id: 'ekonomi',
    name: 'Ekonomi, IPS & Akuntansi',
    subtitle: 'Jurnal Umum, Neraca, Permintaan, Inflasi & Sejarah',
    sampleText:
      'Bengkel Maju membeli peralatan servis Rp15.000.000, dibayar tunai Rp6.000.000 dan sisanya kredit. Bagaimana pencatatan pada persamaan dasar akuntansi dan jurnal umumnya?',
    stages: ['SMP', 'SMA', 'SMK'],
  },
  {
    id: 'smk_produktif',
    name: 'Produktif SMK & Informatika',
    subtitle: 'Jaringan Komputer, Algoritma Pemrograman, Otomotif & Bisnis',
    sampleText:
      'Sebuah laboratorium SMK membutuhkan 50 host dalam satu jaringan lokal dengan IP 192.168.10.0/26. Tentukan subnet mask, jumlah host usable, serta rentang IP host yang valid!',
    stages: ['SMK', 'SMA', 'SMP'],
  },
];

export const EDUCATION_CATALOG: Record<
  EducationStage,
  {
    label: string;
    subtitle: string;
    grades: string[];
  }
> = {
  SMP: {
    label: 'SMP / MTs',
    subtitle: 'Sekolah Menengah Pertama (Kelas 7 – 9)',
    grades: ['SMP Kelas 7', 'SMP Kelas 8', 'SMP Kelas 9'],
  },
  SMA: {
    label: 'SMA / MA',
    subtitle: 'Sekolah Menengah Atas (Kelas 10 – 12)',
    grades: [
      'SMA Kelas 10 (Kurikulum Merdeka)',
      'SMA Kelas 11 - MIPA / Sains',
      'SMA Kelas 11 - IPS / Sosial',
      'SMA Kelas 12 - MIPA / Sains',
      'SMA Kelas 12 - IPS / Sosial',
    ],
  },
  SMK: {
    label: 'SMK / MAK',
    subtitle: 'Sekolah Menengah Kejuruan (Kelas 10 – 12)',
    grades: [
      'SMK Kelas 10 - Kejuruan',
      'SMK Kelas 11 - Kejuruan',
      'SMK Kelas 12 - Kejuruan',
    ],
  },
  SD: {
    label: 'SD / MI',
    subtitle: 'Sekolah Dasar (Kelas 1 – 6)',
    grades: [
      'SD Kelas 4',
      'SD Kelas 5',
      'SD Kelas 6',
      'SD Kelas 1–3',
    ],
  },
};

export interface RuangMuridMateriItem {
  id: string;
  title: string;
  subject: string;
  stage: EducationStage;
  fase: string;
  type: 'Modul Interaktif' | 'Gim Edukasi & Lab Maya' | 'Buku Kurikulum Merdeka';
  summaryPrompt: string;
  cardBg: string;
}

export interface RuangMuridBankSoalItem {
  id: string;
  subject: string;
  stage: EducationStage;
  badge: string; // e.g., "Bank Soal TKA · Fase D", "Literasi & Numerasi ANBK"
  topic: string;
  question: string;
  cardBg: string;
}

/**
 * Referensi Resmi: Rumah Pendidikan — Ruang Murid (https://rumah.pendidikan.go.id/ruang/murid)
 * Mencakup Sumber Belajar Kurikulum Merdeka (Fase A–F) dan Bank Soal TKA / ANBK.
 */
export const RUANG_MURID_SUMBER_BELAJAR: RuangMuridMateriItem[] = [
  {
    id: 'rm-mat-fased',
    title: 'Persamaan Linear & Aljabar Kontekstual',
    subject: 'Matematika',
    stage: 'SMP',
    fase: 'Fase D (SMP Kelas 7–9)',
    type: 'Modul Interaktif',
    summaryPrompt:
      'Buatkan rangkuman visual dan contoh soal kontekstual Kurikulum Merdeka Fase D (SMP) tentang Persamaan Linear Satu Variabel beserta latihan pemecahan masalahnya!',
    cardBg: 'bg-[#DCEAF2]',
  },
  {
    id: 'rm-ipa-fased',
    title: 'Zat, Wujud Zat & Perubahan Energi',
    subject: 'Fisika & IPA',
    stage: 'SMP',
    fase: 'Fase D (SMP Kelas 7–9)',
    type: 'Gim Edukasi & Lab Maya',
    summaryPrompt:
      'Jelaskan konsep Perubahan Wujud Zat dan Kalor (Kurikulum Merdeka Fase D SMP) secara bertahap disertai contoh eksperimen sederhana dan 2 soal latihan!',
    cardBg: 'bg-[#EFE3FA]',
  },
  {
    id: 'rm-mat-fasef',
    title: 'Identitas & Fungsi Trigonometri',
    subject: 'Matematika',
    stage: 'SMA',
    fase: 'Fase F (SMA Kelas 11–12)',
    type: 'Buku Kurikulum Merdeka',
    summaryPrompt:
      'Buatkan ringkasan rumus inti Identitas Trigonometri (sin²θ + cos²θ = 1) untuk SMA Fase F disertai contoh pembuktian langkah demi langkah!',
    cardBg: 'bg-[#FCEEE2]',
  },
  {
    id: 'rm-smk-produktif',
    title: 'Jaringan Komputer, Subnetting & VLAN 802.1Q',
    subject: 'Produktif SMK & Informatika',
    stage: 'SMK',
    fase: 'Fase F (SMK Kejuruan)',
    type: 'Modul Interaktif',
    summaryPrompt:
      'Jelaskan cara kerja VLAN 802.1Q dan perhitungan Subnetting IPv4 /26 untuk siswa SMK Teknik Komputer & Jaringan beserta contoh soalnya!',
    cardBg: 'bg-[#DFEFF2]',
  },
];

export const RUANG_MURID_BANK_SOAL: RuangMuridBankSoalItem[] = [
  {
    id: 'bs-numerasi-smp',
    subject: 'Matematika',
    stage: 'SMP',
    badge: 'Bank Soal Ruang Murid · Numerasi SMP (Fase D)',
    topic: 'Persamaan Linear & Penalaran Numerasi',
    question:
      'Toko Koperasi Sekolah menjual paket alat tulis: harga 3 buku tulis dan 2 pensil adalah Rp19.000, sedangkan 2 buku tulis dan 1 pensil adalah Rp12.000. Berapakah harga 1 buku tulis dan 1 pensil?',
    cardBg: 'bg-[#DCEAF2]',
  },
  {
    id: 'bs-sains-sma',
    subject: 'Biologi',
    stage: 'SMA',
    badge: 'Bank Soal Ruang Murid · TKA Sains SMA (Fase E/F)',
    topic: 'Metabolisme Sel & Kerja Enzim',
    question:
      'Pada percobaan enzim katalase menggunakan ekstrak hati dan H₂O₂, gelembung gas O₂ paling banyak muncul pada suhu 37°C dan pH 7. Mengapa aktivitas enzim menurun drastis saat dipanaskan hingga 60°C?',
    cardBg: 'bg-[#EFE3FA]',
  },
  {
    id: 'bs-fisika-sma',
    subject: 'Fisika & IPA',
    stage: 'SMA',
    badge: 'Bank Soal Ruang Murid · TKA Fisika (Fase E/F)',
    topic: 'Hukum II Newton & Usaha-Energi',
    question:
      'Sebuah kereta dorong bermassa 5 kg didorong dengan gaya mendatar 30 N di atas lantai licin dari keadaan diam. Tentukan percepatan kereta dan kecepatannya setelah bergerak 4 detik!',
    cardBg: 'bg-[#DCEAF2]',
  },
  {
    id: 'bs-smk-tjkt',
    subject: 'Produktif SMK & Informatika',
    stage: 'SMK',
    badge: 'Bank Soal Ruang Murid · Uji Kompetensi SMK (Fase F)',
    topic: 'Administrasi Infrastruktur Jaringan & Subnetting',
    question:
      'Sebuah lab komputer SMK membutuhkan jaringan lokal dengan IP 192.168.10.0/26. Berapakah subnet mask desimalnya, jumlah host valid yang dapat digunakan, dan rentang IP host pertama hingga terakhir?',
    cardBg: 'bg-[#EFE3FA]',
  },
  {
    id: 'bs-literasi-bindo',
    subject: 'Bahasa Indonesia',
    stage: 'SMP',
    badge: 'Bank Soal Ruang Murid · Literasi Membaca (ANBK)',
    topic: 'Menemukan Ide Pokok & Fakta dalam Teks Eksposisi',
    question:
      'Jelaskan cara membedakan kalimat Fakta dan kalimat Opini di dalam teks eksposisi, lalu berikan masing-masing 1 contoh kalimat bertema "Lingkungan Sekolah Hijau"!',
    cardBg: 'bg-[#DCEAF2]',
  },
];

