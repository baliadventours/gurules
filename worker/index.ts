import {
  buildBinderPayWebhookAck,
  cancelBinderPayQris,
  checkBinderPayStatus,
  createBinderPayPayment,
  getPaymentGatewayMode,
  isBinderPayConfigured,
  isBinderPayWebhookConfigured,
  parseBinderPayWebhookPayload,
  verifyBinderPayWebhookSignature,
  type BinderPayEnv,
} from '../src/shared/binderpay.ts';
import {
  answerFollowUpWithCloudflareAI,
  generateQuizWithCloudflareAI,
  getCloudflareAIMode,
  solveHomeworkWithCloudflareAI,
  type CloudflareAIEnv,
} from '../src/shared/cloudflareAI.ts';
import {
  AD_REWARD_COINS,
  AD_REWARD_COOLDOWN_SECONDS,
  AD_REWARD_DAILY_CAP,
  AD_REWARD_WATCH_SECONDS,
  COIN_PACKAGES,
  FOLLOWUP_COST_COINS,
  SOLVE_COST_COINS,
  WELCOME_BONUS_COINS,
  findCoinPackage,
  getWibDayKey,
  isValidPaymentMethod,
} from '../src/shared/coins.ts';
import { resolveCurriculum } from '../src/shared/curriculum.ts';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  extractSessionToken,
  generateSessionToken,
  getAllowedMobileCorsOrigin,
  hashPassword,
  isSameOriginMutation,
  isValidImageKey,
  normalizeWhatsApp,
  randomId,
  sanitizeText,
  sha256Hex,
  timingSafeEqualBytes,
  validateAndDecodeImageDataUrl,
  verifyPassword,
} from '../src/shared/security.ts';
import {
  buildAdminSessionCookie,
  buildClearAdminCookie,
  buildEffectiveBinderPayEnv,
  clampInt,
  computeAdminSecretStatus,
  extractAdminToken,
  getEffectiveAdPostbackSecret,
  getEffectiveWautomationConfig,
  isSafeHttpsUrlString,
  resolveRuntimeSettings,
  sanitizePackages,
  VA_CHANNEL_OPTIONS,
  type StoredAppSettings,
} from '../src/shared/settings.ts';
import {
  buildPasswordResetWhatsAppText,
  generateNumericOtp,
  generateOtpSalt,
  hashOtpCode,
  isWautomationConfigured,
  PASSWORD_RESET_COOLDOWN_MS,
  PASSWORD_RESET_MAX_ATTEMPTS,
  PASSWORD_RESET_MAX_PER_HOUR,
  PASSWORD_RESET_OTP_TTL_MS,
  sendWautomationMessage,
  verifyOtpCodeHash,
} from '../src/shared/wautomation.ts';
import type {
  AdRewardSessionStart,
  AdRewardStatus,
  AdminAccountPublic,
  AdminAuthStatus,
  AdminHomeworkSummary,
  AdminInvoiceRecord,
  AdminMemberRecord,
  AdminOverviewStats,
  AdminSettingsResponse,
  AppRuntimeSettings,
  CoinTransaction,
  CoinTransactionType,
  FollowUpEntry,
  HomeworkAnswer,
  HomeworkInputMode,
  HomeworkQuizState,
  HomeworkSession,
  PaymentMethodId,
  PaymentOrder,
  PaymentOrderStatus,
  QuizAttemptSummary,
  QuizLetter,
  StudentProfile,
  SubjectOption,
} from '../src/shared/types.ts';

interface D1RunResult {
  success: boolean;
  meta?: { changes?: number };
}

interface D1PreparedStatement {
  bind: (...values: unknown[]) => D1PreparedStatement;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<{ results: T[] }>;
  run: () => Promise<D1RunResult>;
}

interface D1Database {
  prepare: (query: string) => D1PreparedStatement;
}

interface R2ObjectBody {
  body: ReadableStream<Uint8Array>;
  httpMetadata?: { contentType?: string };
}

interface R2Bucket {
  put: (
    key: string,
    value: Uint8Array | ArrayBuffer | string,
    options?: { httpMetadata?: { contentType?: string } }
  ) => Promise<unknown>;
  get: (key: string) => Promise<R2ObjectBody | null>;
  delete: (key: string) => Promise<void>;
}

interface AssetsFetcher {
  fetch: (request: Request) => Promise<Response>;
}

interface WorkerExecutionContext {
  waitUntil: (promise: Promise<unknown>) => void;
}

export interface Env extends CloudflareAIEnv, BinderPayEnv {
  DB: D1Database;
  /** Optional R2 bucket — automatically used when bound; falls back to D1 homework_images otherwise */
  IMAGES_BUCKET?: R2Bucket;
  ASSETS: AssetsFetcher;
  AD_REWARD_DIRECT_LINK?: string;
  AD_POSTBACK_SECRET?: string;
  AD_REWARD_WATCH_SECONDS?: string;
  WAUTOMATION_BASE_URL?: string;
  WAUTOMATION_INSTANCE_ID?: string;
  WAUTOMATION_API_KEY?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_SETUP_SECRET?: string;
  REVENUECAT_WEBHOOK_SECRET?: string;
}

