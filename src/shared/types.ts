export type EducationStage = 'SD' | 'SMP' | 'SMA' | 'SMK';

export type HomeworkInputMode = 'camera' | 'upload' | 'text';

export type PaymentMethodId = 'qris' | 'gopay' | 'dana' | 'ovo' | 'va';

export type CoinTransactionType =
  | 'welcome_bonus'
  | 'solve_spend'
  | 'topup'
  | 'refund'
  | 'ad_reward'
  | 'admin_adjust';

export interface SubjectOption {
  id: string;
  name: string;
  shortLabel: string;
  sampleQuestion: string;
}

export interface StudentProfile {
  id: string;
  name: string;
  whatsapp?: string | null;
  gradeRaw: string;
  stage: EducationStage;
  fase: string;
  gradeLabel: string;
  smkMajor?: string;
  subjects: SubjectOption[];
  coins: number;
  freeCoins?: number;
  paidCoins?: number;
  isAdFree?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdRewardStatus {
  rewardCoins: number;
  dailyCap: number;
  claimedToday: number;
  remainingToday: number;
  cooldownSeconds: number;
  nextClaimAt: string | null;
  watchSeconds: number;
  configured: boolean;
}

export interface AdRewardSessionStart {
  sessionId: string;
  rewardCoins: number;
  watchSeconds: number;
  expiresAt: string;
  adUrl: string | null;
  configured: boolean;
}

export interface CoinPackage {
  id: string;
  name: string;
  tagline: string;
  coins: number;
  priceIdr: number;
  bonusLabel?: string;
  featured?: boolean;
}

export interface CoinTransaction {
  id: string;
  studentId: string;
  type: CoinTransactionType;
  amount: number;
  balanceAfter: number;
  description: string;
  packageId?: string | null;
  paymentMethod?: PaymentMethodId | null;
  priceIdr?: number | null;
  isSandbox?: boolean;
  createdAt: string;
}

export type PaymentOrderStatus = 'pending' | 'paid' | 'expired' | 'failed';

export interface PaymentOrder {
  id: string;
  partnerRef: string;
  externalRef?: string | null;
  studentId: string;
  packageId: string;
  packageName: string;
  coins: number;
  amountIdr: number;
  paymentMethod: PaymentMethodId;
  provider: 'binderpay' | 'sandbox' | 'google_play' | 'apple_iap';
  status: PaymentOrderStatus;
  qrString?: string | null;
  vaNumber?: string | null;
  vaBank?: string | null;
  paymentUrl?: string | null;
  isSandbox: boolean;
  expiresAt?: string | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SolutionStep {
  stepNumber: number;
  title: string;
  explanation: string;
}

export interface PracticeQuestion {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export interface HomeworkAnswer {
  detectedQuestion: string;
  subject: string;
  shortAnswer: string;
  conceptSummary: string;
  given?: string[];
  asked?: string;
  formulas: string[];
  steps: SolutionStep[];
  tutorTip: string;
  practice?: PracticeQuestion;
}

export interface FollowUpEntry {
  question: string;
  answer: string;
  createdAt: string;
}

export type QuizLetter = 'A' | 'B' | 'C' | 'D';

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctLetter: QuizLetter;
  explanation: string;
}

export interface QuizAttemptSummary {
  score: number;
  total: number;
  wrongIndexes: number[];
  completedAt: string;
  bonusCoinsAwarded: number;
}

export interface HomeworkQuizState {
  questions: QuizQuestion[];
  bestScore: number;
  totalQuestions: number;
  attemptsCount: number;
  bonusClaimed: boolean;
  lastAttempt?: QuizAttemptSummary | null;
  generatedAt: string;
  isDemo?: boolean;
}

export interface HomeworkSession {
  id: string;
  studentId: string;
  subject: string;
  inputMode: HomeworkInputMode;
  questionText: string;
  imageUrl?: string | null;
  imageKey?: string | null;
  imageMime?: string | null;
  status: 'processing' | 'done' | 'error';
  answer?: HomeworkAnswer | null;
  followUps: FollowUpEntry[];
  quiz?: HomeworkQuizState | null;
  modelUsed?: string | null;
  coinsSpent: number;
  isDemo: boolean;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppHealth {
  ok: boolean;
  runtime: 'cloudflare-worker' | 'node-preview';
  database: 'd1' | 'local-sqlite-store';
  storage: 'r2' | 'd1-fallback' | 'local-disk';
  aiConfigured: boolean;
  aiMode: 'binding' | 'rest' | 'demo-preview';
}

export interface AdminAccountPublic {
  id: string;
  name: string;
  email: string;
  role?: 'superadmin' | 'admin';
  source: 'db' | 'env';
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuthStatus {
  needsSetup: boolean;
  authenticated: boolean;
  envOverrideActive: boolean;
  admin: AdminAccountPublic | null;
}

export interface AdminOverviewStats {
  totalMembers: number;
  newMembersToday: number;
  totalHomeworkSolved: number;
  totalCoinsInCirculation: number;
  totalPaidCoins: number;
  totalFreeCoins: number;
  totalInvoices: number;
  paidInvoices: number;
  pendingInvoices: number;
  expiredOrFailedInvoices: number;
  totalRevenueIdr: number;
  revenueTodayIdr: number;
  adClaimsToday: number;
}

export interface AdminMemberRecord {
  id: string;
  name: string;
  whatsapp: string | null;
  gradeRaw?: string;
  gradeLabel: string;
  stage: EducationStage;
  fase: string;
  coins: number;
  freeCoins: number;
  paidCoins: number;
  isAdFree: boolean;
  homeworkCount: number;
  paidOrderCount: number;
  totalSpentIdr: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminHomeworkSummary {
  id: string;
  studentId: string;
  subject: string;
  inputMode: HomeworkInputMode;
  questionText: string;
  status: 'processing' | 'done' | 'error';
  coinsSpent: number;
  createdAt: string;
}

export interface AdminInvoiceRecord extends PaymentOrder {
  studentName: string;
  studentWhatsApp: string | null;
  studentGradeLabel: string;
}

export interface AppRuntimeSettings {
  appName: string;
  welcomeBonusCoins: number;
  solveCostCoins: number;
  adRewardCoins: number;
  adRewardDailyCap: number;
  adRewardCooldownSeconds: number;
  adRewardWatchSeconds: number;
  adRewardDirectLink: string;
  binderpayEnv: 'sandbox' | 'production';
  binderpayPartnerId: string;
  binderpayVaChannel: string;
  binderpayBaseUrl: string;
  binderpayCallbackUrl: string;
  wautomationBaseUrl: string;
  wautomationInstanceId: string;
  packages: CoinPackage[];
}

export interface AdminSecretStatus {
  hasBinderpayPrivateKey: boolean;
  binderpayPrivateKeySource: 'env' | 'db' | 'none';
  hasBinderpayPublicKey: boolean;
  binderpayPublicKeySource: 'env' | 'db' | 'none';
  hasAdPostbackSecret: boolean;
  adPostbackSecretSource: 'env' | 'db' | 'none';
  hasWautomationApiKey: boolean;
  wautomationApiKeySource: 'env' | 'db' | 'none';
}

export interface AdminSettingsResponse {
  settings: AppRuntimeSettings;
  secrets: AdminSecretStatus;
  paymentMode: 'binderpay' | 'sandbox-preview';
  wautomationConfigured: boolean;
  defaultCallbackPath: string;
}