interface PasswordResetRow {
  id: string;
  student_id: string;
  whatsapp: string;
  code_hash: string;
  code_salt: string;
  attempts: number;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

let passwordResetTableReady = false;
async function ensurePasswordResetTable(db: D1Database): Promise<void> {
  if (passwordResetTableReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS password_reset_codes (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL,
        whatsapp TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        code_salt TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE INDEX IF NOT EXISTS idx_password_reset_whatsapp_created
       ON password_reset_codes(whatsapp, created_at DESC)`
    )
    .run();
  passwordResetTableReady = true;
}

interface AdminAccountRow {
  id: string;
  email: string;
  name: string;
  role: 'superadmin' | 'admin';
  password_hash: string;
  password_salt: string;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

interface AdminSessionRow {
  token_hash: string;
  admin_id: string;
  expires_at: string;
  created_at: string;
}

interface StudentRow {
  id: string;
  name: string;
  whatsapp: string | null;
  password_hash?: string | null;
  password_salt?: string | null;
  grade_raw: string;
  stage: 'SD' | 'SMP' | 'SMA' | 'SMK';
  fase: string;
  grade_label: string;
  smk_major: string;
  subjects_json: string;
  coins: number;
  free_coins?: number;
  paid_coins?: number;
  created_at: string;
  updated_at: string;
}

interface AdRewardSessionRow {
  id: string;
  student_id: string;
  status: 'started' | 'claimed' | 'expired';
  reward_coins: number;
  day_key: string;
  provider_tx_id: string | null;
  started_at: string;
  expires_at: string;
  claimed_at: string | null;
}

interface PaymentOrderRow {
  id: string;
  partner_ref: string;
  external_ref: string | null;
  student_id: string;
  package_id: string;
  package_name: string;
  coins: number;
  amount_idr: number;
  payment_method: PaymentMethodId;
  provider: 'binderpay' | 'sandbox';
  status: PaymentOrderStatus;
  qr_string: string | null;
  va_number: string | null;
  va_bank: string | null;
  payment_url: string | null;
  is_sandbox: number;
  expires_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

interface HomeworkRow {
  id: string;
  student_id: string;
  subject: string;
  input_mode: HomeworkInputMode;
  question_text: string;
  image_key: string | null;
  image_mime: string | null;
  status: 'processing' | 'done' | 'error';
  answer_json: string | null;
  followups_json: string;
  quiz_json?: string | null;
  model_used: string | null;
  coins_spent: number;
  is_demo: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

interface CoinTxRow {
  id: string;
  student_id: string;
  type: CoinTransactionType;
  amount: number;
  balance_after: number;
  description: string;
  package_id: string | null;
  payment_method: PaymentMethodId | null;
  price_idr: number | null;
  is_sandbox: number;
  created_at: string;
}

let schemaBootstrapped = false;

/**
 * Idempotently bootstraps D1 tables on the first API request so One-Click
 * "Deploy to Cloudflare" works immediately on a freshly auto-provisioned D1 database.
 */
async function ensureSchema(db: D1Database): Promise<void> {
  if (schemaBootstrapped) return;

  const statements = [
    `CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      whatsapp TEXT,
      password_hash TEXT,
      password_salt TEXT,
      grade_raw TEXT NOT NULL,
      stage TEXT NOT NULL CHECK (stage IN ('SD', 'SMP', 'SMA', 'SMK')),
      fase TEXT NOT NULL,
      grade_label TEXT NOT NULL,
      smk_major TEXT DEFAULT '',
      subjects_json TEXT NOT NULL,
      coins INTEGER NOT NULL DEFAULT 10 CHECK (coins >= 0),
      session_token_hash TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_students_session_hash ON students (session_token_hash)`,
    `CREATE TABLE IF NOT EXISTS homework_sessions (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      input_mode TEXT NOT NULL CHECK (input_mode IN ('camera', 'upload', 'text')),
      question_text TEXT NOT NULL DEFAULT '',
      image_key TEXT,
      image_mime TEXT,
      status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'done', 'error')),
      answer_json TEXT,
      followups_json TEXT NOT NULL DEFAULT '[]',
      quiz_json TEXT,
      model_used TEXT,
      coins_spent INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_homework_student_created ON homework_sessions (student_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_homework_image_key ON homework_sessions (image_key)`,
    `CREATE TABLE IF NOT EXISTS coin_transactions (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('welcome_bonus', 'solve_spend', 'topup', 'refund', 'ad_reward')),
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      description TEXT NOT NULL,
      package_id TEXT,
      payment_method TEXT,
      price_idr INTEGER,
      is_sandbox INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_coin_tx_student_created ON coin_transactions (student_id, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ad_reward_sessions (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'claimed', 'expired')),
      reward_coins INTEGER NOT NULL CHECK (reward_coins > 0),
      day_key TEXT NOT NULL,
      provider_tx_id TEXT UNIQUE,
      started_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      claimed_at TEXT,
      FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_ad_rewards_student_day ON ad_reward_sessions (student_id, day_key, status)`,
    `CREATE TABLE IF NOT EXISTS payment_orders (
      id TEXT PRIMARY KEY,
      partner_ref TEXT NOT NULL UNIQUE,
      external_ref TEXT,
      student_id TEXT NOT NULL,
      package_id TEXT NOT NULL,
      package_name TEXT NOT NULL,
      coins INTEGER NOT NULL CHECK (coins > 0),
      amount_idr INTEGER NOT NULL CHECK (amount_idr > 0),
      payment_method TEXT NOT NULL,
      provider TEXT NOT NULL CHECK (provider IN ('binderpay', 'sandbox')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed')),
      qr_string TEXT,
      va_number TEXT,
      va_bank TEXT,
      payment_url TEXT,
      is_sandbox INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      paid_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_payment_orders_student_created ON payment_orders (student_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_payment_orders_external_ref ON payment_orders (external_ref)`,
    `CREATE TABLE IF NOT EXISTS homework_images (
      image_key TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      data_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS admin_accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'superadmin' CHECK (role IN ('superadmin', 'admin')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_id) REFERENCES admin_accounts (id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin ON admin_sessions (admin_id)`,
    `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  // Upgrade older D1 tables gracefully if columns didn't exist yet
  await db.prepare('ALTER TABLE students ADD COLUMN coins INTEGER NOT NULL DEFAULT 10').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN free_coins INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN paid_coins INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  await db
    .prepare('UPDATE students SET free_coins = coins WHERE free_coins = 0 AND paid_coins = 0 AND coins > 0')
    .run()
    .catch(() => {});
  await db.prepare('ALTER TABLE homework_sessions ADD COLUMN coins_spent INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  await db.prepare('ALTER TABLE homework_sessions ADD COLUMN quiz_json TEXT').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN whatsapp TEXT').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN password_hash TEXT').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN password_salt TEXT').run().catch(() => {});
  await db
    .prepare(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_students_whatsapp_unique ON students (whatsapp) WHERE whatsapp IS NOT NULL'
    )
    .run()
    .catch(() => {});

  // Safely widen coin_transactions CHECK constraint to include 'ad_reward' and 'admin_adjust'
  const txTableMeta = await db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'coin_transactions' LIMIT 1")
    .first<{ sql: string }>()
    .catch(() => null);
  if (
    txTableMeta?.sql &&
    (!txTableMeta.sql.includes("'ad_reward'") || !txTableMeta.sql.includes("'admin_adjust'"))
  ) {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS coin_transactions_v3 (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('welcome_bonus', 'solve_spend', 'topup', 'refund', 'ad_reward', 'admin_adjust')),
          amount INTEGER NOT NULL,
          balance_after INTEGER NOT NULL,
          description TEXT NOT NULL,
          package_id TEXT,
          payment_method TEXT,
          price_idr INTEGER,
          is_sandbox INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
        )`
      )
      .run();
    await db
      .prepare(
        `INSERT INTO coin_transactions_v3 (id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at)
         SELECT id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at
         FROM coin_transactions`
      )
      .run();
    await db.prepare('DROP TABLE coin_transactions').run();
    await db.prepare('ALTER TABLE coin_transactions_v3 RENAME TO coin_transactions').run();
    await db
      .prepare('CREATE INDEX IF NOT EXISTS idx_coin_tx_student_created ON coin_transactions (student_id, created_at DESC)')
      .run();
  }

  schemaBootstrapped = true;
}

function jsonResponse(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  return new Response(JSON.stringify(data), { status, headers });
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapStudentRow(row: StudentRow): StudentProfile {
  const coins = typeof row.coins === 'number' ? row.coins : WELCOME_BONUS_COINS;
  const paidCoins = typeof row.paid_coins === 'number' ? Math.max(0, row.paid_coins) : 0;
  const freeCoins =
    typeof row.free_coins === 'number'
      ? Math.max(0, row.free_coins)
      : Math.max(0, coins - paidCoins);
  return {
    id: row.id,
    name: row.name,
    whatsapp: row.whatsapp || null,
    gradeRaw: row.grade_raw,
    stage: row.stage,
    fase: row.fase,
    gradeLabel: row.grade_label,
    smkMajor: row.smk_major || '',
    subjects: safeJsonParse<SubjectOption[]>(row.subjects_json, []),
    coins,
    freeCoins,
    paidCoins,
    isAdFree: paidCoins > 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadStoredAppSettings(db: D1Database): Promise<StoredAppSettings> {
  const row = await db
    .prepare("SELECT value_json FROM app_settings WHERE key = 'runtime_config' LIMIT 1")
    .first<{ value_json: string }>()
    .catch(() => null);
  if (!row?.value_json) return {};
  return safeJsonParse<StoredAppSettings>(row.value_json, {});
}

async function saveStoredAppSettings(db: D1Database, settings: StoredAppSettings): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO app_settings (key, value_json, updated_at)
       VALUES ('runtime_config', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    )
    .bind(JSON.stringify(settings), now)
    .run();
}

function mapAdminRow(row: AdminAccountRow, source: 'db' | 'env' = 'db'): AdminAccountPublic {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'superadmin',
    source,
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

async function getAuthenticatedAdmin(request: Request, env: Env): Promise<AdminAccountRow | null> {
  const token = extractAdminToken({
    authorization: request.headers.get('authorization'),
    cookie: request.headers.get('cookie'),
  });
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const sess = await env.DB.prepare(
    'SELECT token_hash, admin_id, expires_at, created_at FROM admin_sessions WHERE token_hash = ? LIMIT 1'
  )
    .bind(tokenHash)
    .first<AdminSessionRow>();
  if (!sess) return null;
  if (Date.parse(sess.expires_at) <= Date.now()) {
    await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(tokenHash).run().catch(() => {});
    return null;
  }
  const admin = await env.DB.prepare(
    'SELECT id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at FROM admin_accounts WHERE id = ? LIMIT 1'
  )
    .bind(sess.admin_id)
    .first<AdminAccountRow>();
  if (!admin) return null;
  void nowIso;
  return admin;
}

async function createAdminSessionD1(
  db: D1Database,
  adminId: string
): Promise<{ token: string; now: string }> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await db
    .prepare('DELETE FROM admin_sessions WHERE expires_at <= ?')
    .bind(now)
    .run()
    .catch(() => {});
  await db
    .prepare('INSERT INTO admin_sessions (token_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, adminId, expiresAt, now)
    .run();
  await db
    .prepare('UPDATE admin_accounts SET last_login_at = ?, updated_at = ? WHERE id = ?')
    .bind(now, now, adminId)
    .run();
  return { token, now };
}

async function computeAdRewardStatus(
  db: D1Database,
  runtime: AppRuntimeSettings,
  studentId: string
): Promise<AdRewardStatus> {
  const dayKey = getWibDayKey();
  const { results } = await db
    .prepare(
      `SELECT reward_coins, claimed_at
       FROM ad_reward_sessions
       WHERE student_id = ? AND day_key = ? AND status = 'claimed'
       ORDER BY claimed_at DESC`
    )
    .bind(studentId, dayKey)
    .all<{ reward_coins: number; claimed_at: string | null }>();

  const claimedToday = results.reduce((sum, r) => sum + (r.reward_coins || 0), 0);
  const remainingToday = Math.max(0, runtime.adRewardDailyCap - claimedToday);
  const lastClaimIso = results[0]?.claimed_at ?? null;
  let nextClaimAt: string | null = null;
  if (lastClaimIso) {
    const nextMs = Date.parse(lastClaimIso) + runtime.adRewardCooldownSeconds * 1000;
    if (Number.isFinite(nextMs) && nextMs > Date.now()) {
      nextClaimAt = new Date(nextMs).toISOString();
    }
  }

  return {
    rewardCoins: runtime.adRewardCoins,
    dailyCap: runtime.adRewardDailyCap,
    claimedToday,
    remainingToday,
    cooldownSeconds: runtime.adRewardCooldownSeconds,
    nextClaimAt,
    watchSeconds: runtime.adRewardWatchSeconds,
    configured: Boolean(runtime.adRewardDirectLink),
  };
}

function mapPaymentOrderRow(row: PaymentOrderRow): PaymentOrder {
  return {
    id: row.id,
    partnerRef: row.partner_ref,
    externalRef: row.external_ref,
    studentId: row.student_id,
    packageId: row.package_id,
    packageName: row.package_name,
    coins: row.coins,
    amountIdr: row.amount_idr,
    paymentMethod: row.payment_method,
    provider: row.provider,
    status: row.status,
    qrString: row.qr_string,
    vaNumber: row.va_number,
    vaBank: row.va_bank,
    paymentUrl: row.payment_url,
    isSandbox: Boolean(row.is_sandbox),
    expiresAt: row.expires_at,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapHomeworkRow(row: HomeworkRow): HomeworkSession {
  return {
    id: row.id,
    studentId: row.student_id,
    subject: row.subject,
    inputMode: row.input_mode,
    questionText: row.question_text,
    imageKey: row.image_key,
    imageUrl: row.image_key ? `/api/images/${encodeURIComponent(row.image_key)}` : null,
    imageMime: row.image_mime,
    status: row.status,
    answer: safeJsonParse<HomeworkAnswer | null>(row.answer_json, null),
    followUps: safeJsonParse<FollowUpEntry[]>(row.followups_json, []),
    quiz: safeJsonParse<HomeworkQuizState | null>(row.quiz_json, null),
    modelUsed: row.model_used,
    coinsSpent: typeof row.coins_spent === 'number' ? row.coins_spent : 0,
    isDemo: Boolean(row.is_demo),
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCoinTxRow(row: CoinTxRow): CoinTransaction {
  return {
    id: row.id,
    studentId: row.student_id,
    type: row.type,
    amount: row.amount,
    balanceAfter: row.balance_after,
    description: row.description,
    packageId: row.package_id,
    paymentMethod: row.payment_method,
    priceIdr: row.price_idr,
    isSandbox: Boolean(row.is_sandbox),
    createdAt: row.created_at,
  };
}

async function getAuthenticatedStudent(request: Request, env: Env): Promise<StudentProfile | null> {
  const token = extractSessionToken({
    authorization: request.headers.get('authorization'),
    cookie: request.headers.get('cookie'),
  });
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    'SELECT id, name, whatsapp, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, free_coins, paid_coins, created_at, updated_at FROM students WHERE session_token_hash = ? LIMIT 1'
  )
    .bind(tokenHash)
    .first<StudentRow>();

  return row ? mapStudentRow(row) : null;
}

/**
 * Atomically transitions a pending payment order to 'paid' and credits coins ONCE.
 * Safe against duplicate webhooks or concurrent polling requests.
 */
async function settleOrderAsPaid(
  db: D1Database,
  order: PaymentOrderRow
): Promise<{ settled: boolean; coins: number | null; transaction: CoinTransaction | null }> {
  const now = new Date().toISOString();
  const markPaid = await db
    .prepare(
      `UPDATE payment_orders
       SET status = 'paid', paid_at = ?, updated_at = ?
       WHERE id = ? AND status = 'pending'`
    )
    .bind(now, now, order.id)
    .run();

  if ((markPaid.meta?.changes ?? 0) === 0) {
    const balRow = await db.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
      .bind(order.student_id)
      .first<{ coins: number }>();
    return { settled: false, coins: balRow?.coins ?? null, transaction: null };
  }

  await db
    .prepare('UPDATE students SET coins = coins + ?, paid_coins = paid_coins + ?, updated_at = ? WHERE id = ?')
    .bind(order.coins, order.coins, now, order.student_id)
    .run();

  const updatedRow = await db.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
    .bind(order.student_id)
    .first<{ coins: number }>();
  const newBalance = updatedRow?.coins ?? order.coins;

  const transaction = await insertCoinTx(db, {
    studentId: order.student_id,
    type: 'topup',
    amount: order.coins,
    balanceAfter: newBalance,
    description: `Beli ${order.package_name} (+${order.coins} Koin)${order.provider === 'binderpay' ? ' via BinderPay' : ''}`,
    packageId: order.package_id,
    paymentMethod: order.payment_method,
    priceIdr: order.amount_idr,
    isSandbox: Boolean(order.is_sandbox),
    createdAt: now,
  });

  return { settled: true, coins: newBalance, transaction };
}

async function insertCoinTx(
  db: D1Database,
  tx: Omit<CoinTransaction, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<CoinTransaction> {
  const id = tx.id ?? randomId('tx');
  const createdAt = tx.createdAt ?? new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO coin_transactions (id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      tx.studentId,
      tx.type,
      tx.amount,
      tx.balanceAfter,
      tx.description,
      tx.packageId ?? null,
      tx.paymentMethod ?? null,
      tx.priceIdr ?? null,
      tx.isSandbox ? 1 : 0,
      createdAt
    )
    .run();

  return {
    id,
    studentId: tx.studentId,
    type: tx.type,
    amount: tx.amount,
    balanceAfter: tx.balanceAfter,
    description: tx.description,
    packageId: tx.packageId ?? null,
    paymentMethod: tx.paymentMethod ?? null,
    priceIdr: tx.priceIdr ?? null,
    isSandbox: Boolean(tx.isSandbox),
    createdAt,
  };
}

function checkMutationOrigin(request: Request): boolean {
  return isSameOriginMutation({
    origin: request.headers.get('origin'),
    host: request.headers.get('host'),
    forwardedHost: request.headers.get('x-forwarded-host'),
    requestedWith: request.headers.get('x-requested-with'),
  });
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return new URL(request.url).protocol === 'https:';
}

function withMobileCors(response: Response, corsOrigin: string | null): Response {
  if (!corsOrigin) return response;
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', corsOrigin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
  headers.set('Vary', 'Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleApiRequest(
  request: Request,
  env: Env,
  ctx?: WorkerExecutionContext
): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  const isExternalWebhook =
    pathname === '/api/payments/binderpay/webhook' ||
    pathname === '/api/payments/revenuecat/webhook' ||
    pathname === '/api/ads/postback';
  if (
    !isExternalWebhook &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    !checkMutationOrigin(request)
  ) {
    return jsonResponse({ error: 'Permintaan lintas origin tidak diizinkan.' }, 403);
  }

    try {
      await ensureSchema(env.DB);

      // GET /api/health
      if (pathname === '/api/health' && method === 'GET') {
        return jsonResponse({ ok: true });
      }

      // GET /api/coins/packages
      if (pathname === '/api/coins/packages' && method === 'GET') {
        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        const isNativeClient = url.searchParams.get('platform') === 'native';
        return jsonResponse({
          appName: runtime.appName,
          packages: runtime.packages,
          solveCost: runtime.solveCostCoins,
          followUpCost: FOLLOWUP_COST_COINS,
          welcomeBonus: runtime.welcomeBonusCoins,
          adRewardCoins: runtime.adRewardCoins,
          adRewardDailyCap: runtime.adRewardDailyCap,
          adRewardCooldownSeconds: runtime.adRewardCooldownSeconds,
          adRewardWatchSeconds: runtime.adRewardWatchSeconds,
          adDirectLink: isNativeClient ? null : runtime.adRewardDirectLink || null,
          paymentMode: getPaymentGatewayMode(bpEnv),
        });
      }

      // GET /api/coins/wallet
      if (pathname === '/api/coins/wallet' && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const storedSettings = await loadStoredAppSettings(env.DB);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        const { results } = await env.DB.prepare(
          `SELECT id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at
           FROM coin_transactions
           WHERE student_id = ?
           ORDER BY created_at DESC
           LIMIT 40`
        )
          .bind(student.id)
          .all<CoinTxRow>();

        return jsonResponse({
          coins: student.coins,
          freeCoins: student.freeCoins,
          paidCoins: student.paidCoins,
          isAdFree: student.isAdFree,
          transactions: results.map(mapCoinTxRow),
          paymentMode: getPaymentGatewayMode(bpEnv),
        });
      }

      // POST /api/coins/checkout (creates real BinderPay order or sandbox preview order)
      if (pathname === '/api/coins/checkout' && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const packageId = sanitizeText(body.packageId, 40);
        const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);

        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);

        const pkg =
          runtime.packages.find((p) => p.id === packageId) || findCoinPackage(packageId);
        if (!pkg) {
          return jsonResponse({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' }, 400);
        }
        if (!isValidPaymentMethod(paymentMethodRaw)) {
          return jsonResponse({ error: 'Pilih metode pembayaran yang valid ya.' }, 400);
        }

        const orderId = randomId('ord');
        const partnerRef = `GL-${Date.now()}-${orderId.slice(-6).toUpperCase()}`;
        const now = new Date().toISOString();
        const useBinderPay = isBinderPayConfigured(bpEnv);

        if (useBinderPay) {
          const callbackUrl =
            bpEnv.BINDERPAY_CALLBACK_URL?.trim() || `${url.origin}/api/payments/binderpay/webhook`;
          let gatewayRes;
          try {
            gatewayRes = await createBinderPayPayment(bpEnv, {
              partnerRef,
              pkg,
              paymentMethod: paymentMethodRaw,
              studentName: student.name,
              studentWhatsApp: student.whatsapp,
              callbackUrl,
            });
          } catch (err) {
            console.error('[BinderPay checkout error]', err);
            return jsonResponse(
              { error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.' },
              500
            );
          }
          const isSandboxEnv = (bpEnv.BINDERPAY_ENV || 'sandbox').toLowerCase() !== 'production';

          await env.DB.prepare(
            `INSERT INTO payment_orders (
              id, partner_ref, external_ref, student_id, package_id, package_name,
              coins, amount_idr, payment_method, provider, status,
              qr_string, va_number, va_bank, payment_url, is_sandbox,
              expires_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'binderpay', 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`
          )
            .bind(
              orderId,
              partnerRef,
              gatewayRes.externalRef,
              student.id,
              pkg.id,
              pkg.name,
              pkg.coins,
              pkg.priceIdr,
              paymentMethodRaw,
              gatewayRes.qrString,
              gatewayRes.vaNumber,
              gatewayRes.vaBank,
              gatewayRes.paymentUrl,
              isSandboxEnv ? 1 : 0,
              gatewayRes.expiresAt,
              now,
              now
            )
            .run();

          const createdRow = await env.DB.prepare(
            'SELECT * FROM payment_orders WHERE id = ? AND student_id = ? LIMIT 1'
          )
            .bind(orderId, student.id)
            .first<PaymentOrderRow>();

          return jsonResponse(
            {
              order: createdRow ? mapPaymentOrderRow(createdRow) : null,
              coins: student.coins,
              paymentMode: 'binderpay',
            },
            201
          );
        }

        // Sandbox simulation mode (when BinderPay env credentials are not yet configured)
        const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
        await env.DB.prepare(
          `INSERT INTO payment_orders (
            id, partner_ref, external_ref, student_id, package_id, package_name,
            coins, amount_idr, payment_method, provider, status,
            is_sandbox, expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sandbox', 'pending', 1, ?, ?, ?)`
        )
          .bind(
            orderId,
            partnerRef,
            partnerRef,
            student.id,
            pkg.id,
            pkg.name,
            pkg.coins,
            pkg.priceIdr,
            paymentMethodRaw,
            expiresAt,
            now,
            now
          )
          .run();

        const createdRow = await env.DB.prepare(
          'SELECT * FROM payment_orders WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(orderId, student.id)
          .first<PaymentOrderRow>();
        const settled = createdRow ? await settleOrderAsPaid(env.DB, createdRow) : null;
        const finalRow = await env.DB.prepare(
          'SELECT * FROM payment_orders WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(orderId, student.id)
          .first<PaymentOrderRow>();

        return jsonResponse(
          {
            order: finalRow ? mapPaymentOrderRow(finalRow) : null,
            coins: settled?.coins ?? student.coins,
            transaction: settled?.transaction ?? null,
            isSandbox: true,
            paymentMode: 'sandbox-preview',
          },
          200
        );
      }

      // GET /api/coins/orders/:id (authenticated owner only; polls BinderPay if still pending)
      const orderMatch = pathname.match(/^\/api\/coins\/orders\/([^/]+)$/);
      if (orderMatch && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const orderId = decodeURIComponent(orderMatch[1]);
        const row = await env.DB.prepare(
          'SELECT * FROM payment_orders WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(orderId, student.id)
          .first<PaymentOrderRow>();
        if (!row) {
          return jsonResponse({ error: 'Pesanan pembayaran tidak ditemukan.' }, 404);
        }

        const storedSettings = await loadStoredAppSettings(env.DB);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        let currentCoins = student.coins;
        let settledTx: CoinTransaction | null = null;
        if (row.status === 'pending' && row.provider === 'binderpay' && isBinderPayConfigured(bpEnv)) {
          try {
            const remoteStatus = await checkBinderPayStatus(bpEnv, {
              partnerRef: row.partner_ref,
              externalRef: row.external_ref,
              paymentMethod: row.payment_method,
              vaNumber: row.va_number,
              vaBank: row.va_bank,
            });
            if (remoteStatus === 'paid') {
              const settled = await settleOrderAsPaid(env.DB, row);
              if (settled.coins !== null) currentCoins = settled.coins;
              settledTx = settled.transaction;
              row.status = 'paid';
              row.paid_at = new Date().toISOString();
            } else if (remoteStatus === 'expired' || remoteStatus === 'failed') {
              const nowIso = new Date().toISOString();
              await env.DB.prepare(
                "UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'"
              )
                .bind(remoteStatus, nowIso, row.id)
                .run();
              row.status = remoteStatus;
              row.updated_at = nowIso;
            }
          } catch {
            // Keep existing pending status if upstream status API is temporarily unavailable
          }
        }

        return jsonResponse({
          order: mapPaymentOrderRow(row),
          coins: currentCoins,
          transaction: settledTx,
        });
      }

      // POST /api/coins/orders/:id/cancel (authenticated owner only; cancels pending QRIS order via Service 77)
      const orderCancelMatch = pathname.match(/^\/api\/coins\/orders\/([^/]+)\/cancel$/);
      if (orderCancelMatch && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const orderId = decodeURIComponent(orderCancelMatch[1]);
        const row = await env.DB.prepare(
          'SELECT * FROM payment_orders WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(orderId, student.id)
          .first<PaymentOrderRow>();
        if (!row) {
          return jsonResponse({ error: 'Pesanan pembayaran tidak ditemukan.' }, 404);
        }
        if (row.status === 'pending') {
          const storedSettings = await loadStoredAppSettings(env.DB);
          const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
          if (row.provider === 'binderpay' && row.payment_method !== 'va' && isBinderPayConfigured(bpEnv)) {
            await cancelBinderPayQris(bpEnv, {
              partnerRef: row.partner_ref,
              contractId: row.external_ref,
              reason: 'Cancelled by student',
            }).catch(() => {});
          }
          const nowIso = new Date().toISOString();
          await env.DB.prepare(
            "UPDATE payment_orders SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'"
          )
            .bind(nowIso, row.id)
            .run();
          row.status = 'expired';
          row.updated_at = nowIso;
        }
        return jsonResponse({ order: mapPaymentOrderRow(row) });
      }

      // POST /api/payments/binderpay/webhook (public endpoint verified strictly by RSA-SHA256 signature & ±5m timestamp)
      if (pathname === '/api/payments/binderpay/webhook' && method === 'POST') {
        const storedSettings = await loadStoredAppSettings(env.DB);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        if (!isBinderPayWebhookConfigured(bpEnv)) {
          return jsonResponse(
            { responseCode: '5030000', responseMessage: 'Public key webhook BinderPay belum dikonfigurasi.' },
            503
          );
        }
        const rawBody = await request.text();
        const signature =
          request.headers.get('x-signature') || request.headers.get('x-binderpay-signature');
        const timestamp = request.headers.get('x-timestamp');
        const partnerIdHeader = request.headers.get('x-partner-id');
        const valid = await verifyBinderPayWebhookSignature(bpEnv, {
          rawBody,
          signature,
          timestamp,
          partnerIdHeader,
          requestPath: pathname,
        });
        if (!valid) {
          return jsonResponse({ responseCode: '4010000', responseMessage: 'Signature webhook tidak valid.' }, 401);
        }

        const event = parseBinderPayWebhookPayload(rawBody);
        if (!event || (!event.partnerRef && !event.externalRef && !event.contractId)) {
          return jsonResponse({ responseCode: '4000000', responseMessage: 'Payload webhook tidak valid.' }, 400);
        }

        let order: PaymentOrderRow | null = null;
        if (event.partnerRef) {
          order = await env.DB.prepare('SELECT * FROM payment_orders WHERE partner_ref = ? LIMIT 1')
            .bind(event.partnerRef)
            .first<PaymentOrderRow>();
        }
        if (!order && (event.contractId || event.externalRef)) {
          order = await env.DB.prepare('SELECT * FROM payment_orders WHERE external_ref = ? LIMIT 1')
            .bind(event.contractId || event.externalRef)
            .first<PaymentOrderRow>();
        }

        if (!order) {
          return jsonResponse({ responseCode: '4040000', responseMessage: 'Order tidak ditemukan.' }, 404);
        }

        if (event.status === 'paid') {
          if (event.amountIdr !== null && event.amountIdr < order.amount_idr) {
            return jsonResponse({ responseCode: '4000001', responseMessage: 'Nominal pembayaran tidak sesuai.' }, 400);
          }
          await settleOrderAsPaid(env.DB, order);
        } else if (event.status === 'expired' || event.status === 'failed') {
          await env.DB.prepare(
            "UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'"
          )
            .bind(event.status, new Date().toISOString(), order.id)
            .run();
        }

        return jsonResponse(buildBinderPayWebhookAck(event.type), 200);
      }

      // POST /api/payments/revenuecat/webhook (Google Play Billing / Apple IAP via RevenueCat)
      if (pathname === '/api/payments/revenuecat/webhook' && method === 'POST') {
        const expectedSecret =
          typeof env.REVENUECAT_WEBHOOK_SECRET === 'string'
            ? env.REVENUECAT_WEBHOOK_SECRET.trim()
            : '';
        if (!expectedSecret) {
          return jsonResponse(
            { error: 'RevenueCat webhook belum dikonfigurasi.' },
            503
          );
        }
        const authHeader = (request.headers.get('authorization') || '').trim();
        const providedSecret = authHeader.toLowerCase().startsWith('bearer ')
          ? authHeader.slice(7).trim()
          : authHeader;
        const enc = new TextEncoder();
        const okAuth =
          providedSecret.length > 0 &&
          timingSafeEqualBytes(enc.encode(providedSecret), enc.encode(expectedSecret));
        if (!okAuth) {
          return jsonResponse({ error: 'Authorization webhook tidak valid.' }, 401);
        }

        const payload = (await request.json().catch(() => ({}))) as {
          event?: Record<string, unknown>;
        };
        const event = payload?.event ?? {};
        const eventType = sanitizeText(event.type, 48).toUpperCase();
        if (eventType === 'TEST') {
          return jsonResponse({ ok: true, test: true }, 200);
        }
        if (eventType !== 'INITIAL_PURCHASE' && eventType !== 'NON_RENEWING_PURCHASE') {
          return jsonResponse({ ok: true, ignored: true, eventType }, 200);
        }

        const studentId = sanitizeText(event.app_user_id, 80);
        const rawProductId = sanitizeText(event.product_id, 120);
        const productId = rawProductId.split(':')[0].trim();
        const eventId = sanitizeText(event.transaction_id || event.id, 120);
        const store = sanitizeText(event.store, 32).toUpperCase();
        const envMode = sanitizeText(event.environment, 24).toUpperCase();

        if (!studentId || !productId || !eventId) {
          return jsonResponse({ error: 'Payload event RevenueCat tidak lengkap.' }, 400);
        }

        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const pkg =
          runtime.packages.find((p) => p.id === productId) || findCoinPackage(productId);
        if (!pkg) {
          return jsonResponse({ ok: true, ignored: 'unknown_product', productId }, 200);
        }

        const studentRow = await env.DB.prepare(
          'SELECT id, coins FROM students WHERE id = ? LIMIT 1'
        )
          .bind(studentId)
          .first<{ id: string; coins: number }>();
        if (!studentRow) {
          return jsonResponse({ error: 'Akun siswa tidak ditemukan.' }, 404);
        }

        const partnerRef = `rc:${eventId}`;
        const existingOrder = await env.DB.prepare(
          'SELECT id FROM payment_orders WHERE partner_ref = ? LIMIT 1'
        )
          .bind(partnerRef)
          .first<{ id: string }>();
        if (existingOrder) {
          return jsonResponse({ ok: true, duplicate: true }, 200);
        }

        const provider = store === 'APP_STORE' ? 'apple_iap' : 'google_play';
        const isSandbox = envMode === 'SANDBOX';
        const now = new Date().toISOString();
        const orderId = randomId('ord');

        const inserted = await env.DB.prepare(
          `INSERT INTO payment_orders (
            id, partner_ref, external_ref, student_id, package_id, package_name,
            coins, amount_idr, payment_method, provider, status,
            is_sandbox, paid_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'qris', ?, 'paid', ?, ?, ?, ?)`
        )
          .bind(
            orderId,
            partnerRef,
            eventId,
            studentId,
            pkg.id,
            pkg.name,
            pkg.coins,
            pkg.priceIdr,
            provider,
            isSandbox ? 1 : 0,
            now,
            now,
            now
          )
          .run()
          .catch(() => null);

        if (!inserted) {
          return jsonResponse({ ok: true, duplicate: true }, 200);
        }

        await env.DB.prepare(
          'UPDATE students SET coins = coins + ?, paid_coins = paid_coins + ?, updated_at = ? WHERE id = ?'
        )
          .bind(pkg.coins, pkg.coins, now, studentId)
          .run();

        const updatedRow = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
          .bind(studentId)
          .first<{ coins: number }>();

        const storeLabel = provider === 'apple_iap' ? 'App Store' : 'Google Play';
        await insertCoinTx(env.DB, {
          studentId,
          type: 'topup',
          amount: pkg.coins,
          balanceAfter: updatedRow?.coins ?? studentRow.coins + pkg.coins,
          description: `Beli ${pkg.name} via ${storeLabel} (+${pkg.coins} Koin)`,
          packageId: pkg.id,
          priceIdr: pkg.priceIdr,
          isSandbox,
          createdAt: now,
        });

        return jsonResponse({ ok: true, credited: pkg.coins, coins: updatedRow?.coins ?? null }, 200);
      }

      // POST /api/coins/topup (sandbox-only fallback; blocked when BinderPay is live)
      if (pathname === '/api/coins/topup' && method === 'POST') {
        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        if (isBinderPayConfigured(bpEnv)) {
          return jsonResponse(
            { error: 'Pembayaran langsung dinonaktifkan. Gunakan checkout BinderPay.' },
            403
          );
        }
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const packageId = sanitizeText(body.packageId, 40);
        const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);

        const pkg =
          runtime.packages.find((p) => p.id === packageId) || findCoinPackage(packageId);
        if (!pkg) {
          return jsonResponse({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' }, 400);
        }
        if (!isValidPaymentMethod(paymentMethodRaw)) {
          return jsonResponse({ error: 'Pilih metode pembayaran yang valid ya.' }, 400);
        }

        const now = new Date().toISOString();
        await env.DB.prepare(
          'UPDATE students SET coins = coins + ?, paid_coins = paid_coins + ?, updated_at = ? WHERE id = ?'
        )
          .bind(pkg.coins, pkg.coins, now, student.id)
          .run();

        const updatedRow = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
          .bind(student.id)
          .first<{ coins: number }>();

        const newBalance = updatedRow?.coins ?? student.coins + pkg.coins;
        const transaction = await insertCoinTx(env.DB, {
          studentId: student.id,
          type: 'topup',
          amount: pkg.coins,
          balanceAfter: newBalance,
          description: `Beli ${pkg.name} (+${pkg.coins} Koin)`,
          packageId: pkg.id,
          paymentMethod: paymentMethodRaw,
          priceIdr: pkg.priceIdr,
          isSandbox: true,
          createdAt: now,
        });

        return jsonResponse({ coins: newBalance, transaction, isSandbox: true }, 200);
      }

      // GET /api/coins/ad-reward/status
      if (pathname === '/api/coins/ad-reward/status' && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const status = await computeAdRewardStatus(env.DB, runtime, student.id);
        return jsonResponse({ status, coins: student.coins, freeCoins: student.freeCoins, paidCoins: student.paidCoins, isAdFree: student.isAdFree });
      }

      // POST /api/coins/ad-reward/start
      if (pathname === '/api/coins/ad-reward/start' && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const status = await computeAdRewardStatus(env.DB, runtime, student.id);
        if (status.remainingToday < runtime.adRewardCoins) {
          return jsonResponse(
            {
              error: `Kuota koin gratis hari ini sudah habis (${runtime.adRewardDailyCap}/${runtime.adRewardDailyCap} Koin). Balik lagi besok atau isi koin biar bebas iklan!`,
              code: 'AD_DAILY_CAP',
              status,
            },
            429
          );
        }
        if (status.nextClaimAt) {
          const waitSec = Math.max(1, Math.ceil((Date.parse(status.nextClaimAt) - Date.now()) / 1000));
          return jsonResponse(
            {
              error: `Tunggu ${waitSec} detik lagi ya sebelum nonton iklan berikutnya!`,
              code: 'AD_COOLDOWN',
              status,
            },
            429
          );
        }

        const sessionId = randomId('adr');
        const now = new Date();
        const startedAt = now.toISOString();
        const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
        const dayKey = getWibDayKey(now);

        await env.DB.prepare(
          `INSERT INTO ad_reward_sessions (id, student_id, status, reward_coins, day_key, started_at, expires_at)
           VALUES (?, ?, 'started', ?, ?, ?, ?)`
        )
          .bind(sessionId, student.id, runtime.adRewardCoins, dayKey, startedAt, expiresAt)
          .run();

        const startBody = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const isNativeClient = sanitizeText(startBody.platform, 20) === 'native';
        // Never expose Monetag direct links inside native Play Store / App Store apps
        const adUrl = isNativeClient ? null : runtime.adRewardDirectLink || null;
        const startPayload: AdRewardSessionStart = {
          sessionId,
          rewardCoins: runtime.adRewardCoins,
          watchSeconds: status.watchSeconds,
          expiresAt,
          adUrl,
          configured: isNativeClient ? true : Boolean(adUrl),
        };
        return jsonResponse(startPayload, 201);
      }

      // POST /api/coins/ad-reward/claim
      if (pathname === '/api/coins/ad-reward/claim' && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const sessionId = sanitizeText(body.sessionId, 60);
        if (!sessionId) {
          return jsonResponse({ error: 'Sesi iklan tidak valid.' }, 400);
        }

        const session = await env.DB.prepare(
          'SELECT * FROM ad_reward_sessions WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(sessionId, student.id)
          .first<AdRewardSessionRow>();

        if (!session || session.status !== 'started') {
          return jsonResponse({ error: 'Sesi iklan sudah dipakai atau tidak ditemukan.' }, 400);
        }

        const nowMs = Date.now();
        if (nowMs > Date.parse(session.expires_at)) {
          await env.DB.prepare(
            "UPDATE ad_reward_sessions SET status = 'expired' WHERE id = ? AND status = 'started'"
          )
            .bind(session.id)
            .run();
          return jsonResponse({ error: 'Sesi iklan sudah kedaluwarsa. Coba lagi ya!' }, 400);
        }

        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const watchSeconds = runtime.adRewardWatchSeconds;
        const elapsedMs = nowMs - Date.parse(session.started_at);
        if (elapsedMs < (watchSeconds - 1) * 1000) {
          return jsonResponse(
            { error: `Tonton iklannya sampai selesai dulu ya (${watchSeconds} detik)!` },
            400
          );
        }

        const statusBefore = await computeAdRewardStatus(env.DB, runtime, student.id);
        if (statusBefore.remainingToday < session.reward_coins) {
          return jsonResponse(
            { error: 'Kuota koin gratis hari ini sudah habis. Balik lagi besok ya!', status: statusBefore },
            429
          );
        }
        if (statusBefore.nextClaimAt) {
          const waitSec = Math.max(1, Math.ceil((Date.parse(statusBefore.nextClaimAt) - nowMs) / 1000));
          return jsonResponse(
            { error: `Tunggu ${waitSec} detik lagi sebelum klaim berikutnya ya!`, status: statusBefore },
            429
          );
        }

        const nowIso = new Date(nowMs).toISOString();
        const marked = await env.DB.prepare(
          "UPDATE ad_reward_sessions SET status = 'claimed', claimed_at = ? WHERE id = ? AND student_id = ? AND status = 'started'"
        )
          .bind(nowIso, session.id, student.id)
          .run();

        if ((marked.meta?.changes ?? 0) === 0) {
          return jsonResponse({ error: 'Koin dari sesi iklan ini sudah diklaim.' }, 409);
        }

        await env.DB.prepare(
          'UPDATE students SET coins = coins + ?, free_coins = free_coins + ?, updated_at = ? WHERE id = ?'
        )
          .bind(session.reward_coins, session.reward_coins, nowIso, student.id)
          .run();

        const updatedRow = await env.DB.prepare(
          'SELECT coins, free_coins, paid_coins FROM students WHERE id = ? LIMIT 1'
        )
          .bind(student.id)
          .first<{ coins: number; free_coins: number; paid_coins: number }>();

        const newBalance = updatedRow?.coins ?? student.coins + session.reward_coins;
        const transaction = await insertCoinTx(env.DB, {
          studentId: student.id,
          type: 'ad_reward',
          amount: session.reward_coins,
          balanceAfter: newBalance,
          description: `Koin gratis dari nonton iklan (+${session.reward_coins} Koin)`,
          isSandbox: !runtime.adRewardDirectLink,
          createdAt: nowIso,
        });

        const nextStatus = await computeAdRewardStatus(env.DB, runtime, student.id);
        return jsonResponse({
          coins: newBalance,
          freeCoins: updatedRow?.free_coins ?? (student.freeCoins ?? 0) + session.reward_coins,
          paidCoins: updatedRow?.paid_coins ?? student.paidCoins ?? 0,
          isAdFree: (updatedRow?.paid_coins ?? student.paidCoins ?? 0) > 0,
          transaction,
          status: nextStatus,
        });
      }

      // POST /api/ads/postback (optional S2S callback for ad networks, verified with AD_POSTBACK_SECRET)
      if (pathname === '/api/ads/postback' && method === 'POST') {
        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const expectedSecret = getEffectiveAdPostbackSecret(env, storedSettings);
        if (!expectedSecret) {
          return jsonResponse({ error: 'Ad postback belum dikonfigurasi.' }, 503);
        }
        const providedSecret = request.headers.get('x-ad-postback-secret')?.trim() || '';
        const enc = new TextEncoder();
        const okSecret =
          providedSecret.length > 0 &&
          timingSafeEqualBytes(enc.encode(providedSecret), enc.encode(expectedSecret));
        if (!okSecret) {
          return jsonResponse({ error: 'Secret tidak valid.' }, 401);
        }

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const studentId = sanitizeText(body.studentId ?? url.searchParams.get('subid'), 60);
        const providerTxId = sanitizeText(body.transactionId ?? url.searchParams.get('txid'), 120);
        if (!studentId || !providerTxId) {
          return jsonResponse({ error: 'studentId dan transactionId wajib diisi.' }, 400);
        }

        const statusBefore = await computeAdRewardStatus(env.DB, runtime, studentId);
        if (statusBefore.remainingToday < runtime.adRewardCoins) {
          return jsonResponse({ ok: true, skipped: 'daily_cap' }, 200);
        }

        const nowIso = new Date().toISOString();
        const dayKey = getWibDayKey();
        const inserted = await env.DB.prepare(
          `INSERT INTO ad_reward_sessions (id, student_id, status, reward_coins, day_key, provider_tx_id, started_at, expires_at, claimed_at)
           VALUES (?, ?, 'claimed', ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            randomId('adp'),
            studentId,
            runtime.adRewardCoins,
            dayKey,
            providerTxId,
            nowIso,
            nowIso,
            nowIso
          )
          .run()
          .catch(() => null);

        if (!inserted) {
          return jsonResponse({ ok: true, skipped: 'duplicate' }, 200);
        }

        await env.DB.prepare(
          'UPDATE students SET coins = coins + ?, free_coins = free_coins + ?, updated_at = ? WHERE id = ?'
        )
          .bind(runtime.adRewardCoins, runtime.adRewardCoins, nowIso, studentId)
          .run();

        const updatedRow = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
          .bind(studentId)
          .first<{ coins: number }>();

        if (updatedRow) {
          await insertCoinTx(env.DB, {
            studentId,
            type: 'ad_reward',
            amount: runtime.adRewardCoins,
            balanceAfter: updatedRow.coins,
            description: `Koin gratis dari nonton iklan (+${runtime.adRewardCoins} Koin)`,
            isSandbox: false,
            createdAt: nowIso,
          });
        }
        return jsonResponse({ ok: true, coins: updatedRow?.coins ?? null }, 200);
      }

      // POST /api/student/register (requires name, grade, WhatsApp, and password)
      if (pathname === '/api/student/register' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const name = sanitizeText(body.name, 60);
        const gradeRaw = sanitizeText(body.grade, 60);
        const whatsapp = normalizeWhatsApp(body.whatsapp);
        const password = typeof body.password === 'string' ? body.password : '';

        if (name.length < 2) {
          return jsonResponse({ error: 'Isi nama kamu minimal 2 huruf dulu ya!' }, 400);
        }
        if (gradeRaw.length < 1) {
          return jsonResponse({ error: 'Kasih tahu kamu kelas berapa dulu ya!' }, 400);
        }
        if (!whatsapp) {
          return jsonResponse(
            { error: 'Nomor WhatsApp belum valid nih. Contoh: 081234567890' },
            400
          );
        }
        if (password.length < 6 || password.length > 100) {
          return jsonResponse({ error: 'Password minimal 6 karakter ya biar akunmu aman!' }, 400);
        }

        const regIp = request.headers.get('cf-connecting-ip') || '';
        if (regIp) {
          await env.DB.prepare(
            `CREATE TABLE IF NOT EXISTS register_attempts (
              id TEXT PRIMARY KEY,
              ip TEXT NOT NULL,
              created_at TEXT NOT NULL
            )`
          ).run();
          const regWindowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
          const regCountRow = await env.DB.prepare(
            'SELECT COUNT(*) AS cnt FROM register_attempts WHERE ip = ? AND created_at >= ?'
          )
            .bind(regIp, regWindowStart)
            .first<{ cnt: number }>();
          if ((regCountRow?.cnt ?? 0) >= 10) {
            return jsonResponse(
              { error: 'Terlalu banyak pendaftaran dari perangkat ini. Coba lagi nanti ya.' },
              429
            );
          }
          await env.DB.prepare(
            'INSERT INTO register_attempts (id, ip, created_at) VALUES (?, ?, ?)'
          )
            .bind(randomId('rga'), regIp, new Date().toISOString())
            .run();
        }

        const existingWa = await env.DB.prepare(
          'SELECT id FROM students WHERE whatsapp = ? LIMIT 1'
        )
          .bind(whatsapp)
          .first<{ id: string }>();

        if (existingWa) {
          return jsonResponse(
            {
              error: 'Nomor WhatsApp ini sudah terdaftar. Yuk pindah ke tab Masuk!',
              code: 'WHATSAPP_EXISTS',
            },
            409
          );
        }

        const storedSettings = await loadStoredAppSettings(env.DB);
        const welcomeBonus = resolveRuntimeSettings(env, storedSettings).welcomeBonusCoins;
        const curriculum = resolveCurriculum(gradeRaw);
        const id = randomId('std');
        const token = generateSessionToken();
        const tokenHash = await sha256Hex(token);
        const { hash: passwordHash, salt: passwordSalt } = await hashPassword(password);
        const now = new Date().toISOString();

        try {
          await env.DB.prepare(
            `INSERT INTO students (id, name, whatsapp, password_hash, password_salt, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, free_coins, paid_coins, session_token_hash, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
          )
            .bind(
              id,
              name,
              whatsapp,
              passwordHash,
              passwordSalt,
              gradeRaw,
              curriculum.stage,
              curriculum.fase,
              curriculum.gradeLabel,
              curriculum.smkMajor,
              JSON.stringify(curriculum.subjects),
              welcomeBonus,
              welcomeBonus,
              tokenHash,
              now,
              now
            )
            .run();
        } catch {
          return jsonResponse(
            {
              error: 'Nomor WhatsApp ini sudah terdaftar. Yuk pindah ke tab Masuk!',
              code: 'WHATSAPP_EXISTS',
            },
            409
          );
        }

        if (welcomeBonus > 0) {
          await insertCoinTx(env.DB, {
            studentId: id,
            type: 'welcome_bonus',
            amount: welcomeBonus,
            balanceAfter: welcomeBonus,
            description: `Bonus kenalan pertama (+${welcomeBonus} Koin Gratis!)`,
            createdAt: now,
          });
        }

        const student: StudentProfile = {
          id,
          name,
          whatsapp,
          gradeRaw,
          stage: curriculum.stage,
          fase: curriculum.fase,
          gradeLabel: curriculum.gradeLabel,
          smkMajor: curriculum.smkMajor,
          subjects: curriculum.subjects,
          coins: welcomeBonus,
          freeCoins: welcomeBonus,
          paidCoins: 0,
          isAdFree: false,
          createdAt: now,
          updatedAt: now,
        };

        return jsonResponse({ student, sessionToken: token }, 201, {
          'Set-Cookie': buildSessionCookie(token, isHttpsRequest(request), 'lax'),
        });
      }

      // POST /api/student/login (WhatsApp + Password)
      if (pathname === '/api/student/login' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const whatsapp = normalizeWhatsApp(body.whatsapp);
        const password = typeof body.password === 'string' ? body.password : '';

        if (!whatsapp || !password) {
          return jsonResponse(
            { error: 'Isi nomor WhatsApp dan password kamu dulu ya!' },
            400
          );
        }

        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS login_attempts (
            id TEXT PRIMARY KEY,
            whatsapp TEXT NOT NULL,
            ip TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
          )`
        ).run();

        const loginWindowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
        const attemptCountRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM login_attempts WHERE whatsapp = ? AND created_at >= ?'
        )
          .bind(whatsapp, loginWindowStart)
          .first<{ cnt: number }>();
        if ((attemptCountRow?.cnt ?? 0) >= 10) {
          return jsonResponse(
            { error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit ya.' },
            429
          );
        }

        const row = await env.DB.prepare(
          `SELECT id, name, whatsapp, password_hash, password_salt, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, free_coins, paid_coins, created_at, updated_at
           FROM students WHERE whatsapp = ? LIMIT 1`
        )
          .bind(whatsapp)
          .first<StudentRow>();

        const valid =
          row && (await verifyPassword(password, row.password_hash, row.password_salt));
        if (!row || !valid) {
          await env.DB.prepare(
            'INSERT INTO login_attempts (id, whatsapp, ip, created_at) VALUES (?, ?, ?, ?)'
          )
            .bind(
              randomId('lga'),
              whatsapp,
              request.headers.get('cf-connecting-ip') || '',
              new Date().toISOString()
            )
            .run();
          return jsonResponse(
            { error: 'Nomor WhatsApp atau password belum cocok. Coba cek lagi ya!' },
            401
          );
        }

        await env.DB.prepare('DELETE FROM login_attempts WHERE whatsapp = ?').bind(whatsapp).run();

        const token = generateSessionToken();
        const tokenHash = await sha256Hex(token);
        const now = new Date().toISOString();

        await env.DB.prepare(
          'UPDATE students SET session_token_hash = ?, updated_at = ? WHERE id = ?'
        )
          .bind(tokenHash, now, row.id)
          .run();

        const student = mapStudentRow({ ...row, updated_at: now });
        return jsonResponse({ student, sessionToken: token }, 200, {
          'Set-Cookie': buildSessionCookie(token, isHttpsRequest(request), 'lax'),
        });
      }

      // GET /api/student/me
      if (pathname === '/api/student/me' && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ student: null }, 200);
        }
        return jsonResponse({ student });
      }

      // PATCH /api/student/me
      if (pathname === '/api/student/me' && method === 'PATCH') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const name = sanitizeText(body.name ?? student.name, 60);
        const gradeRaw = sanitizeText(body.grade ?? student.gradeRaw, 60);

        if (name.length < 2 || gradeRaw.length < 1) {
          return jsonResponse({ error: 'Nama dan kelas harus diisi dengan benar ya.' }, 400);
        }

        const curriculum = resolveCurriculum(gradeRaw);
        const now = new Date().toISOString();

        await env.DB.prepare(
          `UPDATE students
           SET name = ?, grade_raw = ?, stage = ?, fase = ?, grade_label = ?, smk_major = ?, subjects_json = ?, updated_at = ?
           WHERE id = ?`
        )
          .bind(
            name,
            gradeRaw,
            curriculum.stage,
            curriculum.fase,
            curriculum.gradeLabel,
            curriculum.smkMajor,
            JSON.stringify(curriculum.subjects),
            now,
            student.id
          )
          .run();

        const updated: StudentProfile = {
          ...student,
          name,
          gradeRaw,
          stage: curriculum.stage,
          fase: curriculum.fase,
          gradeLabel: curriculum.gradeLabel,
          smkMajor: curriculum.smkMajor,
          subjects: curriculum.subjects,
          updatedAt: now,
        };
        return jsonResponse({ student: updated });
      }

      // POST /api/student/logout
      if (pathname === '/api/student/logout' && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (student) {
          await env.DB.prepare(
            'UPDATE students SET session_token_hash = NULL, updated_at = ? WHERE id = ?'
          )
            .bind(new Date().toISOString(), student.id)
            .run();
        }
        return jsonResponse({ ok: true }, 200, {
          'Set-Cookie': buildClearSessionCookie(isHttpsRequest(request), 'lax'),
        });
      }

      // DELETE /api/student/me (permanent account deletion with password confirmation)
      if (pathname === '/api/student/me' && method === 'DELETE') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Kamu harus masuk dulu untuk menghapus akun.' }, 401);
        }

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const password = typeof body.password === 'string' ? body.password : '';
        if (!password) {
          return jsonResponse(
            { error: 'Masukkan kata sandi kamu untuk konfirmasi hapus akun.' },
            400
          );
        }

        const credRow = await env.DB.prepare(
          'SELECT password_hash, password_salt FROM students WHERE id = ? LIMIT 1'
        )
          .bind(student.id)
          .first<{ password_hash: string | null; password_salt: string | null }>();

        const valid =
          credRow && (await verifyPassword(password, credRow.password_hash, credRow.password_salt));
        if (!valid) {
          return jsonResponse({ error: 'Kata sandi belum cocok. Cek lagi ya!' }, 401);
        }

        // Remove any uploaded homework images in R2 / D1 fallback
        const { results: hwRows } = await env.DB.prepare(
          'SELECT image_key FROM homework_sessions WHERE student_id = ? AND image_key IS NOT NULL'
        )
          .bind(student.id)
          .all<{ image_key: string | null }>();

        for (const row of hwRows ?? []) {
          if (row.image_key && isValidImageKey(row.image_key)) {
            if (env.IMAGES_BUCKET) {
              await env.IMAGES_BUCKET.delete(row.image_key).catch(() => {});
            }
            await env.DB.prepare('DELETE FROM homework_images WHERE image_key = ?')
              .bind(row.image_key)
              .run()
              .catch(() => {});
          }
        }

        await ensurePasswordResetTable(env.DB);
        await env.DB.prepare('DELETE FROM password_reset_codes WHERE student_id = ?')
          .bind(student.id)
          .run()
          .catch(() => {});
        await env.DB.prepare('DELETE FROM ad_reward_sessions WHERE student_id = ?')
          .bind(student.id)
          .run()
          .catch(() => {});
        await env.DB.prepare('DELETE FROM payment_orders WHERE student_id = ?')
          .bind(student.id)
          .run()
          .catch(() => {});
        await env.DB.prepare('DELETE FROM coin_transactions WHERE student_id = ?')
          .bind(student.id)
          .run()
          .catch(() => {});
        await env.DB.prepare('DELETE FROM homework_sessions WHERE student_id = ?')
          .bind(student.id)
          .run()
          .catch(() => {});
        await env.DB.prepare('DELETE FROM students WHERE id = ?').bind(student.id).run();

        return jsonResponse({ ok: true }, 200, {
          'Set-Cookie': buildClearSessionCookie(isHttpsRequest(request), 'lax'),
        });
      }

      // POST /api/student/password-reset/request (send 6-digit OTP via Wautomation WhatsApp)
      if (pathname === '/api/student/password-reset/request' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const whatsapp = normalizeWhatsApp(body.whatsapp);
        if (!whatsapp) {
          return jsonResponse({ error: 'Nomor WA belum valid nih. Contoh: 081234567890' }, 400);
        }

        const storedSettings = await loadStoredAppSettings(env.DB);
        const waCfg = getEffectiveWautomationConfig(env, storedSettings);
        if (!isWautomationConfigured(waCfg)) {
          return jsonResponse(
            {
              error:
                'Layanan reset kata sandi via WhatsApp belum diaktifkan. Hubungi admin Guru Les untuk mengaktifkan Wautomation.',
            },
            503
          );
        }

        await ensurePasswordResetTable(env.DB);
        const nowMs = Date.now();
        const oneHourAgoIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
        const { results: recentRows } = await env.DB.prepare(
          `SELECT id, created_at FROM password_reset_codes
           WHERE whatsapp = ? AND created_at >= ?
           ORDER BY created_at DESC LIMIT 10`
        )
          .bind(whatsapp, oneHourAgoIso)
          .all<{ id: string; created_at: string }>();

        if (recentRows && recentRows.length > 0) {
          const elapsedMs = nowMs - Date.parse(recentRows[0].created_at);
          if (elapsedMs < PASSWORD_RESET_COOLDOWN_MS) {
            const waitSec = Math.max(1, Math.ceil((PASSWORD_RESET_COOLDOWN_MS - elapsedMs) / 1000));
            return jsonResponse(
              {
                error: `Tunggu ${waitSec} detik lagi sebelum kirim ulang kode ya.`,
                retryAfterSeconds: waitSec,
              },
              429
            );
          }
          if (recentRows.length >= PASSWORD_RESET_MAX_PER_HOUR) {
            return jsonResponse(
              { error: 'Terlalu banyak permintaan kode reset. Coba lagi dalam 1 jam ya.' },
              429
            );
          }
        }

        const studentRow = await env.DB.prepare(
          'SELECT id, name, whatsapp FROM students WHERE whatsapp = ? LIMIT 1'
        )
          .bind(whatsapp)
          .first<{ id: string; name: string; whatsapp: string }>();

        if (!studentRow) {
          return jsonResponse(
            {
              error:
                'Nomor WA ini belum terdaftar di Guru Les. Cek nomornya atau daftar akun baru ya.',
            },
            404
          );
        }

        const otpCode = generateNumericOtp(6);
        const otpSalt = generateOtpSalt();
        const otpHash = await hashOtpCode(otpCode, otpSalt);
        const nowIso = new Date(nowMs).toISOString();
        const expiresAt = new Date(nowMs + PASSWORD_RESET_OTP_TTL_MS).toISOString();
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const resetId = randomId('rst');

        // Persist OTP BEFORE dispatching so slow Wautomation acks never invalidate a delivered WA code
        await env.DB.prepare(
          'UPDATE password_reset_codes SET used_at = ? WHERE student_id = ? AND used_at IS NULL'
        )
          .bind(nowIso, studentRow.id)
          .run();

        await env.DB.prepare(
          `INSERT INTO password_reset_codes (id, student_id, whatsapp, code_hash, code_salt, attempts, expires_at, used_at, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, NULL, ?)`
        )
          .bind(resetId, studentRow.id, whatsapp, otpHash, otpSalt, expiresAt, nowIso)
          .run();

        const sendRes = await sendWautomationMessage(
          waCfg,
          whatsapp,
          buildPasswordResetWhatsAppText(studentRow.name, otpCode, runtime.appName || 'Guru Les')
        );

        if (!sendRes.ok && !sendRes.timedOut) {
          console.error('[Wautomation password reset send error]', sendRes.error);
          // Genuine gateway rejection: remove newly created OTP row so cooldown isn't wasted
          await env.DB.prepare('DELETE FROM password_reset_codes WHERE id = ?')
            .bind(resetId)
            .run()
            .catch(() => {});
          return jsonResponse(
            {
              error: 'Gagal mengirim kode ke WhatsApp. Coba lagi sebentar ya.',
            },
            502
          );
        }

        return jsonResponse({
          ok: true,
          deliveryDelayed: Boolean(sendRes.timedOut),
          expiresInSeconds: Math.round(PASSWORD_RESET_OTP_TTL_MS / 1000),
          cooldownSeconds: Math.round(PASSWORD_RESET_COOLDOWN_MS / 1000),
        });
      }

      // POST /api/student/password-reset/confirm
      if (pathname === '/api/student/password-reset/confirm' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const whatsapp = normalizeWhatsApp(body.whatsapp);
        const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '').trim() : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

        if (!whatsapp) {
          return jsonResponse({ error: 'Nomor WA tidak valid.' }, 400);
        }
        if (!/^\d{6}$/.test(code)) {
          return jsonResponse(
            { error: 'Masukkan 6 digit kode verifikasi yang dikirim ke WA kamu ya.' },
            400
          );
        }
        if (newPassword.length < 6 || newPassword.length > 100) {
          return jsonResponse({ error: 'Kata sandi baru minimal 6 karakter ya!' }, 400);
        }

        const studentRow = await env.DB.prepare(
          'SELECT id FROM students WHERE whatsapp = ? LIMIT 1'
        )
          .bind(whatsapp)
          .first<{ id: string }>();

        if (!studentRow) {
          return jsonResponse({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' }, 400);
        }

        await ensurePasswordResetTable(env.DB);
        const latest = await env.DB.prepare(
          `SELECT id, student_id, whatsapp, code_hash, code_salt, attempts, expires_at, used_at, created_at
           FROM password_reset_codes
           WHERE student_id = ? AND used_at IS NULL
           ORDER BY created_at DESC LIMIT 1`
        )
          .bind(studentRow.id)
          .first<PasswordResetRow>();

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        if (!latest || Date.parse(latest.expires_at) < nowMs) {
          return jsonResponse(
            { error: 'Kode verifikasi sudah kedaluwarsa. Minta kode baru ya!' },
            400
          );
        }

        if (Number(latest.attempts) >= PASSWORD_RESET_MAX_ATTEMPTS) {
          await env.DB.prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ?')
            .bind(nowIso, latest.id)
            .run();
          return jsonResponse(
            { error: 'Terlalu banyak percobaan salah. Minta kode reset baru ya.' },
            429
          );
        }

        const matches = await verifyOtpCodeHash(code, latest.code_salt, latest.code_hash);
        if (!matches) {
          const nextAttempts = Number(latest.attempts) + 1;
          await env.DB.prepare('UPDATE password_reset_codes SET attempts = ? WHERE id = ?')
            .bind(nextAttempts, latest.id)
            .run();
          const remaining = Math.max(0, PASSWORD_RESET_MAX_ATTEMPTS - nextAttempts);
          return jsonResponse(
            {
              error:
                remaining > 0
                  ? `Kode verifikasi salah. Sisa percobaan: ${remaining}x.`
                  : 'Terlalu banyak percobaan salah. Minta kode reset baru ya.',
            },
            400
          );
        }

        const { hash, salt } = await hashPassword(newPassword);
        await env.DB.prepare(
          'UPDATE students SET password_hash = ?, password_salt = ?, session_token_hash = NULL, updated_at = ? WHERE id = ?'
        )
          .bind(hash, salt, nowIso, studentRow.id)
          .run();

        await env.DB.prepare('UPDATE password_reset_codes SET used_at = ? WHERE id = ?')
          .bind(nowIso, latest.id)
          .run();

        return jsonResponse({ ok: true });
      }

      // GET /api/images/:key (authenticated & scoped to owner)
      const imageMatch = pathname.match(/^\/api\/images\/([^/]+)$/);
      if (imageMatch && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return new Response('Unauthorized', { status: 401 });
        }
        const key = decodeURIComponent(imageMatch[1]);
        if (!isValidImageKey(key)) {
          return new Response('Invalid image key', { status: 400 });
        }

        const owned = await env.DB.prepare(
          'SELECT image_key, image_mime FROM homework_sessions WHERE image_key = ? AND student_id = ? LIMIT 1'
        )
          .bind(key, student.id)
          .first<{ image_key: string; image_mime: string | null }>();

        if (!owned) {
          return new Response('Not Found', { status: 404 });
        }

        if (env.IMAGES_BUCKET) {
          const object = await env.IMAGES_BUCKET.get(key);
          if (object) {
            return new Response(object.body, {
              status: 200,
              headers: {
                'Content-Type': object.httpMetadata?.contentType || owned.image_mime || 'image/jpeg',
                'Cache-Control': 'private, max-age=86400',
                'X-Content-Type-Options': 'nosniff',
              },
            });
          }
        }

        const storedImg = await env.DB.prepare(
          'SELECT mime_type, data_url FROM homework_images WHERE image_key = ? AND student_id = ? LIMIT 1'
        )
          .bind(key, student.id)
          .first<{ mime_type: string; data_url: string }>();

        if (!storedImg) {
          return new Response('Not Found', { status: 404 });
        }

        const decoded = validateAndDecodeImageDataUrl(storedImg.data_url);
        return new Response(new Uint8Array(decoded.bytes), {
          status: 200,
          headers: {
            'Content-Type': storedImg.mime_type || owned.image_mime || 'image/jpeg',
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      // GET /api/homework/history
      if (pathname === '/api/homework/history' && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }
        const { results } = await env.DB.prepare(
          `SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, quiz_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at
           FROM homework_sessions
           WHERE student_id = ?
           ORDER BY created_at DESC
           LIMIT 50`
        )
          .bind(student.id)
          .all<HomeworkRow>();

        return jsonResponse({ items: results.map(mapHomeworkRow) });
      }

      // POST /api/homework/solve (atomically deducts SOLVE_COST_COINS, auto-refunds on AI failure)
      if (pathname === '/api/homework/solve' && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }

        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS solve_attempts (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`
        ).run();

        const solveWindowStart = new Date(Date.now() - 60 * 1000).toISOString();
        const solveCountRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM solve_attempts WHERE student_id = ? AND created_at >= ?'
        )
          .bind(student.id, solveWindowStart)
          .first<{ cnt: number }>();
        if ((solveCountRow?.cnt ?? 0) >= 10) {
          return jsonResponse(
            { error: 'Terlalu cepat! Tunggu sebentar sebelum mengirim soal lagi.' },
            429
          );
        }

        await env.DB.prepare(
          'INSERT INTO solve_attempts (id, student_id, created_at) VALUES (?, ?, ?)'
        )
          .bind(randomId('sva'), student.id, new Date().toISOString())
          .run();

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const subject = sanitizeText(body.subject, 80);
        const inputModeRaw = sanitizeText(body.inputMode, 16);
        const inputMode: HomeworkInputMode =
          inputModeRaw === 'camera' || inputModeRaw === 'upload' ? inputModeRaw : 'text';
        const questionText = sanitizeText(body.questionText, 3000);
        const rawImage = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';

        if (!subject) {
          return jsonResponse({ error: 'Pilih mata pelajaran dulu yuk!' }, 400);
        }
        if (!questionText && !rawImage) {
          return jsonResponse({ error: 'Foto soal, upload gambar, atau ketik soalnya dulu ya!' }, 400);
        }

        const storedSettings = await loadStoredAppSettings(env.DB);
        const solveCost = resolveRuntimeSettings(env, storedSettings).solveCostCoins;

        // Atomic balance check & deduction: spend free_coins FIRST, then paid_coins
        const deductNow = new Date().toISOString();
        const deductResult = await env.DB.prepare(
          `UPDATE students
           SET coins = coins - ?,
               paid_coins = paid_coins - MAX(0, ? - free_coins),
               free_coins = MAX(0, free_coins - ?),
               updated_at = ?
           WHERE id = ? AND coins >= ?`
        )
          .bind(solveCost, solveCost, solveCost, deductNow, student.id, solveCost)
          .run();

        const deducted = (deductResult.meta?.changes ?? 0) > 0;
        if (!deducted) {
          return jsonResponse(
            {
              error: `Koin kamu tinggal ${student.coins} nih (butuh ${solveCost} Koin). Yuk isi koin atau ambil koin gratis dulu!`,
              code: 'INSUFFICIENT_COINS',
              requiredCoins: solveCost,
              currentCoins: student.coins,
            },
            402
          );
        }

        const afterDeductRow = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
          .bind(student.id)
          .first<{ coins: number }>();
        const remainingCoins = afterDeductRow?.coins ?? Math.max(0, student.coins - solveCost);

        const refundCoins = async (reason: string) => {
          const refundTime = new Date().toISOString();
          await env.DB.prepare(
            'UPDATE students SET coins = coins + ?, free_coins = free_coins + ?, updated_at = ? WHERE id = ?'
          )
            .bind(solveCost, solveCost, refundTime, student.id)
            .run();
          const row = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
            .bind(student.id)
            .first<{ coins: number }>();
          const restored = row?.coins ?? remainingCoins + solveCost;
          await insertCoinTx(env.DB, {
            studentId: student.id,
            type: 'refund',
            amount: solveCost,
            balanceAfter: restored,
            description: reason,
            createdAt: refundTime,
          });
          return restored;
        };

        let imageKey: string | null = null;
        let imageMime: string | null = null;
        let validatedDataUrl: string | null = null;

        if (rawImage) {
          try {
            const decoded = validateAndDecodeImageDataUrl(rawImage);
            imageKey = `${randomId('hw')}.${decoded.extension}`;
            imageMime = decoded.mimeType;
            validatedDataUrl = decoded.dataUrl;

            if (env.IMAGES_BUCKET) {
              await env.IMAGES_BUCKET.put(imageKey, decoded.bytes, {
                httpMetadata: { contentType: decoded.mimeType },
              });
            } else {
              await env.DB.prepare(
                `INSERT INTO homework_images (image_key, student_id, mime_type, data_url, created_at)
                 VALUES (?, ?, ?, ?, ?)`
              )
                .bind(imageKey, student.id, decoded.mimeType, decoded.dataUrl, deductNow)
                .run();
            }
          } catch (err) {
            console.error('[Homework image decode/store error]', err);
            const restored = await refundCoins('Koin dikembalikan (foto soal gagal dibaca)');
            return jsonResponse(
              {
                error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
                coins: restored,
              },
              500
            );
          }
        }

        await insertCoinTx(env.DB, {
          studentId: student.id,
          type: 'solve_spend',
          amount: -solveCost,
          balanceAfter: remainingCoins,
          description: `Kerjain soal ${subject} (-${solveCost} Koin)`,
          createdAt: deductNow,
        });

        const sessionId = randomId('sol');
        const now = new Date().toISOString();

        await env.DB.prepare(
          `INSERT INTO homework_sessions (id, student_id, subject, input_mode, question_text, image_key, image_mime, status, followups_json, coins_spent, is_demo, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'processing', '[]', ?, 0, ?, ?)`
        )
          .bind(
            sessionId,
            student.id,
            subject,
            inputMode,
            questionText,
            imageKey,
            imageMime,
            solveCost,
            now,
            now
          )
          .run();

        const pendingSession: HomeworkSession = {
          id: sessionId,
          studentId: student.id,
          subject,
          inputMode,
          questionText,
          imageKey,
          imageUrl: imageKey ? `/api/images/${encodeURIComponent(imageKey)}` : null,
          imageMime,
          status: 'processing',
          answer: null,
          followUps: [],
          modelUsed: null,
          coinsSpent: solveCost,
          isDemo: false,
          errorMessage: null,
          createdAt: now,
          updatedAt: now,
        };

        const runSolveJob = async (): Promise<{
          ok: boolean;
          session?: HomeworkSession;
          error?: string;
          coins: number;
        }> => {
          try {
            const solved = await solveHomeworkWithCloudflareAI(env, {
              student: { ...student, coins: remainingCoins },
              subject,
              questionText,
              imageDataUrl: validatedDataUrl,
            });

            const finishedAt = new Date().toISOString();
            await env.DB.prepare(
              `UPDATE homework_sessions
               SET status = 'done', answer_json = ?, model_used = ?, is_demo = ?, updated_at = ?
               WHERE id = ? AND student_id = ? AND status = 'processing'`
            )
              .bind(
                JSON.stringify(solved.answer),
                solved.modelUsed,
                solved.isDemo ? 1 : 0,
                finishedAt,
                sessionId,
                student.id
              )
              .run();

            const completedSession: HomeworkSession = {
              ...pendingSession,
              status: 'done',
              answer: solved.answer,
              modelUsed: solved.modelUsed,
              isDemo: solved.isDemo,
              updatedAt: finishedAt,
            };
            return { ok: true, session: completedSession, coins: remainingCoins };
          } catch (aiErr) {
            console.error('[Homework AI solve error]', aiErr);
            const genericMsg = 'Terjadi kesalahan pada server. Coba lagi sebentar ya.';
            const failTime = new Date().toISOString();
            const marked = await env.DB.prepare(
              `UPDATE homework_sessions
               SET status = 'error', coins_spent = 0, error_message = ?, updated_at = ?
               WHERE id = ? AND student_id = ? AND status = 'processing' AND coins_spent > 0`
            )
              .bind(genericMsg, failTime, sessionId, student.id)
              .run();

            let restored = remainingCoins;
            if ((marked.meta?.changes ?? 0) > 0) {
              restored = await refundCoins(`Koin balik otomatis (AI lagi sibuk pas bahas ${subject})`);
            }
            return { ok: false, error: genericMsg, coins: restored };
          }
        };

        // Run Workers AI asynchronously via ctx.waitUntil so photo/upload requests NEVER hit HTTP gateway timeouts
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(runSolveJob().catch(() => {}));
          return jsonResponse({ session: pendingSession, coins: remainingCoins }, 202);
        }

        const inlineResult = await runSolveJob();
        if (inlineResult.ok && inlineResult.session) {
          return jsonResponse({ session: inlineResult.session, coins: inlineResult.coins }, 200);
        }
        return jsonResponse(
          {
            error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
            coins: inlineResult.coins,
          },
          500
        );
      }

      // POST /api/homework/:id/followup (free!)
      const followUpMatch = pathname.match(/^\/api\/homework\/([^/]+)\/followup$/);
      if (followUpMatch && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }

        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS ai_free_attempts (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`
        ).run();
        const followUpWindowStart = new Date(Date.now() - 60 * 1000).toISOString();
        const followUpCountRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM ai_free_attempts WHERE student_id = ? AND created_at >= ?'
        )
          .bind(student.id, followUpWindowStart)
          .first<{ cnt: number }>();
        if ((followUpCountRow?.cnt ?? 0) >= 15) {
          return jsonResponse(
            { error: 'Terlalu cepat! Tunggu sebentar sebelum bertanya lagi ya.' },
            429
          );
        }
        await env.DB.prepare(
          'INSERT INTO ai_free_attempts (id, student_id, created_at) VALUES (?, ?, ?)'
        )
          .bind(randomId('afa'), student.id, new Date().toISOString())
          .run();

        const sessionId = decodeURIComponent(followUpMatch[1]);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const question = sanitizeText(body.question, 600);
        if (question.length < 2) {
          return jsonResponse({ error: 'Tulis pertanyaan lanjutanmu dulu ya!' }, 400);
        }

        const row = await env.DB.prepare(
          'SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at FROM homework_sessions WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(sessionId, student.id)
          .first<HomeworkRow>();

        if (!row) {
          return jsonResponse({ error: 'Sesi PR nggak ketemu.' }, 404);
        }

        const answer = safeJsonParse<HomeworkAnswer | null>(row.answer_json, null);
        const followUps = safeJsonParse<FollowUpEntry[]>(row.followups_json, []);

        const reply = await answerFollowUpWithCloudflareAI(env, {
          student,
          subject: row.subject,
          detectedQuestion: answer?.detectedQuestion || row.question_text,
          shortAnswer: answer?.shortAnswer || '',
          history: followUps,
          question,
        });

        const entry: FollowUpEntry = {
          question,
          answer: reply.answer,
          createdAt: new Date().toISOString(),
        };
        const updatedFollowUps = [...followUps, entry];

        await env.DB.prepare(
          'UPDATE homework_sessions SET followups_json = ?, updated_at = ? WHERE id = ? AND student_id = ?'
        )
          .bind(JSON.stringify(updatedFollowUps), entry.createdAt, sessionId, student.id)
          .run();

        return jsonResponse({ entry, followUps: updatedFollowUps, isDemo: reply.isDemo });
      }

      // POST /api/homework/:id/quiz/generate (free!)
      const quizGenMatch = pathname.match(/^\/api\/homework\/([^/]+)\/quiz\/generate$/);
      if (quizGenMatch && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }

        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS ai_free_attempts (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`
        ).run();
        const quizWindowStart = new Date(Date.now() - 60 * 1000).toISOString();
        const quizCountRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM ai_free_attempts WHERE student_id = ? AND created_at >= ?'
        )
          .bind(student.id, quizWindowStart)
          .first<{ cnt: number }>();
        if ((quizCountRow?.cnt ?? 0) >= 15) {
          return jsonResponse(
            { error: 'Terlalu cepat! Tunggu sebentar sebelum membuat kuis baru ya.' },
            429
          );
        }
        await env.DB.prepare(
          'INSERT INTO ai_free_attempts (id, student_id, created_at) VALUES (?, ?, ?)'
        )
          .bind(randomId('afa'), student.id, new Date().toISOString())
          .run();

        const sessionId = decodeURIComponent(quizGenMatch[1]);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const forceNew = Boolean(body.forceNew);

        const row = await env.DB.prepare(
          'SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, quiz_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at FROM homework_sessions WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(sessionId, student.id)
          .first<HomeworkRow>();

        if (!row) {
          return jsonResponse({ error: 'Sesi PR nggak ketemu.' }, 404);
        }

        const existingQuiz = safeJsonParse<HomeworkQuizState | null>(row.quiz_json, null);
        if (
          !forceNew &&
          existingQuiz &&
          Array.isArray(existingQuiz.questions) &&
          existingQuiz.questions.length >= 10
        ) {
          return jsonResponse({ quiz: existingQuiz, session: mapHomeworkRow(row) });
        }

        const answer = safeJsonParse<HomeworkAnswer | null>(row.answer_json, null);
        const generated = await generateQuizWithCloudflareAI(env, {
          student,
          subject: row.subject,
          detectedQuestion: answer?.detectedQuestion || row.question_text || row.subject,
          shortAnswer: answer?.shortAnswer || '',
          formulas: answer?.formulas || [],
          tutorTip: answer?.tutorTip || '',
        });

        const now = new Date().toISOString();
        const nextQuiz: HomeworkQuizState = {
          questions: generated.questions,
          bestScore: existingQuiz?.bestScore ?? 0,
          totalQuestions: generated.questions.length,
          attemptsCount: existingQuiz?.attemptsCount ?? 0,
          bonusClaimed: existingQuiz?.bonusClaimed ?? false,
          lastAttempt: existingQuiz?.lastAttempt ?? null,
          generatedAt: now,
          isDemo: generated.isDemo,
        };

        await env.DB.prepare(
          'UPDATE homework_sessions SET quiz_json = ?, updated_at = ? WHERE id = ? AND student_id = ?'
        )
          .bind(JSON.stringify(nextQuiz), now, sessionId, student.id)
          .run();

        const updatedRow: HomeworkRow = {
          ...row,
          quiz_json: JSON.stringify(nextQuiz),
          updated_at: now,
        };

        return jsonResponse({ quiz: nextQuiz, session: mapHomeworkRow(updatedRow) });
      }

      // POST /api/homework/:id/quiz/complete (authoritative scoring + +1 bonus coin once per PR if >= 8/10)
      const quizCompleteMatch = pathname.match(/^\/api\/homework\/([^/]+)\/quiz\/complete$/);
      if (quizCompleteMatch && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }
        const sessionId = decodeURIComponent(quizCompleteMatch[1]);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const isRetryWrongOnly = Boolean(body.isRetryWrongOnly);

        const row = await env.DB.prepare(
          'SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, quiz_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at FROM homework_sessions WHERE id = ? AND student_id = ? LIMIT 1'
        )
          .bind(sessionId, student.id)
          .first<HomeworkRow>();

        if (!row) {
          return jsonResponse({ error: 'Sesi PR nggak ketemu.' }, 404);
        }

        const quiz = safeJsonParse<HomeworkQuizState | null>(row.quiz_json, null);
        if (!quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
          return jsonResponse({ error: 'Kuis belum siap. Mulai kuis dulu ya!' }, 404);
        }

        const rawAnswers = Array.isArray(body.answers) ? body.answers : [];
        const answerMap = new Map<string, QuizLetter>();
        for (const raw of rawAnswers) {
          if (!raw || typeof raw !== 'object') continue;
          const item = raw as Record<string, unknown>;
          const qId = String(item.questionId ?? '').trim();
          const letter = String(item.selectedLetter ?? '').trim().toUpperCase();
          if (qId && (letter === 'A' || letter === 'B' || letter === 'C' || letter === 'D')) {
            answerMap.set(qId, letter);
          }
        }

        const evalQuestions = isRetryWrongOnly
          ? quiz.questions.filter((q) => answerMap.has(q.id))
          : quiz.questions;
        const total = evalQuestions.length || quiz.questions.length;
        let score = 0;
        const wrongIndexes: number[] = [];

        evalQuestions.forEach((q, idx) => {
          const picked = answerMap.get(q.id);
          if (picked === q.correctLetter) {
            score += 1;
          } else {
            wrongIndexes.push(idx);
          }
        });

        const now = new Date().toISOString();
        let bonusCoinsAwarded = 0;
        let nextCoins = student.coins;
        let nextFreeCoins = student.freeCoins;

        if (!isRetryWrongOnly && total >= 10 && score >= 8 && !quiz.bonusClaimed) {
          bonusCoinsAwarded = 1;
          quiz.bonusClaimed = true;
          await env.DB.prepare(
            'UPDATE students SET coins = coins + ?, free_coins = free_coins + ?, updated_at = ? WHERE id = ?'
          )
            .bind(bonusCoinsAwarded, bonusCoinsAwarded, now, student.id)
            .run();
          const balRow = await env.DB.prepare(
            'SELECT coins, free_coins FROM students WHERE id = ? LIMIT 1'
          )
            .bind(student.id)
            .first<{ coins: number; free_coins: number }>();
          nextCoins = balRow?.coins ?? student.coins + bonusCoinsAwarded;
          nextFreeCoins = balRow?.free_coins ?? (student.freeCoins ?? 0) + bonusCoinsAwarded;
          await insertCoinTx(env.DB, {
            studentId: student.id,
            type: 'welcome_bonus',
            amount: bonusCoinsAwarded,
            balanceAfter: nextCoins,
            description: `Bonus Kuis 10 Soal (${row.subject} · Skor ${score}/${total})`,
            packageId: null,
            paymentMethod: null,
            priceIdr: null,
            isSandbox: false,
            createdAt: now,
          });
        }

        const summary: QuizAttemptSummary = {
          score,
          total,
          wrongIndexes,
          completedAt: now,
          bonusCoinsAwarded,
        };

        if (!isRetryWrongOnly) {
          quiz.attemptsCount = (quiz.attemptsCount ?? 0) + 1;
          quiz.bestScore = Math.max(quiz.bestScore ?? 0, score);
          quiz.totalQuestions = total;
          quiz.lastAttempt = summary;
        }

        await env.DB.prepare(
          'UPDATE homework_sessions SET quiz_json = ?, updated_at = ? WHERE id = ? AND student_id = ?'
        )
          .bind(JSON.stringify(quiz), now, sessionId, student.id)
          .run();

        return jsonResponse({
          summary,
          quiz,
          coins: nextCoins,
          freeCoins: nextFreeCoins,
          paidCoins: student.paidCoins,
          bonusCoinsAwarded,
        });
      }

      // GET / DELETE /api/homework/:id
      const itemMatch = pathname.match(/^\/api\/homework\/([^/]+)$/);
      if (itemMatch) {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }
        const sessionId = decodeURIComponent(itemMatch[1]);

        if (method === 'GET') {
          const row = await env.DB.prepare(
            'SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, quiz_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at FROM homework_sessions WHERE id = ? AND student_id = ? LIMIT 1'
          )
            .bind(sessionId, student.id)
            .first<HomeworkRow>();
          if (!row) return jsonResponse({ error: 'Sesi PR nggak ketemu.' }, 404);

          let currentCoins = student.coins;
          const ageMs = Date.now() - Date.parse(row.created_at);
          if (row.status === 'processing' && Number.isFinite(ageMs) && ageMs > 75_000) {
            const timeoutMsg =
              'Proses membaca foto terlalu lama. Tenang, koinmu sudah balik otomatis — coba kirim ulang atau foto lebih dekat ya!';
            const nowIso = new Date().toISOString();
            const marked = await env.DB.prepare(
              `UPDATE homework_sessions
               SET status = 'error', coins_spent = 0, error_message = ?, updated_at = ?
               WHERE id = ? AND student_id = ? AND status = 'processing' AND coins_spent > 0`
            )
              .bind(timeoutMsg, nowIso, sessionId, student.id)
              .run();

            if ((marked.meta?.changes ?? 0) > 0) {
              const refundAmount = row.coins_spent > 0 ? row.coins_spent : SOLVE_COST_COINS;
              await env.DB.prepare('UPDATE students SET coins = coins + ?, updated_at = ? WHERE id = ?')
                .bind(refundAmount, nowIso, student.id)
                .run();
              const updatedCoinsRow = await env.DB.prepare(
                'SELECT coins FROM students WHERE id = ? LIMIT 1'
              )
                .bind(student.id)
                .first<{ coins: number }>();
              currentCoins = updatedCoinsRow?.coins ?? student.coins + refundAmount;
              await insertCoinTx(env.DB, {
                studentId: student.id,
                type: 'refund',
                amount: refundAmount,
                balanceAfter: currentCoins,
                description: `Koin balik otomatis (timeout saat bahas ${row.subject})`,
                createdAt: nowIso,
              });
            }

            row.status = 'error';
            row.coins_spent = 0;
            row.error_message = timeoutMsg;
            row.updated_at = nowIso;
          }

          return jsonResponse({ session: mapHomeworkRow(row), coins: currentCoins });
        }

        if (method === 'DELETE') {
          const row = await env.DB.prepare(
            'SELECT image_key FROM homework_sessions WHERE id = ? AND student_id = ? LIMIT 1'
          )
            .bind(sessionId, student.id)
            .first<{ image_key: string | null }>();

          if (!row) return jsonResponse({ error: 'Sesi PR nggak ketemu.' }, 404);
          if (row.image_key && isValidImageKey(row.image_key)) {
            if (env.IMAGES_BUCKET) {
              await env.IMAGES_BUCKET.delete(row.image_key).catch(() => {});
            }
            await env.DB.prepare('DELETE FROM homework_images WHERE image_key = ? AND student_id = ?')
              .bind(row.image_key, student.id)
              .run()
              .catch(() => {});
          }
          await env.DB.prepare('DELETE FROM homework_sessions WHERE id = ? AND student_id = ?')
            .bind(sessionId, student.id)
            .run();
          return jsonResponse({ ok: true });
        }
      }

      // =========================================================================
      // ADMIN PANEL API ROUTES (RBAC: Admin Session Token + HttpOnly Cookie)
      // =========================================================================

      // GET /api/admin/auth/status
      if (pathname === '/api/admin/auth/status' && method === 'GET') {
        const countRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM admin_accounts').first<{ cnt: number }>();
        const hasDbAdmin = (countRow?.cnt ?? 0) > 0;
        const envOverrideActive = Boolean(env.ADMIN_PASSWORD?.trim());
        const admin = await getAuthenticatedAdmin(request, env);
        const payload: AdminAuthStatus = {
          authenticated: Boolean(admin),
          needsSetup: !hasDbAdmin && !envOverrideActive,
          envOverrideActive,
          admin: admin ? mapAdminRow(admin) : null,
        };
        return jsonResponse(payload);
      }

      // POST /api/admin/auth/setup (first-run claim; locks permanently once any admin exists)
      if (pathname === '/api/admin/auth/setup' && method === 'POST') {
        const setupSecret = typeof env.ADMIN_SETUP_SECRET === 'string' ? env.ADMIN_SETUP_SECRET : '';
        if (!setupSecret) {
          return jsonResponse(
            { error: 'Setup admin belum dikonfigurasi. Set secret ADMIN_SETUP_SECRET dulu.' },
            503
          );
        }
        const providedSetupSecret = request.headers.get('x-admin-setup-secret') || '';
        const enc = new TextEncoder();
        const validSetupSecret =
          providedSetupSecret.length > 0 &&
          timingSafeEqualBytes(enc.encode(providedSetupSecret), enc.encode(setupSecret));
        if (!validSetupSecret) {
          return jsonResponse({ error: 'Secret setup admin tidak valid.' }, 401);
        }

        const countRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM admin_accounts').first<{ cnt: number }>();
        if ((countRow?.cnt ?? 0) > 0) {
          return jsonResponse({ error: 'Akun admin sudah terdaftar. Silakan masuk dengan akun yang ada.' }, 409);
        }
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const name = sanitizeText(body.name, 60);
        const email = normalizeEmail(body.email);
        const password = typeof body.password === 'string' ? body.password : '';
        if (name.length < 2) {
          return jsonResponse({ error: 'Nama admin minimal 2 karakter.' }, 400);
        }
        if (!email) {
          return jsonResponse({ error: 'Format email admin tidak valid.' }, 400);
        }
        if (password.length < 8 || password.length > 128) {
          return jsonResponse({ error: 'Kata sandi admin minimal 8 karakter.' }, 400);
        }

        const { hash, salt } = await hashPassword(password);
        const id = randomId('adm');
        const now = new Date().toISOString();

        const recheck = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM admin_accounts').first<{ cnt: number }>();
        if ((recheck?.cnt ?? 0) > 0) {
          return jsonResponse({ error: 'Akun admin sudah terdaftar.' }, 409);
        }

        await env.DB.prepare(
          `INSERT INTO admin_accounts (id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at)
           VALUES (?, ?, ?, 'superadmin', ?, ?, ?, ?, ?)`
        )
          .bind(id, email, name, hash, salt, now, now, now)
          .run();

        const { token } = await createAdminSessionD1(env.DB, id);
        const created: AdminAccountPublic = {
          id,
          email,
          name,
          source: 'db',
          createdAt: now,
          updatedAt: now,
        };
        return jsonResponse({ admin: created, adminToken: token }, 201, {
          'Set-Cookie': buildAdminSessionCookie(token, isHttpsRequest(request)),
        });
      }

      // POST /api/admin/auth/login
      if (pathname === '/api/admin/auth/login' && method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const email = normalizeEmail(body.email);
        const password = typeof body.password === 'string' ? body.password : '';
        if (!email || !password) {
          return jsonResponse({ error: 'Masukkan email dan kata sandi admin.' }, 400);
        }

        const adminLoginKey = `admin:${email}`;
        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS login_attempts (
            id TEXT PRIMARY KEY,
            whatsapp TEXT NOT NULL,
            ip TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
          )`
        ).run();
        const adminLoginWindowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
        const adminAttemptRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM login_attempts WHERE whatsapp = ? AND created_at >= ?'
        )
          .bind(adminLoginKey, adminLoginWindowStart)
          .first<{ cnt: number }>();
        if ((adminAttemptRow?.cnt ?? 0) >= 10) {
          return jsonResponse(
            { error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit ya.' },
            429
          );
        }

        let admin = await env.DB.prepare(
          'SELECT id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at FROM admin_accounts WHERE email = ? LIMIT 1'
        )
          .bind(email)
          .first<AdminAccountRow>();

        let valid = false;
        let usedEnv = false;
        if (admin) {
          valid = await verifyPassword(password, admin.password_hash, admin.password_salt);
        }

        if (!valid && env.ADMIN_PASSWORD?.trim()) {
          const envEmail = normalizeEmail(env.ADMIN_EMAIL || 'admin@prpintar.id') || 'admin@prpintar.id';
          const enc = new TextEncoder();
          const emailMatch = email === envEmail;
          const passMatch = timingSafeEqualBytes(
            enc.encode(password),
            enc.encode(env.ADMIN_PASSWORD.trim())
          );
          if (emailMatch && passMatch) {
            const { hash, salt } = await hashPassword(password);
            const now = new Date().toISOString();
            if (!admin) {
              const id = randomId('adm');
              await env.DB.prepare(
                `INSERT INTO admin_accounts (id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at)
                 VALUES (?, ?, 'Super Admin', 'superadmin', ?, ?, ?, ?, ?)`
              )
                .bind(id, envEmail, hash, salt, now, now, now)
                .run();
              admin = {
                id,
                email: envEmail,
                name: 'Super Admin',
                role: 'superadmin',
                password_hash: hash,
                password_salt: salt,
                created_at: now,
                updated_at: now,
                last_login_at: now,
              };
            } else {
              await env.DB.prepare(
                'UPDATE admin_accounts SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?'
              )
                .bind(hash, salt, now, admin.id)
                .run();
            }
            valid = true;
            usedEnv = true;
          }
        }

        if (!admin || !valid) {
          await env.DB.prepare(
            'INSERT INTO login_attempts (id, whatsapp, ip, created_at) VALUES (?, ?, ?, ?)'
          )
            .bind(
              randomId('lga'),
              adminLoginKey,
              request.headers.get('cf-connecting-ip') || '',
              new Date().toISOString()
            )
            .run();
          return jsonResponse({ error: 'Email atau kata sandi admin salah.' }, 401);
        }

        await env.DB.prepare('DELETE FROM login_attempts WHERE whatsapp = ?')
          .bind(adminLoginKey)
          .run();

        const { token, now } = await createAdminSessionD1(env.DB, admin.id);
        return jsonResponse(
          {
            admin: mapAdminRow({ ...admin, updated_at: now }, usedEnv ? 'env' : 'db'),
            adminToken: token,
          },
          200,
          {
            'Set-Cookie': buildAdminSessionCookie(token, isHttpsRequest(request)),
          }
        );
      }

      // POST /api/admin/auth/logout
      if (pathname === '/api/admin/auth/logout' && method === 'POST') {
        const token = extractAdminToken({
          authorization: request.headers.get('authorization'),
          cookie: request.headers.get('cookie'),
        });
        if (token) {
          const tokenHash = await sha256Hex(token);
          await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?')
            .bind(tokenHash)
            .run()
            .catch(() => {});
        }
        return jsonResponse({ ok: true }, 200, {
          'Set-Cookie': buildClearAdminCookie(isHttpsRequest(request)),
        });
      }

      // POST /api/admin/auth/password
      if (pathname === '/api/admin/auth/password' && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        const nextName = sanitizeText(body.name ?? admin.name, 60);
        const nextEmail = body.email !== undefined ? normalizeEmail(body.email) : admin.email;

        if (!nextEmail) {
          return jsonResponse({ error: 'Format email tidak valid.' }, 400);
        }
        if (nextName.length < 2) {
          return jsonResponse({ error: 'Nama minimal 2 karakter.' }, 400);
        }

        const okCurrent = await verifyPassword(currentPassword, admin.password_hash, admin.password_salt);
        if (!okCurrent) {
          return jsonResponse({ error: 'Kata sandi saat ini tidak cocok.' }, 400);
        }

        let passwordHash = admin.password_hash;
        let passwordSalt = admin.password_salt;
        if (newPassword) {
          if (newPassword.length < 8 || newPassword.length > 128) {
            return jsonResponse({ error: 'Kata sandi baru minimal 8 karakter.' }, 400);
          }
          const hashed = await hashPassword(newPassword);
          passwordHash = hashed.hash;
          passwordSalt = hashed.salt;
        }

        const now = new Date().toISOString();
        try {
          await env.DB.prepare(
            `UPDATE admin_accounts
             SET name = ?, email = ?, password_hash = ?, password_salt = ?, updated_at = ?
             WHERE id = ?`
          )
            .bind(nextName, nextEmail, passwordHash, passwordSalt, now, admin.id)
            .run();
        } catch {
          return jsonResponse({ error: 'Email sudah digunakan oleh admin lain.' }, 409);
        }

        return jsonResponse({
          admin: mapAdminRow({ ...admin, name: nextName, email: nextEmail, updated_at: now }),
        });
      }

      // GET /api/admin/overview
      if (pathname === '/api/admin/overview' && method === 'GET') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);

        const todayWib = getWibDayKey();
        const studentAgg = await env.DB.prepare(
          `SELECT COUNT(*) AS totalMembers,
                  COALESCE(SUM(coins), 0) AS totalCoinsInCirculation,
                  COALESCE(SUM(paid_coins), 0) AS totalPaidCoins,
                  COALESCE(SUM(free_coins), 0) AS totalFreeCoins
           FROM students`
        ).first<{
          totalMembers: number;
          totalCoinsInCirculation: number;
          totalPaidCoins: number;
          totalFreeCoins: number;
        }>();

        const newTodayRow = await env.DB.prepare(
          'SELECT COUNT(*) AS cnt FROM students WHERE substr(created_at, 1, 10) = ?'
        )
          .bind(todayWib)
          .first<{ cnt: number }>();

        const invoiceAgg = await env.DB.prepare(
          `SELECT COUNT(*) AS totalInvoices,
                  SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paidInvoices,
                  SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingInvoices,
                  SUM(CASE WHEN status IN ('expired', 'failed') THEN 1 ELSE 0 END) AS expiredOrFailedInvoices,
                  COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_idr ELSE 0 END), 0) AS totalRevenueIdr,
                  COALESCE(SUM(CASE WHEN status = 'paid' AND substr(COALESCE(paid_at, created_at), 1, 10) = ? THEN amount_idr ELSE 0 END), 0) AS revenueTodayIdr
           FROM payment_orders`
        )
          .bind(todayWib)
          .first<{
            totalInvoices: number;
            paidInvoices: number;
            pendingInvoices: number;
            expiredOrFailedInvoices: number;
            totalRevenueIdr: number;
            revenueTodayIdr: number;
          }>();

        const hwAgg = await env.DB.prepare(
          `SELECT COUNT(*) AS totalHomeworkSolved FROM homework_sessions WHERE status = 'done'`
        ).first<{ totalHomeworkSolved: number }>();

        const adAgg = await env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM ad_reward_sessions WHERE day_key = ? AND status = 'claimed'`
        )
          .bind(todayWib)
          .first<{ cnt: number }>();

        const stats: AdminOverviewStats = {
          totalMembers: studentAgg?.totalMembers ?? 0,
          newMembersToday: newTodayRow?.cnt ?? 0,
          totalRevenueIdr: invoiceAgg?.totalRevenueIdr ?? 0,
          revenueTodayIdr: invoiceAgg?.revenueTodayIdr ?? 0,
          totalInvoices: invoiceAgg?.totalInvoices ?? 0,
          paidInvoices: invoiceAgg?.paidInvoices ?? 0,
          pendingInvoices: invoiceAgg?.pendingInvoices ?? 0,
          expiredOrFailedInvoices: invoiceAgg?.expiredOrFailedInvoices ?? 0,
          totalHomeworkSolved: hwAgg?.totalHomeworkSolved ?? 0,
          totalCoinsInCirculation: studentAgg?.totalCoinsInCirculation ?? 0,
          totalPaidCoins: studentAgg?.totalPaidCoins ?? 0,
          totalFreeCoins: studentAgg?.totalFreeCoins ?? 0,
          adClaimsToday: adAgg?.cnt ?? 0,
        };

        const { results: recentInvoiceRows } = await env.DB.prepare(
          `SELECT p.*, s.name AS student_name, s.whatsapp AS student_whatsapp, s.grade_label AS student_grade
           FROM payment_orders p
           LEFT JOIN students s ON s.id = p.student_id
           ORDER BY p.created_at DESC
           LIMIT 6`
        ).all<
          PaymentOrderRow & {
            student_name: string | null;
            student_whatsapp: string | null;
            student_grade: string | null;
          }
        >();

        const recentInvoices: AdminInvoiceRecord[] = recentInvoiceRows.map((row) => ({
          ...mapPaymentOrderRow(row),
          studentName: row.student_name || 'Member Dihapus',
          studentWhatsApp: row.student_whatsapp || null,
          studentGradeLabel: row.student_grade || '-',
        }));

        const { results: recentMemberRows } = await env.DB.prepare(
          `SELECT s.id, s.name, s.whatsapp, s.grade_label, s.stage, s.fase, s.coins, s.free_coins, s.paid_coins, s.created_at, s.updated_at,
                  (SELECT COUNT(*) FROM homework_sessions h WHERE h.student_id = s.id) AS homework_count,
                  (SELECT COUNT(*) FROM payment_orders p WHERE p.student_id = s.id AND p.status = 'paid') AS paid_orders_count,
                  (SELECT COALESCE(SUM(amount_idr), 0) FROM payment_orders p WHERE p.student_id = s.id AND p.status = 'paid') AS total_spent_idr
           FROM students s
           ORDER BY s.created_at DESC
           LIMIT 6`
        ).all<{
          id: string;
          name: string;
          whatsapp: string | null;
          grade_label: string;
          stage: 'SD' | 'SMP' | 'SMA' | 'SMK';
          fase: string;
          coins: number;
          free_coins: number;
          paid_coins: number;
          created_at: string;
          updated_at: string;
          homework_count: number;
          paid_orders_count: number;
          total_spent_idr: number;
        }>();

        const recentMembers: AdminMemberRecord[] = recentMemberRows.map((r) => ({
          id: r.id,
          name: r.name,
          whatsapp: r.whatsapp || null,
          gradeLabel: r.grade_label,
          stage: r.stage,
          fase: r.fase,
          coins: r.coins,
          freeCoins: r.free_coins ?? 0,
          paidCoins: r.paid_coins ?? 0,
          isAdFree: (r.paid_coins ?? 0) > 0,
          homeworkCount: r.homework_count ?? 0,
          paidOrderCount: r.paid_orders_count ?? 0,
          totalSpentIdr: r.total_spent_idr ?? 0,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }));

        const storedSettings = await loadStoredAppSettings(env.DB);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        return jsonResponse({
          stats,
          recentInvoices,
          recentMembers,
          paymentMode: getPaymentGatewayMode(bpEnv),
          aiMode: getCloudflareAIMode(env),
        });
      }

      // GET /api/admin/members
      if (pathname === '/api/admin/members' && method === 'GET') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);

        const q = sanitizeText(url.searchParams.get('q'), 80).toLowerCase();
        const stage = sanitizeText(url.searchParams.get('stage'), 10).toUpperCase();

        const whereParts: string[] = [];
        const binds: unknown[] = [];
        if (stage && ['SD', 'SMP', 'SMA', 'SMK'].includes(stage)) {
          whereParts.push('s.stage = ?');
          binds.push(stage);
        }
        if (q) {
          whereParts.push('(LOWER(s.name) LIKE ? OR LOWER(COALESCE(s.whatsapp, \'\')) LIKE ? OR LOWER(s.grade_label) LIKE ?)');
          const like = `%${q}%`;
          binds.push(like, like, like);
        }
        const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

        const { results } = await env.DB.prepare(
          `SELECT s.id, s.name, s.whatsapp, s.grade_raw, s.grade_label, s.stage, s.fase, s.coins, s.free_coins, s.paid_coins, s.created_at, s.updated_at,
                  (SELECT COUNT(*) FROM homework_sessions h WHERE h.student_id = s.id) AS homework_count,
                  (SELECT COUNT(*) FROM payment_orders p WHERE p.student_id = s.id AND p.status = 'paid') AS paid_orders_count,
                  (SELECT COALESCE(SUM(amount_idr), 0) FROM payment_orders p WHERE p.student_id = s.id AND p.status = 'paid') AS total_spent_idr
           FROM students s
           ${whereSql}
           ORDER BY s.created_at DESC
           LIMIT 200`
        )
          .bind(...binds)
          .all<{
            id: string;
            name: string;
            whatsapp: string | null;
            grade_raw: string;
            grade_label: string;
            stage: 'SD' | 'SMP' | 'SMA' | 'SMK';
            fase: string;
            coins: number;
            free_coins: number;
            paid_coins: number;
            created_at: string;
            updated_at: string;
            homework_count: number;
            paid_orders_count: number;
            total_spent_idr: number;
          }>();

        const items: AdminMemberRecord[] = results.map((r) => ({
          id: r.id,
          name: r.name,
          whatsapp: r.whatsapp || null,
          gradeRaw: r.grade_raw,
          gradeLabel: r.grade_label,
          stage: r.stage,
          fase: r.fase,
          coins: r.coins,
          freeCoins: r.free_coins ?? 0,
          paidCoins: r.paid_coins ?? 0,
          isAdFree: (r.paid_coins ?? 0) > 0,
          homeworkCount: r.homework_count ?? 0,
          paidOrderCount: r.paid_orders_count ?? 0,
          totalSpentIdr: r.total_spent_idr ?? 0,
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }));

        return jsonResponse({ items, total: items.length });
      }

      // POST /api/admin/members (Create new customer/student)
      if (pathname === '/api/admin/members' && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const name = sanitizeText(body.name, 60);
        const gradeRaw = sanitizeText(body.grade, 60);
        const whatsapp = normalizeWhatsApp(body.whatsapp);
        const password = typeof body.password === 'string' ? body.password : '';
        const storedSettings = await loadStoredAppSettings(env.DB);
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const freeCoins = clampInt(
          body.freeCoins,
          0,
          100_000,
          body.freeCoins === undefined ? runtime.welcomeBonusCoins : 0
        );
        const paidCoins = clampInt(body.paidCoins, 0, 100_000, 0);
        const totalCoins = freeCoins + paidCoins;

        if (name.length < 2) {
          return jsonResponse({ error: 'Nama pelanggan minimal 2 karakter.' }, 400);
        }
        if (gradeRaw.length < 1) {
          return jsonResponse({ error: 'Pilih kelas / jenjang pelanggan terlebih dahulu.' }, 400);
        }
        if (!whatsapp) {
          return jsonResponse({ error: 'Nomor WhatsApp tidak valid. Contoh: 081234567890' }, 400);
        }
        if (password.length < 6 || password.length > 100) {
          return jsonResponse({ error: 'Kata sandi minimal 6 karakter.' }, 400);
        }

        const existingWa = await env.DB.prepare('SELECT id FROM students WHERE whatsapp = ? LIMIT 1')
          .bind(whatsapp)
          .first<{ id: string }>();
        if (existingWa) {
          return jsonResponse({ error: 'Nomor WhatsApp ini sudah terdaftar pada pelanggan lain.' }, 409);
        }

        const curriculum = resolveCurriculum(gradeRaw);
        const { hash, salt } = await hashPassword(password);
        const id = randomId('std');
        const now = new Date().toISOString();

        await env.DB.prepare(
          `INSERT INTO students (
            id, name, whatsapp, password_hash, password_salt, grade_raw, stage, fase,
            grade_label, smk_major, subjects_json, coins, free_coins, paid_coins,
            session_token_hash, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
        )
          .bind(
            id,
            name,
            whatsapp,
            hash,
            salt,
            gradeRaw,
            curriculum.stage,
            curriculum.fase,
            curriculum.gradeLabel,
            curriculum.smkMajor,
            JSON.stringify(curriculum.subjects),
            totalCoins,
            freeCoins,
            paidCoins,
            now,
            now
          )
          .run();

        if (totalCoins > 0) {
          await insertCoinTx(env.DB, {
            studentId: id,
            type: 'admin_adjust',
            amount: totalCoins,
            balanceAfter: totalCoins,
            description: `Saldo awal pendaftaran oleh Admin (${paidCoins} Beli · ${freeCoins} Gratis)`,
            createdAt: now,
          });
        }

        const member: AdminMemberRecord = {
          id,
          name,
          whatsapp,
          gradeRaw,
          gradeLabel: curriculum.gradeLabel,
          stage: curriculum.stage,
          fase: curriculum.fase,
          coins: totalCoins,
          freeCoins,
          paidCoins,
          isAdFree: paidCoins > 0,
          homeworkCount: 0,
          paidOrderCount: 0,
          totalSpentIdr: 0,
          createdAt: now,
          updatedAt: now,
        };
        return jsonResponse({ member }, 201);
      }

      // GET / PUT / DELETE /api/admin/members/:id
      const adminMemberMatch = pathname.match(/^\/api\/admin\/members\/([^/]+)$/);
      if (adminMemberMatch) {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const memberId = decodeURIComponent(adminMemberMatch[1]);

        if (method === 'GET') {
          const studentRow = await env.DB.prepare(
            'SELECT id, name, whatsapp, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, free_coins, paid_coins, created_at, updated_at FROM students WHERE id = ? LIMIT 1'
          )
            .bind(memberId)
            .first<StudentRow>();
          if (!studentRow) return jsonResponse({ error: 'Member tidak ditemukan.' }, 404);

          const { results: txRows } = await env.DB.prepare(
            'SELECT id, student_id, type, amount, balance_after, description, package_id, payment_method, price_idr, is_sandbox, created_at FROM coin_transactions WHERE student_id = ? ORDER BY created_at DESC LIMIT 40'
          )
            .bind(memberId)
            .all<CoinTxRow>();

          const { results: orderRows } = await env.DB.prepare(
            'SELECT * FROM payment_orders WHERE student_id = ? ORDER BY created_at DESC LIMIT 30'
          )
            .bind(memberId)
            .all<PaymentOrderRow>();

          const { results: hwRows } = await env.DB.prepare(
            'SELECT id, student_id, subject, input_mode, question_text, status, coins_spent, created_at FROM homework_sessions WHERE student_id = ? ORDER BY created_at DESC LIMIT 30'
          )
            .bind(memberId)
            .all<{
              id: string;
              student_id: string;
              subject: string;
              input_mode: HomeworkInputMode;
              question_text: string;
              status: 'processing' | 'done' | 'error';
              coins_spent: number;
              created_at: string;
            }>();

          const hwCountRow = await env.DB.prepare(
            'SELECT COUNT(*) AS cnt FROM homework_sessions WHERE student_id = ?'
          )
            .bind(memberId)
            .first<{ cnt: number }>();

          const homework: AdminHomeworkSummary[] = hwRows.map((h) => ({
            id: h.id,
            studentId: h.student_id,
            subject: h.subject,
            inputMode: h.input_mode,
            questionText: h.question_text,
            status: h.status,
            coinsSpent: h.coins_spent ?? 0,
            createdAt: h.created_at,
          }));

          return jsonResponse({
            member: mapStudentRow(studentRow),
            homeworkCount: hwCountRow?.cnt ?? 0,
            homework,
            transactions: txRows.map(mapCoinTxRow),
            invoices: orderRows.map(mapPaymentOrderRow),
          });
        }

        if (method === 'PUT' || method === 'PATCH') {
          const existing = await env.DB.prepare(
            'SELECT id, name, whatsapp, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, free_coins, paid_coins, created_at, updated_at FROM students WHERE id = ? LIMIT 1'
          )
            .bind(memberId)
            .first<StudentRow>();
          if (!existing) return jsonResponse({ error: 'Pelanggan tidak ditemukan.' }, 404);

          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const name = sanitizeText(body.name ?? existing.name, 60);
          const gradeRaw = sanitizeText(body.grade ?? existing.grade_raw, 60);
          if (name.length < 2) {
            return jsonResponse({ error: 'Nama pelanggan minimal 2 karakter.' }, 400);
          }
          if (gradeRaw.length < 1) {
            return jsonResponse({ error: 'Kelas pelanggan tidak boleh kosong.' }, 400);
          }

          let nextWhatsapp: string | null = existing.whatsapp ?? null;
          if (body.whatsapp !== undefined) {
            const rawWa = typeof body.whatsapp === 'string' ? body.whatsapp.trim() : '';
            if (!rawWa) {
              nextWhatsapp = null;
            } else {
              const normalized = normalizeWhatsApp(rawWa);
              if (!normalized) {
                return jsonResponse(
                  { error: 'Nomor WhatsApp tidak valid. Contoh: 081234567890' },
                  400
                );
              }
              const conflict = await env.DB.prepare(
                'SELECT id FROM students WHERE whatsapp = ? AND id != ? LIMIT 1'
              )
                .bind(normalized, memberId)
                .first<{ id: string }>();
              if (conflict) {
                return jsonResponse(
                  { error: 'Nomor WhatsApp sudah dipakai oleh pelanggan lain.' },
                  409
                );
              }
              nextWhatsapp = normalized;
            }
          }

          const curriculum = resolveCurriculum(gradeRaw);
          const now = new Date().toISOString();

          await env.DB.prepare(
            `UPDATE students
             SET name = ?, whatsapp = ?, grade_raw = ?, stage = ?, fase = ?, grade_label = ?, smk_major = ?, subjects_json = ?, updated_at = ?
             WHERE id = ?`
          )
            .bind(
              name,
              nextWhatsapp,
              gradeRaw,
              curriculum.stage,
              curriculum.fase,
              curriculum.gradeLabel,
              curriculum.smkMajor,
              JSON.stringify(curriculum.subjects),
              now,
              memberId
            )
            .run();

          return jsonResponse({
            member: mapStudentRow({
              ...existing,
              name,
              whatsapp: nextWhatsapp,
              grade_raw: gradeRaw,
              stage: curriculum.stage,
              fase: curriculum.fase,
              grade_label: curriculum.gradeLabel,
              smk_major: curriculum.smkMajor,
              subjects_json: JSON.stringify(curriculum.subjects),
              updated_at: now,
            }),
          });
        }

        if (method === 'DELETE') {
          const existing = await env.DB.prepare('SELECT id FROM students WHERE id = ? LIMIT 1')
            .bind(memberId)
            .first<{ id: string }>();
          if (!existing) return jsonResponse({ error: 'Pelanggan tidak ditemukan.' }, 404);

          const { results: hwImages } = await env.DB.prepare(
            'SELECT image_key FROM homework_sessions WHERE student_id = ? AND image_key IS NOT NULL'
          )
            .bind(memberId)
            .all<{ image_key: string }>();

          if (env.IMAGES_BUCKET) {
            for (const row of hwImages) {
              if (row.image_key && isValidImageKey(row.image_key)) {
                await env.IMAGES_BUCKET.delete(row.image_key).catch(() => {});
              }
            }
          }

          await env.DB.prepare('DELETE FROM homework_images WHERE student_id = ?')
            .bind(memberId)
            .run()
            .catch(() => {});
          await env.DB.prepare('DELETE FROM homework_sessions WHERE student_id = ?')
            .bind(memberId)
            .run()
            .catch(() => {});
          await env.DB.prepare('DELETE FROM coin_transactions WHERE student_id = ?')
            .bind(memberId)
            .run()
            .catch(() => {});
          await env.DB.prepare('DELETE FROM payment_orders WHERE student_id = ?')
            .bind(memberId)
            .run()
            .catch(() => {});
          await env.DB.prepare('DELETE FROM ad_reward_sessions WHERE student_id = ?')
            .bind(memberId)
            .run()
            .catch(() => {});
          await ensurePasswordResetTable(env.DB);
          await env.DB.prepare('DELETE FROM password_reset_codes WHERE student_id = ?')
            .bind(memberId)
            .run()
            .catch(() => {});
          await env.DB.prepare('DELETE FROM students WHERE id = ?').bind(memberId).run();

          return jsonResponse({ ok: true });
        }
      }

      // DELETE /api/admin/homework/:id (Admin delete homework session & photo)
      const adminHwMatch = pathname.match(/^\/api\/admin\/homework\/([^/]+)$/);
      if (adminHwMatch && method === 'DELETE') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const hwId = decodeURIComponent(adminHwMatch[1]);
        const row = await env.DB.prepare(
          'SELECT id, student_id, image_key FROM homework_sessions WHERE id = ? LIMIT 1'
        )
          .bind(hwId)
          .first<{ id: string; student_id: string; image_key: string | null }>();
        if (!row) return jsonResponse({ error: 'Riwayat PR tidak ditemukan.' }, 404);

        if (row.image_key && isValidImageKey(row.image_key)) {
          if (env.IMAGES_BUCKET) {
            await env.IMAGES_BUCKET.delete(row.image_key).catch(() => {});
          }
          await env.DB.prepare('DELETE FROM homework_images WHERE image_key = ?')
            .bind(row.image_key)
            .run()
            .catch(() => {});
        }
        await env.DB.prepare('DELETE FROM homework_sessions WHERE id = ?').bind(hwId).run();
        return jsonResponse({ ok: true });
      }

      // POST /api/admin/members/:id/coins
      const adminMemberCoinsMatch = pathname.match(/^\/api\/admin\/members\/([^/]+)\/coins$/);
      if (adminMemberCoinsMatch && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const memberId = decodeURIComponent(adminMemberCoinsMatch[1]);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const delta = Math.round(Number(body.delta));
        const bucket = body.bucket === 'paid' ? 'paid' : 'free';
        const note = sanitizeText(body.note ?? body.reason, 140) || 'Penyesuaian oleh Admin';

        if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 50_000) {
          return jsonResponse({ error: 'Jumlah penyesuaian koin harus antara -50.000 s/d +50.000 (tidak boleh 0).' }, 400);
        }

        const studentRow = await env.DB.prepare(
          'SELECT id, name, whatsapp, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, free_coins, paid_coins, created_at, updated_at FROM students WHERE id = ? LIMIT 1'
        )
          .bind(memberId)
          .first<StudentRow>();
        if (!studentRow) return jsonResponse({ error: 'Member tidak ditemukan.' }, 404);

        const curPaid = Math.max(0, studentRow.paid_coins ?? 0);
        const curFree = Math.max(0, studentRow.free_coins ?? Math.max(0, studentRow.coins - curPaid));
        let nextPaid = curPaid;
        let nextFree = curFree;
        if (bucket === 'paid') {
          nextPaid = Math.max(0, curPaid + delta);
        } else {
          nextFree = Math.max(0, curFree + delta);
        }
        const nextTotal = nextPaid + nextFree;
        const actualDelta = nextTotal - studentRow.coins;
        const now = new Date().toISOString();

        await env.DB.prepare(
          'UPDATE students SET coins = ?, free_coins = ?, paid_coins = ?, updated_at = ? WHERE id = ?'
        )
          .bind(nextTotal, nextFree, nextPaid, now, memberId)
          .run();

        const tx = await insertCoinTx(env.DB, {
          studentId: memberId,
          type: 'admin_adjust',
          amount: actualDelta,
          balanceAfter: nextTotal,
          description: `[Admin ${bucket === 'paid' ? 'Koin Beli' : 'Koin Gratis'}] ${note} (${actualDelta >= 0 ? '+' : ''}${actualDelta} Koin)`,
          createdAt: now,
        });

        return jsonResponse({
          member: mapStudentRow({
            ...studentRow,
            coins: nextTotal,
            free_coins: nextFree,
            paid_coins: nextPaid,
            updated_at: now,
          }),
          transaction: tx,
        });
      }

      // POST /api/admin/members/:id/password
      const adminMemberPwMatch = pathname.match(/^\/api\/admin\/members\/([^/]+)\/password$/);
      if (adminMemberPwMatch && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const memberId = decodeURIComponent(adminMemberPwMatch[1]);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
        if (newPassword.length < 6 || newPassword.length > 100) {
          return jsonResponse({ error: 'Kata sandi baru minimal 6 karakter.' }, 400);
        }
        const existing = await env.DB.prepare('SELECT id FROM students WHERE id = ? LIMIT 1')
          .bind(memberId)
          .first<{ id: string }>();
        if (!existing) return jsonResponse({ error: 'Member tidak ditemukan.' }, 404);

        const { hash, salt } = await hashPassword(newPassword);
        const now = new Date().toISOString();
        await env.DB.prepare(
          'UPDATE students SET password_hash = ?, password_salt = ?, session_token_hash = NULL, updated_at = ? WHERE id = ?'
        )
          .bind(hash, salt, now, memberId)
          .run();

        return jsonResponse({ ok: true });
      }

      // GET /api/admin/invoices
      if (pathname === '/api/admin/invoices' && method === 'GET') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);

        const statusFilter = sanitizeText(url.searchParams.get('status'), 20).toLowerCase();
        const q = sanitizeText(url.searchParams.get('q'), 80).toLowerCase();

        const whereParts: string[] = [];
        const binds: unknown[] = [];
        if (statusFilter && ['pending', 'paid', 'expired', 'failed'].includes(statusFilter)) {
          whereParts.push('p.status = ?');
          binds.push(statusFilter);
        }
        if (q) {
          whereParts.push(
            "(LOWER(p.partner_ref) LIKE ? OR LOWER(COALESCE(p.external_ref, '')) LIKE ? OR LOWER(p.package_name) LIKE ? OR LOWER(COALESCE(s.name, '')) LIKE ? OR LOWER(COALESCE(s.whatsapp, '')) LIKE ?)"
          );
          const like = `%${q}%`;
          binds.push(like, like, like, like, like);
        }
        const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

        const { results } = await env.DB.prepare(
          `SELECT p.*, s.name AS student_name, s.whatsapp AS student_whatsapp, s.grade_label AS student_grade
           FROM payment_orders p
           LEFT JOIN students s ON s.id = p.student_id
           ${whereSql}
           ORDER BY p.created_at DESC
           LIMIT 250`
        )
          .bind(...binds)
          .all<
            PaymentOrderRow & {
              student_name: string | null;
              student_whatsapp: string | null;
              student_grade: string | null;
            }
          >();

        const items: AdminInvoiceRecord[] = results.map((row) => ({
          ...mapPaymentOrderRow(row),
          studentName: row.student_name || 'Member Dihapus',
          studentWhatsApp: row.student_whatsapp || null,
          studentGradeLabel: row.student_grade || '-',
        }));

        return jsonResponse({ items, total: items.length });
      }

      // POST /api/admin/invoices (Create manual invoice)
      if (pathname === '/api/admin/invoices' && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);

        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const studentId = sanitizeText(body.studentId, 80);
        const packageId = sanitizeText(body.packageId, 40) || 'manual';
        const packageName = sanitizeText(body.packageName, 80);
        const coins = clampInt(body.coins, 1, 100_000, 0);
        const amountIdr = clampInt(body.amountIdr, 1000, 100_000_000, 0);
        const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);
        const statusRaw = sanitizeText(body.status, 20) || 'pending';
        const externalRef = sanitizeText(body.externalRef, 120) || null;

        if (!studentId) {
          return jsonResponse({ error: 'Pilih pelanggan untuk invoice ini.' }, 400);
        }
        if (packageName.length < 2) {
          return jsonResponse({ error: 'Nama paket minimal 2 karakter.' }, 400);
        }
        if (coins < 1) {
          return jsonResponse({ error: 'Jumlah koin minimal 1.' }, 400);
        }
        if (amountIdr < 1000) {
          return jsonResponse({ error: 'Nominal pembayaran minimal Rp 1.000.' }, 400);
        }
        if (!isValidPaymentMethod(paymentMethodRaw)) {
          return jsonResponse({ error: 'Metode pembayaran tidak valid.' }, 400);
        }
        if (
          statusRaw !== 'pending' &&
          statusRaw !== 'paid' &&
          statusRaw !== 'expired' &&
          statusRaw !== 'failed'
        ) {
          return jsonResponse({ error: 'Status invoice tidak valid.' }, 400);
        }

        const student = await env.DB.prepare(
          'SELECT id, name, whatsapp, grade_label FROM students WHERE id = ? LIMIT 1'
        )
          .bind(studentId)
          .first<{ id: string; name: string; whatsapp: string | null; grade_label: string }>();
        if (!student) {
          return jsonResponse({ error: 'Pelanggan tidak ditemukan.' }, 404);
        }

        const orderId = randomId('ord');
        const partnerRef = `GL-ADM-${Date.now()}-${orderId.slice(-5).toUpperCase()}`;
        const now = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const initialStatus: PaymentOrderStatus = statusRaw === 'paid' ? 'pending' : statusRaw;

        await env.DB.prepare(
          `INSERT INTO payment_orders (
            id, partner_ref, external_ref, student_id, package_id, package_name,
            coins, amount_idr, payment_method, provider, status,
            is_sandbox, expires_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sandbox', ?, 0, ?, ?, ?)`
        )
          .bind(
            orderId,
            partnerRef,
            externalRef || partnerRef,
            student.id,
            packageId,
            packageName,
            coins,
            amountIdr,
            paymentMethodRaw,
            initialStatus,
            expiresAt,
            now,
            now
          )
          .run();

        let credited = false;
        const createdRow = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ? LIMIT 1')
          .bind(orderId)
          .first<PaymentOrderRow>();
        if (statusRaw === 'paid' && createdRow) {
          const settled = await settleOrderAsPaid(env.DB, createdRow);
          credited = settled.settled;
        }
        const finalRow = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ? LIMIT 1')
          .bind(orderId)
          .first<PaymentOrderRow>();

        const order: AdminInvoiceRecord | null = finalRow
          ? {
              ...mapPaymentOrderRow(finalRow),
              studentName: student.name,
              studentWhatsApp: student.whatsapp || null,
              studentGradeLabel: student.grade_label || '-',
            }
          : null;

        return jsonResponse({ order, credited }, 201);
      }

      // PUT / DELETE /api/admin/invoices/:id
      const adminInvoiceItemMatch = pathname.match(/^\/api\/admin\/invoices\/([^/]+)$/);
      if (adminInvoiceItemMatch) {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const orderId = decodeURIComponent(adminInvoiceItemMatch[1]);

        if (method === 'PUT' || method === 'PATCH') {
          const existing = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ? LIMIT 1')
            .bind(orderId)
            .first<PaymentOrderRow>();
          if (!existing) return jsonResponse({ error: 'Invoice tidak ditemukan.' }, 404);

          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const packageName = sanitizeText(body.packageName ?? existing.package_name, 80);
          const coins = clampInt(body.coins, 1, 100_000, existing.coins);
          const amountIdr = clampInt(body.amountIdr, 1000, 100_000_000, existing.amount_idr);
          const paymentMethodRaw = sanitizeText(
            body.paymentMethod ?? existing.payment_method,
            20
          );
          const targetStatus = sanitizeText(body.status ?? existing.status, 20);
          const externalRef =
            body.externalRef !== undefined
              ? sanitizeText(body.externalRef, 120) || null
              : existing.external_ref;

          if (packageName.length < 2) {
            return jsonResponse({ error: 'Nama paket minimal 2 karakter.' }, 400);
          }
          if (!isValidPaymentMethod(paymentMethodRaw)) {
            return jsonResponse({ error: 'Metode pembayaran tidak valid.' }, 400);
          }
          if (
            targetStatus !== 'pending' &&
            targetStatus !== 'paid' &&
            targetStatus !== 'expired' &&
            targetStatus !== 'failed'
          ) {
            return jsonResponse({ error: 'Status invoice tidak valid.' }, 400);
          }

          const now = new Date().toISOString();
          let credited = false;

          if (existing.status === 'paid' && targetStatus !== 'paid') {
            return jsonResponse(
              { error: 'Status invoice yang sudah lunas tidak dapat dikembalikan ke belum lunas.' },
              400
            );
          }

          const nextCoins = existing.status === 'paid' ? existing.coins : coins;
          await env.DB.prepare(
            `UPDATE payment_orders
             SET package_name = ?, coins = ?, amount_idr = ?, payment_method = ?, external_ref = ?, updated_at = ?
             WHERE id = ?`
          )
            .bind(packageName, nextCoins, amountIdr, paymentMethodRaw, externalRef, now, orderId)
            .run();

          if (existing.status !== 'paid' && targetStatus === 'paid') {
            if (existing.status !== 'pending') {
              await env.DB.prepare(
                "UPDATE payment_orders SET status = 'pending' WHERE id = ? AND status != 'paid'"
              )
                .bind(orderId)
                .run();
            }
            const refreshedForSettle = await env.DB.prepare(
              'SELECT * FROM payment_orders WHERE id = ? LIMIT 1'
            )
              .bind(orderId)
              .first<PaymentOrderRow>();
            if (refreshedForSettle) {
              const settled = await settleOrderAsPaid(env.DB, {
                ...refreshedForSettle,
                status: 'pending',
              });
              credited = settled.settled;
            }
          } else if (existing.status !== targetStatus) {
            await env.DB.prepare('UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ?')
              .bind(targetStatus, now, orderId)
              .run();
          }

          const finalRow = await env.DB.prepare(
            `SELECT p.*, s.name AS student_name, s.whatsapp AS student_whatsapp, s.grade_label AS student_grade
             FROM payment_orders p
             LEFT JOIN students s ON s.id = p.student_id
             WHERE p.id = ? LIMIT 1`
          )
            .bind(orderId)
            .first<
              PaymentOrderRow & {
                student_name: string | null;
                student_whatsapp: string | null;
                student_grade: string | null;
              }
            >();

          const order: AdminInvoiceRecord | null = finalRow
            ? {
                ...mapPaymentOrderRow(finalRow),
                studentName: finalRow.student_name || 'Member Dihapus',
                studentWhatsApp: finalRow.student_whatsapp || null,
                studentGradeLabel: finalRow.student_grade || '-',
              }
            : null;
          return jsonResponse({ order, credited });
        }

        if (method === 'DELETE') {
          const existing = await env.DB.prepare('SELECT id FROM payment_orders WHERE id = ? LIMIT 1')
            .bind(orderId)
            .first<{ id: string }>();
          if (!existing) return jsonResponse({ error: 'Invoice tidak ditemukan.' }, 404);
          await env.DB.prepare('DELETE FROM payment_orders WHERE id = ?').bind(orderId).run();
          return jsonResponse({ ok: true });
        }
      }

      // POST /api/admin/invoices/:id/sync
      const adminInvoiceSyncMatch = pathname.match(/^\/api\/admin\/invoices\/([^/]+)\/sync$/);
      if (adminInvoiceSyncMatch && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const orderId = decodeURIComponent(adminInvoiceSyncMatch[1]);
        const row = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ? LIMIT 1')
          .bind(orderId)
          .first<PaymentOrderRow>();
        if (!row) return jsonResponse({ error: 'Invoice tidak ditemukan.' }, 404);

        const storedSettings = await loadStoredAppSettings(env.DB);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        if (row.provider !== 'binderpay' || !isBinderPayConfigured(bpEnv)) {
          return jsonResponse(
            { error: 'Invoice ini tidak menggunakan BinderPay atau kredensial BinderPay belum aktif.' },
            400
          );
        }

        const remoteStatus = await checkBinderPayStatus(bpEnv, {
          partnerRef: row.partner_ref,
          externalRef: row.external_ref,
          paymentMethod: row.payment_method,
          vaNumber: row.va_number,
          vaBank: row.va_bank,
        });

        let credited = false;
        if (remoteStatus === 'paid' && row.status !== 'paid') {
          const settled = await settleOrderAsPaid(env.DB, row);
          credited = settled.settled;
          row.status = 'paid';
          row.paid_at = new Date().toISOString();
        } else if ((remoteStatus === 'expired' || remoteStatus === 'failed') && row.status === 'pending') {
          const nowIso = new Date().toISOString();
          await env.DB.prepare("UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ? AND status = 'pending'")
            .bind(remoteStatus, nowIso, row.id)
            .run();
          row.status = remoteStatus;
          row.updated_at = nowIso;
        }

        return jsonResponse({ order: mapPaymentOrderRow(row), remoteStatus, credited });
      }

      // POST /api/admin/invoices/:id/status (manual mark paid / expired / failed)
      const adminInvoiceStatusMatch = pathname.match(/^\/api\/admin\/invoices\/([^/]+)\/status$/);
      if (adminInvoiceStatusMatch && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const orderId = decodeURIComponent(adminInvoiceStatusMatch[1]);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const targetStatus = sanitizeText(body.status, 20);
        if (targetStatus !== 'paid' && targetStatus !== 'expired' && targetStatus !== 'failed') {
          return jsonResponse({ error: 'Status tujuan harus paid, expired, atau failed.' }, 400);
        }

        const row = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ? LIMIT 1')
          .bind(orderId)
          .first<PaymentOrderRow>();
        if (!row) return jsonResponse({ error: 'Invoice tidak ditemukan.' }, 404);

        if (targetStatus === 'paid') {
          if (row.status === 'paid') {
            return jsonResponse({ order: mapPaymentOrderRow(row), credited: false });
          }
          // Ensure settleOrderAsPaid works even if previously expired/failed by resetting to pending first inside admin override
          if (row.status !== 'pending') {
            await env.DB.prepare("UPDATE payment_orders SET status = 'pending' WHERE id = ? AND status != 'paid'")
              .bind(row.id)
              .run();
          }
          const settled = await settleOrderAsPaid(env.DB, { ...row, status: 'pending' });
          const refreshed = await env.DB.prepare('SELECT * FROM payment_orders WHERE id = ? LIMIT 1')
            .bind(row.id)
            .first<PaymentOrderRow>();
          return jsonResponse({
            order: refreshed ? mapPaymentOrderRow(refreshed) : mapPaymentOrderRow(row),
            credited: settled.settled,
          });
        }

        if (row.status === 'paid') {
          return jsonResponse({ error: 'Invoice yang sudah lunas tidak bisa dibatalkan otomatis.' }, 400);
        }
        const nowIso = new Date().toISOString();
        await env.DB.prepare('UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ?')
          .bind(targetStatus, nowIso, row.id)
          .run();
        return jsonResponse({
          order: mapPaymentOrderRow({ ...row, status: targetStatus, updated_at: nowIso }),
          credited: false,
        });
      }

      // GET /api/admin/settings (NEVER returns raw private/public keys or secrets)
      if (pathname === '/api/admin/settings' && method === 'GET') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const storedSettings = await loadStoredAppSettings(env.DB);
        const settings = resolveRuntimeSettings(env, storedSettings);
        const bpEnv = buildEffectiveBinderPayEnv(env, storedSettings);
        const waCfg = getEffectiveWautomationConfig(env, storedSettings);
        const secrets = computeAdminSecretStatus(env, storedSettings);
        const payload: AdminSettingsResponse = {
          settings,
          secrets,
          paymentMode: getPaymentGatewayMode(bpEnv),
          wautomationConfigured: isWautomationConfigured(waCfg),
          defaultCallbackPath: '/api/payments/binderpay/webhook',
        };
        return jsonResponse(payload);
      }

      // PUT /api/admin/settings
      if (pathname === '/api/admin/settings' && method === 'PUT') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const currentStored = await loadStoredAppSettings(env.DB);
        const nextStored: StoredAppSettings = { ...currentStored };

        if (typeof body.appName === 'string' && body.appName.trim()) {
          nextStored.appName = sanitizeText(body.appName, 40);
        }
        if (body.welcomeBonusCoins !== undefined) {
          nextStored.welcomeBonusCoins = clampInt(body.welcomeBonusCoins, 0, 1000, WELCOME_BONUS_COINS);
        }
        if (body.solveCostCoins !== undefined) {
          nextStored.solveCostCoins = clampInt(body.solveCostCoins, 1, 100, SOLVE_COST_COINS);
        }
        if (body.adRewardCoins !== undefined) {
          nextStored.adRewardCoins = clampInt(body.adRewardCoins, 1, 20, AD_REWARD_COINS);
        }
        if (body.adRewardDailyCap !== undefined) {
          nextStored.adRewardDailyCap = clampInt(body.adRewardDailyCap, 0, 100, AD_REWARD_DAILY_CAP);
        }
        if (body.adRewardCooldownSeconds !== undefined) {
          nextStored.adRewardCooldownSeconds = clampInt(body.adRewardCooldownSeconds, 0, 3600, AD_REWARD_COOLDOWN_SECONDS);
        }
        if (body.adRewardWatchSeconds !== undefined) {
          nextStored.adRewardWatchSeconds = clampInt(body.adRewardWatchSeconds, 5, 120, AD_REWARD_WATCH_SECONDS);
        }
        if (typeof body.adRewardDirectLink === 'string') {
          const trimmed = body.adRewardDirectLink.trim();
          if (trimmed && !isSafeHttpsUrlString(trimmed)) {
            return jsonResponse({ error: 'Link iklan harus menggunakan protokol HTTPS yang valid.' }, 400);
          }
          nextStored.adRewardDirectLink = trimmed ? isSafeHttpsUrlString(trimmed) : '';
        }
        if (body.binderpayEnv === 'sandbox' || body.binderpayEnv === 'production') {
          nextStored.binderpayEnv = body.binderpayEnv;
        }
        if (typeof body.binderpayPartnerId === 'string') {
          nextStored.binderpayPartnerId = sanitizeText(body.binderpayPartnerId, 80);
        }
        if (typeof body.binderpayVaChannel === 'string') {
          const ch = body.binderpayVaChannel.trim().toUpperCase();
          if ((VA_CHANNEL_OPTIONS as readonly string[]).includes(ch)) {
            nextStored.binderpayVaChannel = ch;
          }
        }
        if (typeof body.binderpayBaseUrl === 'string') {
          const trimmed = body.binderpayBaseUrl.trim();
          if (trimmed && !isSafeHttpsUrlString(trimmed)) {
            return jsonResponse({ error: 'Base URL BinderPay harus berupa URL HTTPS yang valid.' }, 400);
          }
          nextStored.binderpayBaseUrl = trimmed ? isSafeHttpsUrlString(trimmed) : '';
        }
        if (typeof body.binderpayCallbackUrl === 'string') {
          const trimmed = body.binderpayCallbackUrl.trim();
          if (trimmed && !isSafeHttpsUrlString(trimmed)) {
            return jsonResponse({ error: 'Callback URL BinderPay harus berupa URL HTTPS yang valid.' }, 400);
          }
          nextStored.binderpayCallbackUrl = trimmed ? isSafeHttpsUrlString(trimmed) : '';
        }
        if (typeof body.wautomationBaseUrl === 'string') {
          const trimmed = body.wautomationBaseUrl.trim();
          if (trimmed && !isSafeHttpsUrlString(trimmed)) {
            return jsonResponse(
              { error: 'Base URL Wautomation harus berupa URL HTTPS publik yang valid.' },
              400
            );
          }
          nextStored.wautomationBaseUrl = trimmed ? isSafeHttpsUrlString(trimmed) : '';
        }
        if (typeof body.wautomationInstanceId === 'string') {
          nextStored.wautomationInstanceId = sanitizeText(body.wautomationInstanceId, 100);
        }
        if (Array.isArray(body.packages)) {
          nextStored.packages = sanitizePackages(body.packages);
        }

        // Write-only secrets (only update when non-empty or explicit clear flag)
        if (body.clearBinderpayPrivateKey === true) {
          delete nextStored.binderpayPrivateKey;
        } else if (typeof body.binderpayPrivateKey === 'string' && body.binderpayPrivateKey.trim()) {
          nextStored.binderpayPrivateKey = body.binderpayPrivateKey.trim();
        }
        if (body.clearBinderpayPublicKey === true) {
          delete nextStored.binderpayPublicKey;
        } else if (typeof body.binderpayPublicKey === 'string' && body.binderpayPublicKey.trim()) {
          nextStored.binderpayPublicKey = body.binderpayPublicKey.trim();
        }
        if (body.clearAdPostbackSecret === true) {
          delete nextStored.adPostbackSecret;
        } else if (typeof body.adPostbackSecret === 'string' && body.adPostbackSecret.trim()) {
          nextStored.adPostbackSecret = body.adPostbackSecret.trim().slice(0, 128);
        }
        if (body.clearWautomationApiKey === true) {
          delete nextStored.wautomationApiKey;
        } else if (typeof body.wautomationApiKey === 'string' && body.wautomationApiKey.trim()) {
          nextStored.wautomationApiKey = body.wautomationApiKey.trim().slice(0, 240);
        }

        await saveStoredAppSettings(env.DB, nextStored);

        const settings = resolveRuntimeSettings(env, nextStored);
        const bpEnv = buildEffectiveBinderPayEnv(env, nextStored);
        const waCfg = getEffectiveWautomationConfig(env, nextStored);
        const secrets = computeAdminSecretStatus(env, nextStored);
        const payload: AdminSettingsResponse = {
          settings,
          secrets,
          paymentMode: getPaymentGatewayMode(bpEnv),
          wautomationConfigured: isWautomationConfigured(waCfg),
          defaultCallbackPath: '/api/payments/binderpay/webhook',
        };
        return jsonResponse(payload);
      }

      // POST /api/admin/wautomation/test
      if (pathname === '/api/admin/wautomation/test' && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const whatsapp = normalizeWhatsApp(body.whatsapp ?? body.to);
        if (!whatsapp) {
          return jsonResponse(
            { error: 'Nomor WhatsApp tujuan tidak valid. Contoh: 081234567890' },
            400
          );
        }
        const storedSettings = await loadStoredAppSettings(env.DB);
        const waCfg = getEffectiveWautomationConfig(env, storedSettings);
        if (!isWautomationConfigured(waCfg)) {
          return jsonResponse(
            { error: 'API Key Wautomation belum diatur. Simpan API Key dulu ya.' },
            400
          );
        }
        const runtime = resolveRuntimeSettings(env, storedSettings);
        const result = await sendWautomationMessage(
          waCfg,
          whatsapp,
          `Tes koneksi WhatsApp dari *${runtime.appName || 'Guru Les'}* berhasil! Integrasi Wautomation siap digunakan untuk reset kata sandi siswa.`
        );
        if (!result.ok && !result.timedOut) {
          return jsonResponse(
            { error: result.error || 'Gagal mengirim pesan tes ke Wautomation.' },
            502
          );
        }
        return jsonResponse({
          ok: true,
          to: whatsapp,
          timedOut: Boolean(result.timedOut),
          messageId: result.messageId ?? null,
          message: result.timedOut
            ? `Permintaan terkirim ke Wautomation (${whatsapp}), namun server lambat merespons. Cek WhatsApp kamu ya!`
            : `Pesan tes WhatsApp berhasil dikirim ke ${whatsapp}.`,
        });
      }

      // ======================== ADMIN ACCOUNTS CRUD ========================

      // GET /api/admin/admins
      if (pathname === '/api/admin/admins' && method === 'GET') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const { results } = await env.DB.prepare(
          'SELECT id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at FROM admin_accounts ORDER BY created_at ASC'
        ).all<AdminAccountRow>();
        return jsonResponse({ items: results.map((r) => mapAdminRow(r, 'db')) });
      }

      // POST /api/admin/admins
      if (pathname === '/api/admin/admins' && method === 'POST') {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const name = sanitizeText(body.name, 60);
        const email = normalizeEmail(body.email);
        const password = typeof body.password === 'string' ? body.password : '';
        const role: 'superadmin' | 'admin' = body.role === 'superadmin' ? 'superadmin' : 'admin';

        if (name.length < 2) {
          return jsonResponse({ error: 'Nama admin minimal 2 karakter.' }, 400);
        }
        if (!email) {
          return jsonResponse({ error: 'Format email admin tidak valid.' }, 400);
        }
        if (password.length < 8 || password.length > 128) {
          return jsonResponse({ error: 'Kata sandi admin minimal 8 karakter.' }, 400);
        }

        const dup = await env.DB.prepare('SELECT id FROM admin_accounts WHERE email = ? LIMIT 1')
          .bind(email)
          .first<{ id: string }>();
        if (dup) {
          return jsonResponse({ error: 'Email tersebut sudah terdaftar sebagai admin.' }, 409);
        }

        const { hash, salt } = await hashPassword(password);
        const id = randomId('adm');
        const now = new Date().toISOString();
        await env.DB.prepare(
          `INSERT INTO admin_accounts (id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`
        )
          .bind(id, email, name, role, hash, salt, now, now)
          .run();

        const created: AdminAccountPublic = {
          id,
          name,
          email,
          role,
          source: 'db',
          lastLoginAt: null,
          createdAt: now,
          updatedAt: now,
        };
        return jsonResponse({ admin: created }, 201);
      }

      // PUT / DELETE /api/admin/admins/:id
      const adminAcctMatch = pathname.match(/^\/api\/admin\/admins\/([^/]+)$/);
      if (adminAcctMatch) {
        const admin = await getAuthenticatedAdmin(request, env);
        if (!admin) return jsonResponse({ error: 'Akses admin diperlukan.' }, 401);
        const targetId = decodeURIComponent(adminAcctMatch[1]);

        if (method === 'PUT' || method === 'PATCH') {
          const target = await env.DB.prepare(
            'SELECT id, email, name, role, password_hash, password_salt, created_at, updated_at, last_login_at FROM admin_accounts WHERE id = ? LIMIT 1'
          )
            .bind(targetId)
            .first<AdminAccountRow>();
          if (!target) return jsonResponse({ error: 'Akun admin tidak ditemukan.' }, 404);

          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const nextName = sanitizeText(body.name ?? target.name, 60);
          const nextEmail = body.email !== undefined ? normalizeEmail(body.email) : target.email;
          const nextRole: 'superadmin' | 'admin' =
            body.role === 'superadmin' || body.role === 'admin' ? body.role : target.role;
          const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

          if (nextName.length < 2) {
            return jsonResponse({ error: 'Nama admin minimal 2 karakter.' }, 400);
          }
          if (!nextEmail) {
            return jsonResponse({ error: 'Format email admin tidak valid.' }, 400);
          }
          const dup = await env.DB.prepare(
            'SELECT id FROM admin_accounts WHERE email = ? AND id != ? LIMIT 1'
          )
            .bind(nextEmail, targetId)
            .first<{ id: string }>();
          if (dup) {
            return jsonResponse({ error: 'Email sudah digunakan oleh admin lain.' }, 409);
          }

          let passwordHash = target.password_hash;
          let passwordSalt = target.password_salt;
          if (newPassword) {
            if (newPassword.length < 8 || newPassword.length > 128) {
              return jsonResponse({ error: 'Kata sandi baru minimal 8 karakter.' }, 400);
            }
            const hashed = await hashPassword(newPassword);
            passwordHash = hashed.hash;
            passwordSalt = hashed.salt;
          }

          const now = new Date().toISOString();
          await env.DB.prepare(
            `UPDATE admin_accounts
             SET name = ?, email = ?, role = ?, password_hash = ?, password_salt = ?, updated_at = ?
             WHERE id = ?`
          )
            .bind(nextName, nextEmail, nextRole, passwordHash, passwordSalt, now, targetId)
            .run();

          return jsonResponse({
            admin: mapAdminRow(
              { ...target, name: nextName, email: nextEmail, role: nextRole, updated_at: now },
              'db'
            ),
          });
        }

        if (method === 'DELETE') {
          if (targetId === admin.id) {
            return jsonResponse(
              { error: 'Kamu tidak bisa menghapus akun admin yang sedang digunakan login.' },
              400
            );
          }
          const countRow = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM admin_accounts').first<{
            cnt: number;
          }>();
          if ((countRow?.cnt ?? 0) <= 1) {
            return jsonResponse({ error: 'Minimal harus ada 1 akun admin aktif.' }, 400);
          }
          const target = await env.DB.prepare('SELECT id FROM admin_accounts WHERE id = ? LIMIT 1')
            .bind(targetId)
            .first<{ id: string }>();
          if (!target) return jsonResponse({ error: 'Akun admin tidak ditemukan.' }, 404);

          await env.DB.prepare('DELETE FROM admin_sessions WHERE admin_id = ?')
            .bind(targetId)
            .run()
            .catch(() => {});
          await env.DB.prepare('DELETE FROM admin_accounts WHERE id = ?').bind(targetId).run();
          return jsonResponse({ ok: true });
        }
      }

      return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
    } catch (err) {
      console.error('[API unhandled error]', err);
      return jsonResponse(
        { error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.' },
        500
      );
    }
}

export default {
  async fetch(request: Request, env: Env, ctx?: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const corsOrigin = getAllowedMobileCorsOrigin(request.headers.get('origin'));
    if (request.method.toUpperCase() === 'OPTIONS') {
      if (!corsOrigin) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Requested-With',
          'Access-Control-Max-Age': '86400',
          Vary: 'Origin',
        },
      });
    }

    const response = await handleApiRequest(request, env, ctx);
    return withMobileCors(response, corsOrigin);
  },
};
