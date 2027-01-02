import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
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
} from './src/shared/binderpay.ts';
import {
  answerFollowUpWithCloudflareAI,
  generateQuizWithCloudflareAI,
  solveHomeworkWithCloudflareAI,
  type CloudflareAIEnv,
} from './src/shared/cloudflareAI.ts';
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
} from './src/shared/coins.ts';
import { resolveCurriculum } from './src/shared/curriculum.ts';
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
} from './src/shared/security.ts';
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
  type SettingsEnvSource,
  type StoredAppSettings,
} from './src/shared/settings.ts';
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
} from './src/shared/wautomation.ts';
import type {
  AdminAccountPublic,
  AdminHomeworkSummary,
  AdminInvoiceRecord,
  AdminMemberRecord,
  AdminOverviewStats,
  AdRewardSessionStart,
  AdRewardStatus,
  CoinTransaction,
  FollowUpEntry,
  HomeworkInputMode,
  HomeworkQuizState,
  HomeworkSession,
  PaymentMethodId,
  PaymentOrder,
  PaymentOrderStatus,
  QuizAttemptSummary,
  QuizLetter,
  StudentProfile,
} from './src/shared/types.ts';

// Local preview persistence mimicking Cloudflare D1 (JSON store) and R2 (disk bucket)
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'dev-db.json');
const IMAGES_DIR = path.resolve(DATA_DIR, 'r2-images');

interface StoredStudent extends StudentProfile {
  sessionTokenHash: string | null;
  passwordHash?: string | null;
  passwordSalt?: string | null;
}

interface StoredAdRewardSession {
  id: string;
  studentId: string;
  status: 'started' | 'claimed' | 'expired';
  rewardCoins: number;
  dayKey: string;
  providerTxId?: string | null;
  startedAt: string;
  expiresAt: string;
  claimedAt?: string | null;
}

interface StoredAdminAccount {
  id: string;
  name: string;
  email: string;
  role?: 'superadmin' | 'admin';
  passwordHash: string;
  passwordSalt: string;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StoredAdminSession {
  tokenHash: string;
  adminId: string;
  adminName: string;
  adminEmail: string;
  source: 'db' | 'env';
  expiresAt: string;
  createdAt: string;
}

interface StoredPasswordResetCode {
  id: string;
  studentId: string;
  whatsapp: string;
  codeHash: string;
  codeSalt: string;
  attempts: number;
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

interface LocalDatabase {
  students: StoredStudent[];
  homework: HomeworkSession[];
  coinTransactions: CoinTransaction[];
  paymentOrders: PaymentOrder[];
  adRewardSessions: StoredAdRewardSession[];
  passwordResetCodes: StoredPasswordResetCode[];
  adminAccount: StoredAdminAccount | null;
  adminAccounts: StoredAdminAccount[];
  adminSessions: StoredAdminSession[];
  appSettings: StoredAppSettings;
}

function ensureStorageDirs(): void {
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
}

function emptyDb(): LocalDatabase {
  return {
    students: [],
    homework: [],
    coinTransactions: [],
    paymentOrders: [],
    adRewardSessions: [],
    passwordResetCodes: [],
    adminAccount: null,
    adminAccounts: [],
    adminSessions: [],
    appSettings: {},
  };
}

function loadDb(): LocalDatabase {
  ensureStorageDirs();
  if (!fs.existsSync(DB_FILE)) {
    return emptyDb();
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const students = Array.isArray(parsed.students)
      ? parsed.students.map((s) => {
          const coins = typeof s.coins === 'number' ? s.coins : WELCOME_BONUS_COINS;
          const paidCoins = typeof s.paidCoins === 'number' ? Math.max(0, s.paidCoins) : 0;
          const freeCoins =
            typeof s.freeCoins === 'number' ? Math.max(0, s.freeCoins) : Math.max(0, coins - paidCoins);
          return {
            ...s,
            coins,
            freeCoins,
            paidCoins,
            isAdFree: paidCoins > 0,
          };
        })
      : [];
    const homework = Array.isArray(parsed.homework)
      ? parsed.homework.map((h) => ({
          ...h,
          coinsSpent: typeof h.coinsSpent === 'number' ? h.coinsSpent : 0,
        }))
      : [];
    const legacyAdmin = parsed.adminAccount ?? null;
    const adminAccounts = Array.isArray(parsed.adminAccounts)
      ? parsed.adminAccounts
      : legacyAdmin
        ? [{ ...legacyAdmin, role: legacyAdmin.role ?? 'superadmin' }]
        : [];
    return {
      students,
      homework,
      coinTransactions: Array.isArray(parsed.coinTransactions) ? parsed.coinTransactions : [],
      paymentOrders: Array.isArray(parsed.paymentOrders) ? parsed.paymentOrders : [],
      adRewardSessions: Array.isArray(parsed.adRewardSessions) ? parsed.adRewardSessions : [],
      passwordResetCodes: Array.isArray(parsed.passwordResetCodes) ? parsed.passwordResetCodes : [],
      adminAccount: legacyAdmin ?? adminAccounts[0] ?? null,
      adminAccounts,
      adminSessions: Array.isArray(parsed.adminSessions) ? parsed.adminSessions : [],
      appSettings: parsed.appSettings && typeof parsed.appSettings === 'object' ? parsed.appSettings : {},
    };
  } catch {
    return emptyDb();
  }
}

function saveDb(db: LocalDatabase): void {
  ensureStorageDirs();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function getAiEnv(): CloudflareAIEnv {
  return {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID || '',
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN || '',
    CLOUDFLARE_TEXT_MODEL: process.env.CLOUDFLARE_TEXT_MODEL || '',
    CLOUDFLARE_VISION_MODEL: process.env.CLOUDFLARE_VISION_MODEL || '',
  };
}

function getBinderPayEnv(): BinderPayEnv {
  return {
    BINDERPAY_PARTNER_ID: process.env.BINDERPAY_PARTNER_ID || '',
    BINDERPAY_CLIENT_SECRET: process.env.BINDERPAY_CLIENT_SECRET || '',
    BINDERPAY_PRIVATE_KEY: process.env.BINDERPAY_PRIVATE_KEY || '',
    BINDERPAY_PUBLIC_KEY: process.env.BINDERPAY_PUBLIC_KEY || '',
    BINDERPAY_BASE_URL: process.env.BINDERPAY_BASE_URL || '',
    BINDERPAY_CALLBACK_URL: process.env.BINDERPAY_CALLBACK_URL || '',
    BINDERPAY_ENV: process.env.BINDERPAY_ENV || 'sandbox',
    BINDERPAY_CHANNEL_ID: process.env.BINDERPAY_CHANNEL_ID || '',
    BINDERPAY_VA_CHANNEL: process.env.BINDERPAY_VA_CHANNEL || '',
    BINDERPAY_CREATE_QRIS_PATH: process.env.BINDERPAY_CREATE_QRIS_PATH || '',
    BINDERPAY_CREATE_VA_PATH: process.env.BINDERPAY_CREATE_VA_PATH || '',
    BINDERPAY_STATUS_QRIS_PATH: process.env.BINDERPAY_STATUS_QRIS_PATH || '',
    BINDERPAY_STATUS_VA_PATH: process.env.BINDERPAY_STATUS_VA_PATH || '',
    BINDERPAY_CANCEL_QRIS_PATH: process.env.BINDERPAY_CANCEL_QRIS_PATH || '',
  };
}

function getRawSettingsEnv(): SettingsEnvSource {
  return {
    ...getBinderPayEnv(),
    AD_REWARD_DIRECT_LINK: process.env.AD_REWARD_DIRECT_LINK || '',
    AD_POSTBACK_SECRET: process.env.AD_POSTBACK_SECRET || '',
    AD_REWARD_WATCH_SECONDS: process.env.AD_REWARD_WATCH_SECONDS || '',
    WAUTOMATION_BASE_URL: process.env.WAUTOMATION_BASE_URL || '',
    WAUTOMATION_INSTANCE_ID: process.env.WAUTOMATION_INSTANCE_ID || '',
    WAUTOMATION_API_KEY: process.env.WAUTOMATION_API_KEY || '',
  };
}

function getEffectiveBinderPayEnv(db: LocalDatabase): BinderPayEnv {
  return buildEffectiveBinderPayEnv(getRawSettingsEnv(), db.appSettings);
}

function getEffectiveRuntimeSettings(db: LocalDatabase) {
  return resolveRuntimeSettings(getRawSettingsEnv(), db.appSettings);
}

function getAdWatchSeconds(db?: LocalDatabase): number {
  const effective = getEffectiveRuntimeSettings(db ?? loadDb());
  return effective.adRewardWatchSeconds;
}

function getSafeAdUrl(db?: LocalDatabase): string | null {
  const effective = getEffectiveRuntimeSettings(db ?? loadDb());
  return effective.adRewardDirectLink || null;
}

function computeAdRewardStatusLocal(db: LocalDatabase, studentId: string): AdRewardStatus {
  const eff = getEffectiveRuntimeSettings(db);
  const dayKey = getWibDayKey();
  const claimed = db.adRewardSessions
    .filter((s) => s.studentId === studentId && s.dayKey === dayKey && s.status === 'claimed')
    .sort((a, b) => (b.claimedAt || '').localeCompare(a.claimedAt || ''));

  const claimedToday = claimed.reduce((sum, s) => sum + (s.rewardCoins || 0), 0);
  const remainingToday = Math.max(0, eff.adRewardDailyCap - claimedToday);
  const lastClaimIso = claimed[0]?.claimedAt ?? null;
  let nextClaimAt: string | null = null;
  if (lastClaimIso && eff.adRewardCooldownSeconds > 0) {
    const nextMs = Date.parse(lastClaimIso) + eff.adRewardCooldownSeconds * 1000;
    if (Number.isFinite(nextMs) && nextMs > Date.now()) {
      nextClaimAt = new Date(nextMs).toISOString();
    }
  }
  return {
    rewardCoins: eff.adRewardCoins,
    dailyCap: eff.adRewardDailyCap,
    claimedToday,
    remainingToday,
    cooldownSeconds: eff.adRewardCooldownSeconds,
    nextClaimAt,
    watchSeconds: eff.adRewardWatchSeconds,
    configured: Boolean(eff.adRewardDirectLink),
  };
}

async function getAuthenticatedAdmin(
  req: Request,
  db: LocalDatabase
): Promise<AdminAccountPublic | null> {
  const token = extractAdminToken({
    authorization: req.header('authorization'),
    cookie: req.header('cookie'),
  });
  if (!token) return null;
  const hash = await sha256Hex(token);
  const nowMs = Date.now();
  const session = db.adminSessions.find(
    (s) => s.tokenHash === hash && Date.parse(s.expiresAt) > nowMs
  );
  if (!session) return null;
  return {
    id: session.adminId,
    name: session.adminName,
    email: session.adminEmail,
    source: session.source,
    createdAt: session.createdAt,
    updatedAt: session.createdAt,
  };
}

function toPublicStudent(s: StoredStudent): StudentProfile {
  const { sessionTokenHash: _omitTok, passwordHash: _omitHash, passwordSalt: _omitSalt, ...pub } = s;
  const coins = typeof pub.coins === 'number' ? pub.coins : WELCOME_BONUS_COINS;
  const paidCoins = typeof pub.paidCoins === 'number' ? Math.max(0, pub.paidCoins) : 0;
  const freeCoins =
    typeof pub.freeCoins === 'number' ? Math.max(0, pub.freeCoins) : Math.max(0, coins - paidCoins);
  return {
    ...pub,
    coins,
    freeCoins,
    paidCoins,
    isAdFree: paidCoins > 0,
  };
}

function settleOrderLocally(
  db: LocalDatabase,
  order: PaymentOrder
): { settled: boolean; coins: number | null; transaction: CoinTransaction | null } {
  if (order.status !== 'pending') {
    const owner = db.students.find((s) => s.id === order.studentId);
    return { settled: false, coins: owner?.coins ?? null, transaction: null };
  }
  const owner = db.students.find((s) => s.id === order.studentId);
  if (!owner) {
    return { settled: false, coins: null, transaction: null };
  }
  const now = new Date().toISOString();
  order.status = 'paid';
  order.paidAt = now;
  order.updatedAt = now;
  owner.coins = (typeof owner.coins === 'number' ? owner.coins : 0) + order.coins;
  owner.paidCoins = (typeof owner.paidCoins === 'number' ? owner.paidCoins : 0) + order.coins;
  owner.isAdFree = owner.paidCoins > 0;
  owner.updatedAt = now;
  const transaction: CoinTransaction = {
    id: randomId('tx'),
    studentId: owner.id,
    type: 'topup',
    amount: order.coins,
    balanceAfter: owner.coins,
    description: `Beli ${order.packageName} (+${order.coins} Koin)${order.provider === 'binderpay' ? ' via BinderPay' : ''}`,
    packageId: order.packageId,
    paymentMethod: order.paymentMethod,
    priceIdr: order.amountIdr,
    isSandbox: order.isSandbox,
    createdAt: now,
  };
  db.coinTransactions.push(transaction);
  saveDb(db);
  return { settled: true, coins: owner.coins, transaction };
}

function isHttpsReq(req: Request): boolean {
  const proto = req.header('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return req.protocol === 'https';
}

function checkMutationOrigin(req: Request): boolean {
  return isSameOriginMutation({
    origin: req.header('origin') ?? null,
    host: req.header('host') ?? null,
    forwardedHost: req.header('x-forwarded-host') ?? null,
    requestedWith: req.header('x-requested-with') ?? null,
  });
}

async function getAuthenticatedStudent(req: Request, db: LocalDatabase): Promise<StoredStudent | null> {
  const token = extractSessionToken({
    authorization: req.header('authorization') ?? null,
    cookie: req.header('cookie') ?? null,
  });
  if (!token) return null;
  const hash = await sha256Hex(token);
  return db.students.find((s) => s.sessionTokenHash === hash) ?? null;
}

function resolveSafeImagePath(key: string): string | null {
  if (!isValidImageKey(key)) return null;
  const resolved = path.resolve(IMAGES_DIR, key);
  if (!resolved.startsWith(IMAGES_DIR + path.sep)) return null;
  return resolved;
}

const app = express();
app.set('trust proxy', true);
app.use(
  express.json({
    limit: '8mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);

// Security headers, native mobile CORS allowlist & mutation origin check for API routes
app.use('/api', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const corsOrigin = getAllowedMobileCorsOrigin(req.header('origin') ?? null);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    res.status(corsOrigin ? 204 : 403).end();
    return;
  }
  const isWebhook =
    req.path === '/payments/binderpay/webhook' ||
    req.path === '/payments/revenuecat/webhook' ||
    req.path === '/ads/postback';
  if (!isWebhook && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !checkMutationOrigin(req)) {
    res.status(403).json({ error: 'Permintaan lintas origin tidak diizinkan.' });
    return;
  }
  next();
});

const localLoginAttempts = new Map<string, number[]>();
const localSolveAttempts = new Map<string, number[]>();
const localFreeAiAttempts = new Map<string, number[]>();

function countRecentTimestamps(store: Map<string, number[]>, key: string, windowMs: number): number {
  const cutoff = Date.now() - windowMs;
  const recent = (store.get(key) ?? []).filter((ts) => ts >= cutoff);
  if (recent.length > 0) store.set(key, recent);
  else store.delete(key);
  return recent.length;
}

function recordTimestamp(store: Map<string, number[]>, key: string, windowMs: number): void {
  const cutoff = Date.now() - windowMs;
  const recent = (store.get(key) ?? []).filter((ts) => ts >= cutoff);
  recent.push(Date.now());
  store.set(key, recent);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/coins/packages', (req: Request, res: Response) => {
  const db = loadDb();
  const eff = getEffectiveRuntimeSettings(db);
  const isNativeClient = String(req.query.platform ?? '').trim() === 'native';
  res.json({
    appName: eff.appName,
    packages: eff.packages,
    solveCost: eff.solveCostCoins,
    followUpCost: FOLLOWUP_COST_COINS,
    welcomeBonus: eff.welcomeBonusCoins,
    adRewardCoins: eff.adRewardCoins,
    adRewardDailyCap: eff.adRewardDailyCap,
    adRewardCooldownSeconds: eff.adRewardCooldownSeconds,
    adRewardWatchSeconds: eff.adRewardWatchSeconds,
    adDirectLink: isNativeClient ? null : eff.adRewardDirectLink || null,
    paymentMode: getPaymentGatewayMode(getEffectiveBinderPayEnv(db)),
  });
});

app.get('/api/coins/wallet', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const transactions = db.coinTransactions
    .filter((t) => t.studentId === student.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 40);

  const pub = toPublicStudent(student);
  res.json({
    coins: pub.coins,
    freeCoins: pub.freeCoins,
    paidCoins: pub.paidCoins,
    isAdFree: pub.isAdFree,
    transactions,
    paymentMode: getPaymentGatewayMode(getEffectiveBinderPayEnv(db)),
  });
});

app.post('/api/coins/checkout', async (req: Request, res: Response) => {
  try {
    const db = loadDb();
    const student = await getAuthenticatedStudent(req, db);
    if (!student) {
      res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const packageId = sanitizeText(body.packageId, 40);
    const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);

    const eff = getEffectiveRuntimeSettings(db);
    const pkg = eff.packages.find((p) => p.id === packageId) ?? findCoinPackage(packageId);
    if (!pkg) {
      res.status(400).json({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' });
      return;
    }
    if (!isValidPaymentMethod(paymentMethodRaw)) {
      res.status(400).json({ error: 'Pilih metode pembayaran yang valid ya.' });
      return;
    }

    const bpEnv = getEffectiveBinderPayEnv(db);
    const orderId = randomId('ord');
    const partnerRef = `GL-${Date.now()}-${orderId.slice(-6).toUpperCase()}`;
    const now = new Date().toISOString();

    if (isBinderPayConfigured(bpEnv)) {
      const origin = `${isHttpsReq(req) ? 'https' : 'http'}://${req.header('host') || 'localhost:3000'}`;
      const gatewayRes = await createBinderPayPayment(bpEnv, {
        partnerRef,
        pkg,
        paymentMethod: paymentMethodRaw,
        studentName: student.name,
        studentWhatsApp: student.whatsapp,
        callbackUrl: bpEnv.BINDERPAY_CALLBACK_URL?.trim() || `${origin}/api/payments/binderpay/webhook`,
      });
      const isSandboxEnv = (bpEnv.BINDERPAY_ENV || 'sandbox').toLowerCase() !== 'production';
      const order: PaymentOrder = {
        id: orderId,
        partnerRef,
        externalRef: gatewayRes.externalRef,
        studentId: student.id,
        packageId: pkg.id,
        packageName: pkg.name,
        coins: pkg.coins,
        amountIdr: pkg.priceIdr,
        paymentMethod: paymentMethodRaw,
        provider: 'binderpay',
        status: 'pending',
        qrString: gatewayRes.qrString,
        vaNumber: gatewayRes.vaNumber,
        vaBank: gatewayRes.vaBank,
        paymentUrl: gatewayRes.paymentUrl,
        isSandbox: isSandboxEnv,
        expiresAt: gatewayRes.expiresAt,
        paidAt: null,
        createdAt: now,
        updatedAt: now,
      };
      db.paymentOrders.push(order);
      saveDb(db);
      res.status(201).json({ order, coins: student.coins, paymentMode: 'binderpay' });
      return;
    }

    const order: PaymentOrder = {
      id: orderId,
      partnerRef,
      externalRef: partnerRef,
      studentId: student.id,
      packageId: pkg.id,
      packageName: pkg.name,
      coins: pkg.coins,
      amountIdr: pkg.priceIdr,
      paymentMethod: paymentMethodRaw,
      provider: 'sandbox',
      status: 'pending',
      isSandbox: true,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    };
    db.paymentOrders.push(order);
    const settled = settleOrderLocally(db, order);
    res.json({
      order,
      coins: settled.coins ?? student.coins,
      transaction: settled.transaction,
      isSandbox: true,
      paymentMode: 'sandbox-preview',
    });
  } catch (err) {
    console.error('[BinderPay checkout error]', err);
    res.status(500).json({
      error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
    });
  }
});

app.get('/api/coins/orders/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const order = db.paymentOrders.find(
    (o) => o.id === String(req.params.id || '') && o.studentId === student.id
  );
  if (!order) {
    res.status(404).json({ error: 'Pesanan pembayaran tidak ditemukan.' });
    return;
  }
  let currentCoins = student.coins;
  let settledTx: CoinTransaction | null = null;
  const bpEnv = getEffectiveBinderPayEnv(db);
  if (order.status === 'pending' && order.provider === 'binderpay' && isBinderPayConfigured(bpEnv)) {
    try {
      const remoteStatus = await checkBinderPayStatus(bpEnv, {
        partnerRef: order.partnerRef,
        externalRef: order.externalRef,
        paymentMethod: order.paymentMethod,
        vaNumber: order.vaNumber,
        vaBank: order.vaBank,
      });
      if (remoteStatus === 'paid') {
        const settled = settleOrderLocally(db, order);
        if (settled.coins !== null) currentCoins = settled.coins;
        settledTx = settled.transaction;
      } else if (remoteStatus === 'expired' || remoteStatus === 'failed') {
        order.status = remoteStatus;
        order.updatedAt = new Date().toISOString();
        saveDb(db);
      }
    } catch {
      // Keep pending on transient upstream error
    }
  }
  res.json({ order, coins: currentCoins, transaction: settledTx });
});

app.post('/api/coins/orders/:id/cancel', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const order = db.paymentOrders.find(
    (o) => o.id === String(req.params.id || '') && o.studentId === student.id
  );
  if (!order) {
    res.status(404).json({ error: 'Pesanan pembayaran tidak ditemukan.' });
    return;
  }
  if (order.status === 'pending') {
    const bpEnv = getEffectiveBinderPayEnv(db);
    if (order.provider === 'binderpay' && order.paymentMethod !== 'va' && isBinderPayConfigured(bpEnv)) {
      await cancelBinderPayQris(bpEnv, {
        partnerRef: order.partnerRef,
        contractId: order.externalRef,
        reason: 'Cancelled by student',
      }).catch(() => {});
    }
    order.status = 'expired';
    order.updatedAt = new Date().toISOString();
    saveDb(db);
  }
  res.json({ order });
});

app.post('/api/payments/binderpay/webhook', async (req: Request, res: Response) => {
  const db = loadDb();
  const bpEnv = getEffectiveBinderPayEnv(db);
  if (!isBinderPayWebhookConfigured(bpEnv)) {
    res.status(503).json({
      responseCode: '5030000',
      responseMessage: 'Public key webhook BinderPay belum dikonfigurasi.',
    });
    return;
  }
  const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
  const signature = req.header('x-signature') || req.header('x-binderpay-signature') || null;
  const timestamp = req.header('x-timestamp') || null;
  const partnerIdHeader = req.header('x-partner-id') || null;
  const valid = await verifyBinderPayWebhookSignature(bpEnv, {
    rawBody,
    signature,
    timestamp,
    partnerIdHeader,
    requestPath: '/api/payments/binderpay/webhook',
  });
  if (!valid) {
    res.status(401).json({ responseCode: '4010000', responseMessage: 'Signature webhook tidak valid.' });
    return;
  }
  const event = parseBinderPayWebhookPayload(rawBody);
  if (!event || (!event.partnerRef && !event.externalRef && !event.contractId)) {
    res.status(400).json({ responseCode: '4000000', responseMessage: 'Payload webhook tidak valid.' });
    return;
  }
  let order = event.partnerRef
    ? db.paymentOrders.find((o) => o.partnerRef === event.partnerRef)
    : undefined;
  if (!order && (event.contractId || event.externalRef)) {
    const refKey = event.contractId || event.externalRef;
    order = db.paymentOrders.find((o) => o.externalRef === refKey);
  }
  if (!order) {
    res.status(404).json({ responseCode: '4040000', responseMessage: 'Order tidak ditemukan.' });
    return;
  }
  if (event.status === 'paid') {
    if (event.amountIdr !== null && event.amountIdr < order.amountIdr) {
      res.status(400).json({ responseCode: '4000001', responseMessage: 'Nominal pembayaran tidak sesuai.' });
      return;
    }
    settleOrderLocally(db, order);
  } else if (event.status === 'expired' || event.status === 'failed') {
    order.status = event.status;
    order.updatedAt = new Date().toISOString();
    saveDb(db);
  }
  res.json(buildBinderPayWebhookAck(event.type));
});

app.post('/api/payments/revenuecat/webhook', (req: Request, res: Response) => {
  const expectedSecret = (process.env.REVENUECAT_WEBHOOK_SECRET || '').trim();
  if (!expectedSecret) {
    res.status(503).json({ error: 'RevenueCat webhook belum dikonfigurasi.' });
    return;
  }
  const authHeader = (req.header('authorization') || '').trim();
  const providedSecret = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : authHeader;
  const enc = new TextEncoder();
  const okAuth =
    providedSecret.length > 0 &&
    timingSafeEqualBytes(enc.encode(providedSecret), enc.encode(expectedSecret));
  if (!okAuth) {
    res.status(401).json({ error: 'Authorization webhook tidak valid.' });
    return;
  }

  const payload = (req.body ?? {}) as { event?: Record<string, unknown> };
  const event = payload?.event ?? {};
  const eventType = sanitizeText(event.type, 48).toUpperCase();
  if (eventType === 'TEST') {
    res.json({ ok: true, test: true });
    return;
  }
  if (eventType !== 'INITIAL_PURCHASE' && eventType !== 'NON_RENEWING_PURCHASE') {
    res.json({ ok: true, ignored: true, eventType });
    return;
  }

  const studentId = sanitizeText(event.app_user_id, 80);
  const rawProductId = sanitizeText(event.product_id, 120);
  const productId = rawProductId.split(':')[0].trim();
  const eventId = sanitizeText(event.transaction_id || event.id, 120);
  const store = sanitizeText(event.store, 32).toUpperCase();
  const envMode = sanitizeText(event.environment, 24).toUpperCase();
  if (!studentId || !productId || !eventId) {
    res.status(400).json({ error: 'Payload event RevenueCat tidak lengkap.' });
    return;
  }

  const db = loadDb();
  const eff = getEffectiveRuntimeSettings(db);
  const pkg = eff.packages.find((p) => p.id === productId) ?? findCoinPackage(productId);
  if (!pkg) {
    res.json({ ok: true, ignored: 'unknown_product', productId });
    return;
  }
  const student = db.students.find((s) => s.id === studentId);
  if (!student) {
    res.status(404).json({ error: 'Akun siswa tidak ditemukan.' });
    return;
  }
  const partnerRef = `rc:${eventId}`;
  if (db.paymentOrders.some((o) => o.partnerRef === partnerRef)) {
    res.json({ ok: true, duplicate: true });
    return;
  }

  const provider = store === 'APP_STORE' ? 'apple_iap' : 'google_play';
  const isSandbox = envMode === 'SANDBOX';
  const now = new Date().toISOString();
  db.paymentOrders.push({
    id: randomId('ord'),
    partnerRef,
    externalRef: eventId,
    studentId,
    packageId: pkg.id,
    packageName: pkg.name,
    coins: pkg.coins,
    amountIdr: pkg.priceIdr,
    paymentMethod: 'qris',
    provider,
    status: 'paid',
    isSandbox,
    paidAt: now,
    createdAt: now,
    updatedAt: now,
  });
  student.coins = (typeof student.coins === 'number' ? student.coins : 0) + pkg.coins;
  student.paidCoins = (typeof student.paidCoins === 'number' ? student.paidCoins : 0) + pkg.coins;
  student.isAdFree = student.paidCoins > 0;
  student.updatedAt = now;

  const storeLabel = provider === 'apple_iap' ? 'App Store' : 'Google Play';
  db.coinTransactions.push({
    id: randomId('tx'),
    studentId,
    type: 'topup',
    amount: pkg.coins,
    balanceAfter: student.coins,
    description: `Beli ${pkg.name} via ${storeLabel} (+${pkg.coins} Koin)`,
    packageId: pkg.id,
    priceIdr: pkg.priceIdr,
    isSandbox,
    createdAt: now,
  });
  saveDb(db);
  res.json({ ok: true, credited: pkg.coins, coins: student.coins });
});

app.post('/api/coins/topup', async (req: Request, res: Response) => {
  const db = loadDb();
  if (isBinderPayConfigured(getEffectiveBinderPayEnv(db))) {
    res.status(403).json({ error: 'Pembayaran langsung dinonaktifkan. Gunakan checkout BinderPay.' });
    return;
  }
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const packageId = sanitizeText(body.packageId, 40);
  const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);

  const eff = getEffectiveRuntimeSettings(db);
  const pkg = eff.packages.find((p) => p.id === packageId) ?? findCoinPackage(packageId);
  if (!pkg) {
    res.status(400).json({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' });
    return;
  }
  if (!isValidPaymentMethod(paymentMethodRaw)) {
    res.status(400).json({ error: 'Pilih metode pembayaran yang valid ya.' });
    return;
  }

  const now = new Date().toISOString();
  student.coins = (typeof student.coins === 'number' ? student.coins : 0) + pkg.coins;
  student.paidCoins = (typeof student.paidCoins === 'number' ? student.paidCoins : 0) + pkg.coins;
  student.isAdFree = student.paidCoins > 0;
  student.updatedAt = now;

  const transaction: CoinTransaction = {
    id: randomId('tx'),
    studentId: student.id,
    type: 'topup',
    amount: pkg.coins,
    balanceAfter: student.coins,
    description: `Beli ${pkg.name} (+${pkg.coins} Koin)`,
    packageId: pkg.id,
    paymentMethod: paymentMethodRaw,
    priceIdr: pkg.priceIdr,
    isSandbox: true,
    createdAt: now,
  };
  db.coinTransactions.push(transaction);
  saveDb(db);

  res.json({ coins: student.coins, transaction, isSandbox: true });
});

app.get('/api/coins/ad-reward/status', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const pub = toPublicStudent(student);
  res.json({
    status: computeAdRewardStatusLocal(db, student.id),
    coins: pub.coins,
    freeCoins: pub.freeCoins,
    paidCoins: pub.paidCoins,
    isAdFree: pub.isAdFree,
  });
});

app.post('/api/coins/ad-reward/start', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const status = computeAdRewardStatusLocal(db, student.id);
  const eff = getEffectiveRuntimeSettings(db);
  if (status.remainingToday < eff.adRewardCoins) {
    res.status(429).json({
      error: `Kuota koin gratis hari ini sudah habis (${eff.adRewardDailyCap}/${eff.adRewardDailyCap} Koin). Balik lagi besok atau isi koin biar bebas iklan!`,
      code: 'AD_DAILY_CAP',
      status,
    });
    return;
  }
  if (status.nextClaimAt) {
    const waitSec = Math.max(1, Math.ceil((Date.parse(status.nextClaimAt) - Date.now()) / 1000));
    res.status(429).json({
      error: `Tunggu ${waitSec} detik lagi ya sebelum nonton iklan berikutnya!`,
      code: 'AD_COOLDOWN',
      status,
    });
    return;
  }

  const now = new Date();
  const session: StoredAdRewardSession = {
    id: randomId('adr'),
    studentId: student.id,
    status: 'started',
    rewardCoins: eff.adRewardCoins,
    dayKey: getWibDayKey(now),
    startedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    claimedAt: null,
  };
  db.adRewardSessions.push(session);
  saveDb(db);

  const startBody = (req.body ?? {}) as Record<string, unknown>;
  const isNativeClient = sanitizeText(startBody.platform, 20) === 'native';
  const adUrl = isNativeClient ? null : getSafeAdUrl(db);
  const payload: AdRewardSessionStart = {
    sessionId: session.id,
    rewardCoins: eff.adRewardCoins,
    watchSeconds: status.watchSeconds,
    expiresAt: session.expiresAt,
    adUrl,
    configured: isNativeClient ? true : Boolean(adUrl),
  };
  res.status(201).json(payload);
});

app.post('/api/coins/ad-reward/claim', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const sessionId = sanitizeText(body.sessionId, 60);
  const session = db.adRewardSessions.find(
    (s) => s.id === sessionId && s.studentId === student.id
  );
  if (!session || session.status !== 'started') {
    res.status(400).json({ error: 'Sesi iklan sudah dipakai atau tidak ditemukan.' });
    return;
  }
  const nowMs = Date.now();
  if (nowMs > Date.parse(session.expiresAt)) {
    session.status = 'expired';
    saveDb(db);
    res.status(400).json({ error: 'Sesi iklan sudah kedaluwarsa. Coba lagi ya!' });
    return;
  }
  const watchSeconds = getAdWatchSeconds();
  if (nowMs - Date.parse(session.startedAt) < (watchSeconds - 1) * 1000) {
    res.status(400).json({ error: `Tonton iklannya sampai selesai dulu ya (${watchSeconds} detik)!` });
    return;
  }
  const statusBefore = computeAdRewardStatusLocal(db, student.id);
  if (statusBefore.remainingToday < session.rewardCoins) {
    res.status(429).json({
      error: 'Kuota koin gratis hari ini sudah habis. Balik lagi besok ya!',
      status: statusBefore,
    });
    return;
  }
  if (statusBefore.nextClaimAt) {
    const waitSec = Math.max(1, Math.ceil((Date.parse(statusBefore.nextClaimAt) - nowMs) / 1000));
    res.status(429).json({
      error: `Tunggu ${waitSec} detik lagi sebelum klaim berikutnya ya!`,
      status: statusBefore,
    });
    return;
  }

  const nowIso = new Date(nowMs).toISOString();
  session.status = 'claimed';
  session.claimedAt = nowIso;
  student.coins = (typeof student.coins === 'number' ? student.coins : 0) + session.rewardCoins;
  student.freeCoins = (typeof student.freeCoins === 'number' ? student.freeCoins : 0) + session.rewardCoins;
  student.updatedAt = nowIso;

  const transaction: CoinTransaction = {
    id: randomId('tx'),
    studentId: student.id,
    type: 'ad_reward',
    amount: session.rewardCoins,
    balanceAfter: student.coins,
    description: `Koin gratis dari nonton iklan (+${session.rewardCoins} Koin)`,
    isSandbox: !getSafeAdUrl(),
    createdAt: nowIso,
  };
  db.coinTransactions.push(transaction);
  saveDb(db);

  res.json({
    coins: student.coins,
    freeCoins: student.freeCoins,
    paidCoins: student.paidCoins ?? 0,
    isAdFree: (student.paidCoins ?? 0) > 0,
    transaction,
    status: computeAdRewardStatusLocal(db, student.id),
  });
});

app.post('/api/ads/postback', (req: Request, res: Response) => {
  const db = loadDb();
  const expectedSecret = getEffectiveAdPostbackSecret(getRawSettingsEnv(), db.appSettings);
  if (!expectedSecret) {
    res.status(503).json({ error: 'Ad postback belum dikonfigurasi.' });
    return;
  }
  const providedSecret = req.header('x-ad-postback-secret')?.trim() || '';
  const enc = new TextEncoder();
  const ok =
    providedSecret.length > 0 &&
    timingSafeEqualBytes(enc.encode(providedSecret), enc.encode(expectedSecret));
  if (!ok) {
    res.status(401).json({ error: 'Secret tidak valid.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const studentId = sanitizeText(body.studentId ?? req.query.subid, 60);
  const providerTxId = sanitizeText(body.transactionId ?? req.query.txid, 120);
  if (!studentId || !providerTxId) {
    res.status(400).json({ error: 'studentId dan transactionId wajib diisi.' });
    return;
  }
  if (db.adRewardSessions.some((s) => s.providerTxId === providerTxId)) {
    res.json({ ok: true, skipped: 'duplicate' });
    return;
  }
  const eff = getEffectiveRuntimeSettings(db);
  const statusBefore = computeAdRewardStatusLocal(db, studentId);
  if (statusBefore.remainingToday < eff.adRewardCoins) {
    res.json({ ok: true, skipped: 'daily_cap' });
    return;
  }
  const student = db.students.find((s) => s.id === studentId);
  if (!student) {
    res.status(404).json({ error: 'Siswa tidak ditemukan.' });
    return;
  }
  const nowIso = new Date().toISOString();
  db.adRewardSessions.push({
    id: randomId('adp'),
    studentId,
    status: 'claimed',
    rewardCoins: AD_REWARD_COINS,
    dayKey: getWibDayKey(),
    providerTxId,
    startedAt: nowIso,
    expiresAt: nowIso,
    claimedAt: nowIso,
  });
  student.coins = (typeof student.coins === 'number' ? student.coins : 0) + AD_REWARD_COINS;
  student.freeCoins = (typeof student.freeCoins === 'number' ? student.freeCoins : 0) + AD_REWARD_COINS;
  student.updatedAt = nowIso;
  db.coinTransactions.push({
    id: randomId('tx'),
    studentId,
    type: 'ad_reward',
    amount: AD_REWARD_COINS,
    balanceAfter: student.coins,
    description: `Koin gratis dari nonton iklan (+${AD_REWARD_COINS} Koin)`,
    isSandbox: false,
    createdAt: nowIso,
  });
  saveDb(db);
  res.json({ ok: true, coins: student.coins });
});

app.post('/api/student/register', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = sanitizeText(body.name, 60);
    const gradeRaw = sanitizeText(body.grade, 60);
    const whatsapp = normalizeWhatsApp(body.whatsapp);
    const password = typeof body.password === 'string' ? body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Isi nama kamu minimal 2 huruf dulu ya!' });
      return;
    }
    if (gradeRaw.length < 1) {
      res.status(400).json({ error: 'Kasih tahu kamu kelas berapa dulu ya!' });
      return;
    }
    if (!whatsapp) {
      res.status(400).json({ error: 'Nomor WhatsApp belum valid nih. Contoh: 081234567890' });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: 'Password minimal 6 karakter ya biar akunmu aman!' });
      return;
    }

    const db = loadDb();
    if (db.students.some((s) => s.whatsapp === whatsapp)) {
      res.status(409).json({
        error: 'Nomor WhatsApp ini sudah terdaftar. Yuk pindah ke tab Masuk!',
        code: 'WHATSAPP_EXISTS',
      });
      return;
    }

    const curriculum = resolveCurriculum(gradeRaw);
    const id = randomId('std');
    const token = generateSessionToken();
    const tokenHash = await sha256Hex(token);
    const { hash: passwordHash, salt: passwordSalt } = await hashPassword(password);
    const now = new Date().toISOString();

    const eff = getEffectiveRuntimeSettings(db);
    const welcomeCoins = eff.welcomeBonusCoins;
    const stored: StoredStudent = {
      id,
      name,
      whatsapp,
      passwordHash,
      passwordSalt,
      gradeRaw,
      stage: curriculum.stage,
      fase: curriculum.fase,
      gradeLabel: curriculum.gradeLabel,
      smkMajor: curriculum.smkMajor,
      subjects: curriculum.subjects,
      coins: welcomeCoins,
      freeCoins: welcomeCoins,
      paidCoins: 0,
      isAdFree: false,
      sessionTokenHash: tokenHash,
      createdAt: now,
      updatedAt: now,
    };

    db.students.push(stored);
    db.coinTransactions.push({
      id: randomId('tx'),
      studentId: id,
      type: 'welcome_bonus',
      amount: WELCOME_BONUS_COINS,
      balanceAfter: WELCOME_BONUS_COINS,
      description: `Bonus kenalan pertama (+${WELCOME_BONUS_COINS} Koin Gratis!)`,
      createdAt: now,
    });
    saveDb(db);

    res.setHeader('Set-Cookie', buildSessionCookie(token, isHttpsReq(req), 'none'));
    res.status(201).json({ student: toPublicStudent(stored), sessionToken: token });
  } catch (err) {
    console.error('[Student register error]', err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.' });
  }
});

app.post('/api/student/login', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const whatsapp = normalizeWhatsApp(body.whatsapp);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!whatsapp || !password) {
      res.status(400).json({ error: 'Isi nomor WhatsApp dan password kamu dulu ya!' });
      return;
    }

    if (countRecentTimestamps(localLoginAttempts, whatsapp, 15 * 60 * 1000) >= 10) {
      res
        .status(429)
        .json({ error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit ya.' });
      return;
    }

    const db = loadDb();
    const student = db.students.find((s) => s.whatsapp === whatsapp);
    const valid =
      student && (await verifyPassword(password, student.passwordHash, student.passwordSalt));
    if (!student || !valid) {
      recordTimestamp(localLoginAttempts, whatsapp, 15 * 60 * 1000);
      res.status(401).json({ error: 'Nomor WhatsApp atau password belum cocok. Coba cek lagi ya!' });
      return;
    }

    localLoginAttempts.delete(whatsapp);

    const token = generateSessionToken();
    student.sessionTokenHash = await sha256Hex(token);
    student.updatedAt = new Date().toISOString();
    saveDb(db);

    res.setHeader('Set-Cookie', buildSessionCookie(token, isHttpsReq(req), 'none'));
    res.json({ student: toPublicStudent(student), sessionToken: token });
  } catch (err) {
    console.error('[Student login error]', err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.' });
  }
});

app.get('/api/student/me', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  res.json({ student: student ? toPublicStudent(student) : null });
});

app.patch('/api/student/me', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name ?? student.name, 60);
  const gradeRaw = sanitizeText(body.grade ?? student.gradeRaw, 60);

  if (name.length < 2 || gradeRaw.length < 1) {
    res.status(400).json({ error: 'Nama dan kelas harus diisi dengan benar ya.' });
    return;
  }

  const curriculum = resolveCurriculum(gradeRaw);
  const now = new Date().toISOString();

  student.name = name;
  student.gradeRaw = gradeRaw;
  student.stage = curriculum.stage;
  student.fase = curriculum.fase;
  student.gradeLabel = curriculum.gradeLabel;
  student.smkMajor = curriculum.smkMajor;
  student.subjects = curriculum.subjects;
  student.updatedAt = now;
  saveDb(db);

  res.json({ student: toPublicStudent(student) });
});

app.post('/api/student/logout', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (student) {
    student.sessionTokenHash = null;
    student.updatedAt = new Date().toISOString();
    saveDb(db);
  }
  res.setHeader('Set-Cookie', buildClearSessionCookie(isHttpsReq(req)));
  res.json({ ok: true });
});

app.delete('/api/student/me', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Kamu harus masuk dulu untuk menghapus akun.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) {
    res.status(400).json({ error: 'Masukkan kata sandi kamu untuk konfirmasi hapus akun.' });
    return;
  }

  const valid = await verifyPassword(password, student.passwordHash, student.passwordSalt);
  if (!valid) {
    res.status(401).json({ error: 'Kata sandi belum cocok. Cek lagi ya!' });
    return;
  }

  // Delete stored homework images from disk safely
  const studentHomework = db.homework.filter((h) => h.studentId === student.id);
  for (const h of studentHomework) {
    if (h.imageKey) {
      const safePath = resolveSafeImagePath(h.imageKey);
      if (safePath && fs.existsSync(safePath)) {
        try {
          fs.unlinkSync(safePath);
        } catch {
          // Ignore unlink errors
        }
      }
    }
  }

  db.homework = db.homework.filter((h) => h.studentId !== student.id);
  db.coinTransactions = db.coinTransactions.filter((tx) => tx.studentId !== student.id);
  db.paymentOrders = db.paymentOrders.filter((o) => o.studentId !== student.id);
  db.adRewardSessions = db.adRewardSessions.filter((s) => s.studentId !== student.id);
  db.passwordResetCodes = db.passwordResetCodes.filter((r) => r.studentId !== student.id);
  db.students = db.students.filter((s) => s.id !== student.id);
  saveDb(db);

  res.setHeader('Set-Cookie', buildClearSessionCookie(isHttpsReq(req)));
  res.json({ ok: true });
});

app.post('/api/student/password-reset/request', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const whatsapp = normalizeWhatsApp(body.whatsapp);
    if (!whatsapp) {
      res.status(400).json({ error: 'Nomor WA belum valid nih. Contoh: 081234567890' });
      return;
    }

    const db = loadDb();
    const waConfig = getEffectiveWautomationConfig(getRawSettingsEnv(), db.appSettings);
    if (!isWautomationConfigured(waConfig)) {
      res.status(503).json({
        error:
          'Layanan reset kata sandi via WhatsApp belum diaktifkan. Hubungi admin Guru Les untuk mengaktifkan Wautomation.',
      });
      return;
    }

    const nowMs = Date.now();
    const oneHourAgo = nowMs - 60 * 60 * 1000;
    const recentForWa = db.passwordResetCodes
      .filter((r) => r.whatsapp === whatsapp && Date.parse(r.createdAt) >= oneHourAgo)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    if (recentForWa.length > 0) {
      const elapsedMs = nowMs - Date.parse(recentForWa[0].createdAt);
      if (elapsedMs < PASSWORD_RESET_COOLDOWN_MS) {
        const waitSec = Math.max(1, Math.ceil((PASSWORD_RESET_COOLDOWN_MS - elapsedMs) / 1000));
        res.status(429).json({
          error: `Tunggu ${waitSec} detik lagi sebelum kirim ulang kode ya.`,
          retryAfterSeconds: waitSec,
        });
        return;
      }
      if (recentForWa.length >= PASSWORD_RESET_MAX_PER_HOUR) {
        res.status(429).json({
          error: 'Terlalu banyak permintaan kode reset. Coba lagi dalam 1 jam ya.',
        });
        return;
      }
    }

    const student = db.students.find((s) => s.whatsapp === whatsapp);
    if (!student) {
      res.status(404).json({
        error: 'Nomor WA ini belum terdaftar di Guru Les. Cek nomornya atau daftar akun baru ya.',
      });
      return;
    }

    const otpCode = generateNumericOtp(6);
    const otpSalt = generateOtpSalt();
    const otpHash = await hashOtpCode(otpCode, otpSalt);
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + PASSWORD_RESET_OTP_TTL_MS).toISOString();
    const runtime = getEffectiveRuntimeSettings(db);
    const resetId = randomId('rst');

    // Invalidate older unused reset codes and persist new OTP BEFORE sending,
    // so if Wautomation delivers the WA message but responds slowly, the code still works!
    for (const existing of db.passwordResetCodes) {
      if (existing.studentId === student.id && !existing.usedAt) {
        existing.usedAt = nowIso;
      }
    }
    db.passwordResetCodes.push({
      id: resetId,
      studentId: student.id,
      whatsapp,
      codeHash: otpHash,
      codeSalt: otpSalt,
      attempts: 0,
      expiresAt,
      usedAt: null,
      createdAt: nowIso,
    });
    saveDb(db);

    const sendRes = await sendWautomationMessage(
      waConfig,
      whatsapp,
      buildPasswordResetWhatsAppText(student.name, otpCode, runtime.appName || 'Guru Les')
    );

    if (!sendRes.ok && !sendRes.timedOut) {
      // Genuine gateway rejection: remove the newly created OTP so student isn't rate-limited
      const latestDb = loadDb();
      latestDb.passwordResetCodes = latestDb.passwordResetCodes.filter((r) => r.id !== resetId);
      saveDb(latestDb);
      res.status(502).json({
        error: 'Gagal mengirim kode ke WhatsApp. Coba lagi sebentar ya.',
      });
      return;
    }

    res.json({
      ok: true,
      deliveryDelayed: Boolean(sendRes.timedOut),
      expiresInSeconds: Math.round(PASSWORD_RESET_OTP_TTL_MS / 1000),
      cooldownSeconds: Math.round(PASSWORD_RESET_COOLDOWN_MS / 1000),
    });
  } catch (err) {
    console.error('[Password reset request error]', err);
    res.status(500).json({
      error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
    });
  }
});

app.post('/api/student/password-reset/confirm', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const whatsapp = normalizeWhatsApp(body.whatsapp);
    const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '').trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!whatsapp) {
      res.status(400).json({ error: 'Nomor WA tidak valid.' });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Masukkan 6 digit kode verifikasi yang dikirim ke WA kamu ya.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter ya!' });
      return;
    }

    const db = loadDb();
    const student = db.students.find((s) => s.whatsapp === whatsapp);
    if (!student) {
      res.status(400).json({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' });
      return;
    }

    const nowMs = Date.now();
    const latest = db.passwordResetCodes
      .filter((r) => r.studentId === student.id && !r.usedAt)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];

    if (!latest || Date.parse(latest.expiresAt) < nowMs) {
      res.status(400).json({ error: 'Kode verifikasi sudah kedaluwarsa. Minta kode baru ya!' });
      return;
    }

    if (latest.attempts >= PASSWORD_RESET_MAX_ATTEMPTS) {
      latest.usedAt = new Date(nowMs).toISOString();
      saveDb(db);
      res.status(429).json({ error: 'Terlalu banyak percobaan salah. Minta kode reset baru ya.' });
      return;
    }

    const matches = await verifyOtpCodeHash(code, latest.codeSalt, latest.codeHash);
    if (!matches) {
      latest.attempts += 1;
      saveDb(db);
      const remaining = Math.max(0, PASSWORD_RESET_MAX_ATTEMPTS - latest.attempts);
      res.status(400).json({
        error:
          remaining > 0
            ? `Kode verifikasi salah. Sisa percobaan: ${remaining}x.`
            : 'Terlalu banyak percobaan salah. Minta kode reset baru ya.',
      });
      return;
    }

    const { hash, salt } = await hashPassword(newPassword);
    const nowIso = new Date(nowMs).toISOString();
    student.passwordHash = hash;
    student.passwordSalt = salt;
    student.sessionTokenHash = null; // Invalidate existing sessions on password change
    student.updatedAt = nowIso;
    latest.usedAt = nowIso;
    saveDb(db);

    res.json({ ok: true });
  } catch (err) {
    console.error('[Password reset confirm error]', err);
    res.status(500).json({
      error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
    });
  }
});

app.get('/api/images/:key', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).send('Unauthorized');
    return;
  }
  const key = String(req.params.key || '');
  const safePath = resolveSafeImagePath(key);
  if (!safePath) {
    res.status(400).send('Invalid image key');
    return;
  }
  const record = db.homework.find((h) => h.imageKey === key && h.studentId === student.id);
  if (!record || !fs.existsSync(safePath)) {
    res.status(404).send('Not Found');
    return;
  }
  res.setHeader('Content-Type', record.imageMime || 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  fs.createReadStream(safePath).pipe(res);
});

app.get('/api/homework/history', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }
  const items = db.homework
    .filter((h) => h.studentId === student.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
  res.json({ items });
});

app.post('/api/homework/solve', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }

  if (countRecentTimestamps(localSolveAttempts, student.id, 60 * 1000) >= 10) {
    res.status(429).json({ error: 'Terlalu cepat! Tunggu sebentar sebelum mengirim soal lagi.' });
    return;
  }
  recordTimestamp(localSolveAttempts, student.id, 60 * 1000);

  const body = (req.body ?? {}) as Record<string, unknown>;
  const subject = sanitizeText(body.subject, 80);
  const inputModeRaw = sanitizeText(body.inputMode, 16);
  const inputMode: HomeworkInputMode =
    inputModeRaw === 'camera' || inputModeRaw === 'upload' ? inputModeRaw : 'text';
  const questionText = sanitizeText(body.questionText, 3000);
  const rawImage = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';

  if (!subject) {
    res.status(400).json({ error: 'Pilih mata pelajaran dulu yuk!' });
    return;
  }
  if (!questionText && !rawImage) {
    res.status(400).json({ error: 'Foto soal, upload gambar, atau ketik soalnya dulu ya!' });
    return;
  }

  const solveCost = getEffectiveRuntimeSettings(db).solveCostCoins;

  if (student.coins < solveCost) {
    res.status(402).json({
      error: `Koin kamu tinggal ${student.coins} nih (butuh ${solveCost} Koin). Yuk isi koin dulu biar bisa lanjut!`,
      code: 'INSUFFICIENT_COINS',
      requiredCoins: solveCost,
      currentCoins: student.coins,
    });
    return;
  }

  let imageKey: string | null = null;
  let imageMime: string | null = null;
  let validatedDataUrl: string | null = null;

  if (rawImage) {
    try {
      const decoded = validateAndDecodeImageDataUrl(rawImage);
      imageKey = `${randomId('hw')}.${decoded.extension}`;
      imageMime = decoded.mimeType;
      validatedDataUrl = decoded.dataUrl;

      const targetPath = resolveSafeImagePath(imageKey);
      if (!targetPath) throw new Error('Nama file tidak valid.');
      ensureStorageDirs();
      fs.writeFileSync(targetPath, decoded.bytes);
    } catch (err) {
      console.error('[Homework image decode/store error]', err);
      res.status(500).json({
        error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const freeAvail = typeof student.freeCoins === 'number' ? Math.max(0, student.freeCoins) : 0;
  const spentFromFree = Math.min(freeAvail, solveCost);
  const spentFromPaid = Math.max(0, solveCost - spentFromFree);
  student.freeCoins = Math.max(0, freeAvail - spentFromFree);
  student.paidCoins = Math.max(0, (student.paidCoins ?? 0) - spentFromPaid);
  student.isAdFree = student.paidCoins > 0;
  student.coins -= solveCost;
  student.updatedAt = now;

  db.coinTransactions.push({
    id: randomId('tx'),
    studentId: student.id,
    type: 'solve_spend',
    amount: -solveCost,
    balanceAfter: student.coins,
    description: `Kerjain soal ${subject} (-${solveCost} Koin)`,
    createdAt: now,
  });

  const session: HomeworkSession = {
    id: randomId('sol'),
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

  db.homework.push(session);
  saveDb(db);

  const studentSnapshot = toPublicStudent(student);
  const sessionId = session.id;
  const studentId = student.id;

  res.status(202).json({ session, coins: student.coins });

  void (async () => {
    try {
      const solved = await solveHomeworkWithCloudflareAI(getAiEnv(), {
        student: studentSnapshot,
        subject,
        questionText,
        imageDataUrl: validatedDataUrl,
      });

      const latestDb = loadDb();
      const target = latestDb.homework.find(
        (h) => h.id === sessionId && h.studentId === studentId && h.status === 'processing'
      );
      if (!target) return;
      target.status = 'done';
      target.answer = solved.answer;
      target.modelUsed = solved.modelUsed;
      target.isDemo = solved.isDemo;
      target.updatedAt = new Date().toISOString();
      saveDb(latestDb);
    } catch (aiErr) {
      const latestDb = loadDb();
      const target = latestDb.homework.find(
        (h) => h.id === sessionId && h.studentId === studentId && h.status === 'processing'
      );
      if (!target) return;

      const refundTime = new Date().toISOString();
      const targetStudent = latestDb.students.find((s) => s.id === studentId);
      if (targetStudent && target.coinsSpent > 0) {
        targetStudent.coins += target.coinsSpent;
        targetStudent.freeCoins =
          (typeof targetStudent.freeCoins === 'number' ? targetStudent.freeCoins : 0) +
          target.coinsSpent;
        targetStudent.updatedAt = refundTime;
        latestDb.coinTransactions.push({
          id: randomId('tx'),
          studentId,
          type: 'refund',
          amount: target.coinsSpent,
          balanceAfter: targetStudent.coins,
          description: `Koin balik otomatis (AI lagi sibuk pas bahas ${subject})`,
          createdAt: refundTime,
        });
      }

      console.error('[Homework AI solve error]', aiErr);
      target.status = 'error';
      target.coinsSpent = 0;
      target.errorMessage = 'Terjadi kesalahan pada server. Coba lagi sebentar ya.';
      target.updatedAt = refundTime;
      saveDb(latestDb);
    }
  })();
});

app.post('/api/homework/:id/followup', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }

  if (countRecentTimestamps(localFreeAiAttempts, student.id, 60 * 1000) >= 15) {
    res.status(429).json({ error: 'Terlalu cepat! Tunggu sebentar sebelum bertanya lagi ya.' });
    return;
  }
  recordTimestamp(localFreeAiAttempts, student.id, 60 * 1000);

  const sessionId = String(req.params.id || '');
  const session = db.homework.find((h) => h.id === sessionId && h.studentId === student.id);
  if (!session) {
    res.status(404).json({ error: 'Sesi PR nggak ketemu.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const question = sanitizeText(body.question, 600);
  if (question.length < 2) {
    res.status(400).json({ error: 'Tulis pertanyaan lanjutanmu dulu ya!' });
    return;
  }

  try {
    const reply = await answerFollowUpWithCloudflareAI(getAiEnv(), {
      student: toPublicStudent(student),
      subject: session.subject,
      detectedQuestion: session.answer?.detectedQuestion || session.questionText,
      shortAnswer: session.answer?.shortAnswer || '',
      history: session.followUps,
      question,
    });

    const entry: FollowUpEntry = {
      question,
      answer: reply.answer,
      createdAt: new Date().toISOString(),
    };
    session.followUps.push(entry);
    session.updatedAt = entry.createdAt;
    saveDb(db);

    res.json({ entry, followUps: session.followUps, isDemo: reply.isDemo });
  } catch (err) {
    console.error('[Homework followup error]', err);
    res.status(500).json({
      error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
    });
  }
});

// POST /api/homework/:id/quiz/generate (free!)
app.post('/api/homework/:id/quiz/generate', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }

  if (countRecentTimestamps(localFreeAiAttempts, student.id, 60 * 1000) >= 15) {
    res.status(429).json({ error: 'Terlalu cepat! Tunggu sebentar sebelum membuat kuis baru ya.' });
    return;
  }
  recordTimestamp(localFreeAiAttempts, student.id, 60 * 1000);

  const sessionId = String(req.params.id || '');
  const session = db.homework.find((h) => h.id === sessionId && h.studentId === student.id);
  if (!session) {
    res.status(404).json({ error: 'Sesi PR nggak ketemu.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const forceNew = Boolean(body.forceNew);

  if (
    !forceNew &&
    session.quiz &&
    Array.isArray(session.quiz.questions) &&
    session.quiz.questions.length >= 10
  ) {
    res.json({ quiz: session.quiz, session });
    return;
  }

  try {
    const generated = await generateQuizWithCloudflareAI(getAiEnv(), {
      student: toPublicStudent(student),
      subject: session.subject,
      detectedQuestion: session.answer?.detectedQuestion || session.questionText || session.subject,
      shortAnswer: session.answer?.shortAnswer || '',
      formulas: session.answer?.formulas || [],
      tutorTip: session.answer?.tutorTip || '',
    });

    const now = new Date().toISOString();
    const prev = session.quiz;
    const nextQuiz: HomeworkQuizState = {
      questions: generated.questions,
      bestScore: prev?.bestScore ?? 0,
      totalQuestions: generated.questions.length,
      attemptsCount: prev?.attemptsCount ?? 0,
      bonusClaimed: prev?.bonusClaimed ?? false,
      lastAttempt: prev?.lastAttempt ?? null,
      generatedAt: now,
      isDemo: generated.isDemo,
    };

    session.quiz = nextQuiz;
    session.updatedAt = now;
    saveDb(db);

    res.json({ quiz: nextQuiz, session });
  } catch (err) {
    console.error('[Homework quiz generate error]', err);
    res.status(500).json({
      error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
    });
  }
});

// POST /api/homework/:id/quiz/complete (authoritative scoring + +1 bonus coin once per PR if >= 8/10)
app.post('/api/homework/:id/quiz/complete', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }

  const sessionId = String(req.params.id || '');
  const session = db.homework.find((h) => h.id === sessionId && h.studentId === student.id);
  if (!session || !session.quiz || session.quiz.questions.length === 0) {
    res.status(404).json({ error: 'Kuis belum siap. Mulai kuis dulu ya!' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const isRetryWrongOnly = Boolean(body.isRetryWrongOnly);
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

  const quiz = session.quiz;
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

  if (!isRetryWrongOnly && total >= 10 && score >= 8 && !quiz.bonusClaimed) {
    bonusCoinsAwarded = 1;
    student.coins += bonusCoinsAwarded;
    student.freeCoins = (student.freeCoins ?? 0) + bonusCoinsAwarded;
    student.updatedAt = now;
    quiz.bonusClaimed = true;
    db.coinTransactions.push({
      id: randomId('tx'),
      studentId: student.id,
      type: 'welcome_bonus',
      amount: bonusCoinsAwarded,
      balanceAfter: student.coins,
      description: `Bonus Kuis 10 Soal (${session.subject} · Skor ${score}/${total})`,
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

  session.quiz = quiz;
  session.updatedAt = now;
  saveDb(db);

  res.json({
    summary,
    quiz,
    coins: student.coins,
    freeCoins: student.freeCoins,
    paidCoins: student.paidCoins,
    bonusCoinsAwarded,
  });
});

app.get('/api/homework/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }
  const session = db.homework.find(
    (h) => h.id === String(req.params.id || '') && h.studentId === student.id
  );
  if (!session) {
    res.status(404).json({ error: 'Sesi PR nggak ketemu.' });
    return;
  }

  const ageMs = Date.now() - Date.parse(session.createdAt);
  if (session.status === 'processing' && Number.isFinite(ageMs) && ageMs > 75_000) {
    const nowIso = new Date().toISOString();
    const timeoutMsg =
      'Proses membaca foto terlalu lama. Tenang, koinmu sudah balik otomatis — coba kirim ulang atau foto lebih dekat ya!';
    if (session.coinsSpent > 0) {
      student.coins += session.coinsSpent;
      student.freeCoins =
        (typeof student.freeCoins === 'number' ? student.freeCoins : 0) +
        session.coinsSpent;
      student.updatedAt = nowIso;
      db.coinTransactions.push({
        id: randomId('tx'),
        studentId: student.id,
        type: 'refund',
        amount: session.coinsSpent,
        balanceAfter: student.coins,
        description: `Koin balik otomatis (timeout saat bahas ${session.subject})`,
        createdAt: nowIso,
      });
    }
    session.status = 'error';
    session.coinsSpent = 0;
    session.errorMessage = timeoutMsg;
    session.updatedAt = nowIso;
    saveDb(db);
  }

  res.json({ session, coins: student.coins });
});

app.delete('/api/homework/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk daftar dulu ya.' });
    return;
  }
  const idx = db.homework.findIndex(
    (h) => h.id === String(req.params.id || '') && h.studentId === student.id
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Sesi PR nggak ketemu.' });
    return;
  }
  const [removed] = db.homework.splice(idx, 1);
  if (removed.imageKey) {
    const safePath = resolveSafeImagePath(removed.imageKey);
    if (safePath && fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
  }
  saveDb(db);
  res.json({ ok: true });
});

// ======================== ADMIN DASHBOARD API ========================

function buildAdminMemberRecords(db: LocalDatabase): AdminMemberRecord[] {
  const hwCount = new Map<string, number>();
  for (const h of db.homework) {
    hwCount.set(h.studentId, (hwCount.get(h.studentId) ?? 0) + 1);
  }
  const paidCount = new Map<string, number>();
  const spentMap = new Map<string, number>();
  for (const o of db.paymentOrders) {
    if (o.status === 'paid') {
      paidCount.set(o.studentId, (paidCount.get(o.studentId) ?? 0) + 1);
      spentMap.set(o.studentId, (spentMap.get(o.studentId) ?? 0) + o.amountIdr);
    }
  }
  return db.students
    .map((s) => {
      const pub = toPublicStudent(s);
      return {
        id: pub.id,
        name: pub.name,
        whatsapp: pub.whatsapp ?? null,
        gradeRaw: pub.gradeRaw,
        gradeLabel: pub.gradeLabel,
        stage: pub.stage,
        fase: pub.fase,
        coins: pub.coins,
        freeCoins: pub.freeCoins ?? 0,
        paidCoins: pub.paidCoins ?? 0,
        isAdFree: Boolean(pub.isAdFree),
        homeworkCount: hwCount.get(pub.id) ?? 0,
        paidOrderCount: paidCount.get(pub.id) ?? 0,
        totalSpentIdr: spentMap.get(pub.id) ?? 0,
        createdAt: pub.createdAt,
        updatedAt: pub.updatedAt,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function buildAdminInvoiceRecords(db: LocalDatabase): AdminInvoiceRecord[] {
  const studentMap = new Map(db.students.map((s) => [s.id, s]));
  return [...db.paymentOrders]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((o) => {
      const st = studentMap.get(o.studentId);
      return {
        ...o,
        studentName: st?.name ?? 'Siswa terhapus',
        studentWhatsApp: st?.whatsapp ?? null,
        studentGradeLabel: st?.gradeLabel ?? '-',
      };
    });
}

async function createAdminSession(
  res: Response,
  req: Request,
  db: LocalDatabase,
  admin: AdminAccountPublic
): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.adminSessions = db.adminSessions
    .filter((s) => Date.parse(s.expiresAt) > now.getTime())
    .slice(-19);
  db.adminSessions.push({
    tokenHash,
    adminId: admin.id,
    adminName: admin.name,
    adminEmail: admin.email,
    source: admin.source,
    expiresAt,
    createdAt: now.toISOString(),
  });
  saveDb(db);
  res.setHeader('Set-Cookie', buildAdminSessionCookie(token, isHttpsReq(req)));
  return token;
}

app.get('/api/admin/auth/status', async (req: Request, res: Response) => {
  const db = loadDb();
  const envOverrideActive = Boolean(process.env.ADMIN_PASSWORD?.trim());
  const needsSetup = !envOverrideActive && db.adminAccounts.length === 0 && !db.adminAccount;
  const admin = await getAuthenticatedAdmin(req, db);
  res.json({
    needsSetup,
    authenticated: Boolean(admin),
    envOverrideActive,
    admin,
  });
});

app.post('/api/admin/auth/setup', async (req: Request, res: Response) => {
  const setupSecret = typeof process.env.ADMIN_SETUP_SECRET === 'string' ? process.env.ADMIN_SETUP_SECRET : '';
  if (setupSecret) {
    const providedSetupSecret = req.header('x-admin-setup-secret') || '';
    const enc = new TextEncoder();
    const ok =
      providedSetupSecret.length > 0 &&
      timingSafeEqualBytes(enc.encode(providedSetupSecret), enc.encode(setupSecret));
    if (!ok) {
      res.status(401).json({ error: 'Secret setup admin tidak valid.' });
      return;
    }
  }

  const db = loadDb();
  if (process.env.ADMIN_PASSWORD?.trim() || db.adminAccounts.length > 0 || db.adminAccount) {
    res.status(409).json({ error: 'Akun admin sudah terdaftar. Silakan masuk dengan akun admin.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name, 60) || 'Admin Guru Les';
  const email = sanitizeText(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Masukkan alamat email admin yang valid.' });
    return;
  }
  if (password.length < 8 || password.length > 100) {
    res.status(400).json({ error: 'Kata sandi admin minimal 8 karakter.' });
    return;
  }
  const { hash, salt } = await hashPassword(password);
  const now = new Date().toISOString();
  const createdAccount: StoredAdminAccount = {
    id: randomId('adm'),
    name,
    email,
    role: 'superadmin',
    passwordHash: hash,
    passwordSalt: salt,
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };
  db.adminAccount = createdAccount;
  db.adminAccounts = [createdAccount];
  const pub: AdminAccountPublic = {
    id: createdAccount.id,
    name: createdAccount.name,
    email: createdAccount.email,
    role: 'superadmin',
    source: 'db',
    lastLoginAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const adminToken = await createAdminSession(res, req, db, pub);
  res.status(201).json({ admin: pub, adminToken });
});

app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
  const db = loadDb();
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email = sanitizeText(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    res.status(400).json({ error: 'Masukkan email dan kata sandi admin.' });
    return;
  }

  const adminLoginKey = `admin:${email}`;
  if (countRecentTimestamps(localLoginAttempts, adminLoginKey, 15 * 60 * 1000) >= 10) {
    res
      .status(429)
      .json({ error: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit ya.' });
    return;
  }

  const envPass = process.env.ADMIN_PASSWORD?.trim();
  const envEmail = (process.env.ADMIN_EMAIL?.trim() || 'admin@gurules.id').toLowerCase();
  if (envPass) {
    const enc = new TextEncoder();
    const passOk = timingSafeEqualBytes(enc.encode(password), enc.encode(envPass));
    if (passOk && email === envEmail) {
      localLoginAttempts.delete(adminLoginKey);
      const now = new Date().toISOString();
      const pub: AdminAccountPublic = {
        id: 'adm_env',
        name: 'Super Admin',
        email: envEmail,
        role: 'superadmin',
        source: 'env',
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      };
      const adminToken = await createAdminSession(res, req, db, pub);
      res.json({ admin: pub, adminToken });
      return;
    }
  }

  const matchedAdmin = db.adminAccounts.find((a) => a.email.toLowerCase() === email);
  if (matchedAdmin) {
    const valid = await verifyPassword(password, matchedAdmin.passwordHash, matchedAdmin.passwordSalt);
    if (valid) {
      localLoginAttempts.delete(adminLoginKey);
      const now = new Date().toISOString();
      matchedAdmin.lastLoginAt = now;
      matchedAdmin.updatedAt = now;
      const pub: AdminAccountPublic = {
        id: matchedAdmin.id,
        name: matchedAdmin.name,
        email: matchedAdmin.email,
        role: matchedAdmin.role ?? 'superadmin',
        source: 'db',
        lastLoginAt: now,
        createdAt: matchedAdmin.createdAt,
        updatedAt: matchedAdmin.updatedAt,
      };
      const adminToken = await createAdminSession(res, req, db, pub);
      res.json({ admin: pub, adminToken });
      return;
    }
  }

  recordTimestamp(localLoginAttempts, adminLoginKey, 15 * 60 * 1000);
  res.status(401).json({ error: 'Email atau kata sandi admin salah.' });
});

app.post('/api/admin/auth/logout', async (req: Request, res: Response) => {
  const db = loadDb();
  const token = extractAdminToken({
    authorization: req.header('authorization'),
    cookie: req.header('cookie'),
  });
  if (token) {
    const hash = await sha256Hex(token);
    db.adminSessions = db.adminSessions.filter((s) => s.tokenHash !== hash);
    saveDb(db);
  }
  res.setHeader('Set-Cookie', buildClearAdminCookie(isHttpsReq(req)));
  res.json({ ok: true });
});

app.post('/api/admin/auth/password', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Sesi admin tidak valid.' });
    return;
  }
  const target = db.adminAccounts.find((a) => a.id === admin.id);
  if (admin.source !== 'db' || !target) {
    res.status(400).json({
      error: 'Akun admin ini dikelola lewat environment variable (ADMIN_PASSWORD). Ubah langsung di pengaturan server.',
    });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newName = sanitizeText(body.name, 60);
  const newEmail = sanitizeText(body.email, 120).toLowerCase();
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  const ok = await verifyPassword(currentPassword, target.passwordHash, target.passwordSalt);
  if (!ok) {
    res.status(401).json({ error: 'Kata sandi saat ini tidak sesuai.' });
    return;
  }
  if (newName.length >= 2) target.name = newName;
  if (newEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    if (db.adminAccounts.some((a) => a.id !== target.id && a.email.toLowerCase() === newEmail)) {
      res.status(409).json({ error: 'Email sudah digunakan oleh admin lain.' });
      return;
    }
    target.email = newEmail;
  }
  if (newPassword) {
    if (newPassword.length < 8 || newPassword.length > 100) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }
    const { hash, salt } = await hashPassword(newPassword);
    target.passwordHash = hash;
    target.passwordSalt = salt;
  }
  target.updatedAt = new Date().toISOString();
  if (db.adminAccount?.id === target.id) db.adminAccount = target;
  for (const s of db.adminSessions) {
    if (s.adminId === target.id) {
      s.adminName = target.name;
      s.adminEmail = target.email;
    }
  }
  saveDb(db);
  res.json({
    admin: {
      id: target.id,
      name: target.name,
      email: target.email,
      role: target.role ?? 'superadmin',
      source: 'db',
      lastLoginAt: target.lastLoginAt ?? null,
      createdAt: target.createdAt,
      updatedAt: target.updatedAt,
    },
  });
});

app.get('/api/admin/overview', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const todayKey = getWibDayKey();
  const members = buildAdminMemberRecords(db);
  const invoices = buildAdminInvoiceRecords(db);

  const stats: AdminOverviewStats = {
    totalMembers: members.length,
    newMembersToday: members.filter((m) => getWibDayKey(new Date(m.createdAt)) === todayKey).length,
    totalHomeworkSolved: db.homework.filter((h) => h.status === 'done').length,
    totalCoinsInCirculation: members.reduce((sum, m) => sum + m.coins, 0),
    totalPaidCoins: members.reduce((sum, m) => sum + m.paidCoins, 0),
    totalFreeCoins: members.reduce((sum, m) => sum + m.freeCoins, 0),
    totalInvoices: invoices.length,
    paidInvoices: invoices.filter((o) => o.status === 'paid').length,
    pendingInvoices: invoices.filter((o) => o.status === 'pending').length,
    expiredOrFailedInvoices: invoices.filter((o) => o.status === 'expired' || o.status === 'failed').length,
    totalRevenueIdr: invoices.filter((o) => o.status === 'paid').reduce((sum, o) => sum + o.amountIdr, 0),
    revenueTodayIdr: invoices
      .filter((o) => o.status === 'paid' && o.paidAt && getWibDayKey(new Date(o.paidAt)) === todayKey)
      .reduce((sum, o) => sum + o.amountIdr, 0),
    adClaimsToday: db.adRewardSessions.filter((s) => s.dayKey === todayKey && s.status === 'claimed').length,
  };

  res.json({
    stats,
    recentInvoices: invoices.slice(0, 8),
    recentMembers: members.slice(0, 8),
  });
});

app.get('/api/admin/members', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  const stage = sanitizeText(req.query.stage, 10).toUpperCase();
  let items = buildAdminMemberRecords(db);
  if (stage && ['SD', 'SMP', 'SMA', 'SMK'].includes(stage)) {
    items = items.filter((m) => m.stage === stage);
  }
  if (q) {
    items = items.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.whatsapp || '').toLowerCase().includes(q) ||
        m.gradeLabel.toLowerCase().includes(q)
    );
  }
  res.json({ items, total: items.length });
});

app.post('/api/admin/members', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name, 60);
  const gradeRaw = sanitizeText(body.grade, 60);
  const whatsapp = normalizeWhatsApp(body.whatsapp);
  const password = typeof body.password === 'string' ? body.password : '';
  const eff = getEffectiveRuntimeSettings(db);
  const freeCoins = clampInt(
    body.freeCoins,
    0,
    100_000,
    body.freeCoins === undefined ? eff.welcomeBonusCoins : 0
  );
  const paidCoins = clampInt(body.paidCoins, 0, 100_000, 0);
  const totalCoins = freeCoins + paidCoins;

  if (name.length < 2) {
    res.status(400).json({ error: 'Nama pelanggan minimal 2 karakter.' });
    return;
  }
  if (gradeRaw.length < 1) {
    res.status(400).json({ error: 'Pilih kelas / jenjang pelanggan terlebih dahulu.' });
    return;
  }
  if (!whatsapp) {
    res.status(400).json({ error: 'Nomor WhatsApp tidak valid. Contoh: 081234567890' });
    return;
  }
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
    return;
  }
  if (db.students.some((s) => s.whatsapp === whatsapp)) {
    res.status(409).json({ error: 'Nomor WhatsApp ini sudah terdaftar pada pelanggan lain.' });
    return;
  }

  const curriculum = resolveCurriculum(gradeRaw);
  const { hash, salt } = await hashPassword(password);
  const id = randomId('std');
  const now = new Date().toISOString();

  const stored: StoredStudent = {
    id,
    name,
    whatsapp,
    passwordHash: hash,
    passwordSalt: salt,
    gradeRaw,
    stage: curriculum.stage,
    fase: curriculum.fase,
    gradeLabel: curriculum.gradeLabel,
    smkMajor: curriculum.smkMajor,
    subjects: curriculum.subjects,
    coins: totalCoins,
    freeCoins,
    paidCoins,
    isAdFree: paidCoins > 0,
    sessionTokenHash: null,
    createdAt: now,
    updatedAt: now,
  };
  db.students.push(stored);
  if (totalCoins > 0) {
    db.coinTransactions.push({
      id: randomId('tx'),
      studentId: id,
      type: 'admin_adjust',
      amount: totalCoins,
      balanceAfter: totalCoins,
      description: `Saldo awal pendaftaran oleh Admin (${paidCoins} Beli · ${freeCoins} Gratis)`,
      createdAt: now,
    });
  }
  saveDb(db);
  const member = buildAdminMemberRecords(db).find((m) => m.id === id);
  res.status(201).json({ member });
});

app.get('/api/admin/members/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const memberId = String(req.params.id || '');
  const student = db.students.find((s) => s.id === memberId);
  if (!student) {
    res.status(404).json({ error: 'Member tidak ditemukan.' });
    return;
  }
  const transactions = db.coinTransactions
    .filter((t) => t.studentId === memberId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 40);
  const invoices = buildAdminInvoiceRecords(db)
    .filter((o) => o.studentId === memberId)
    .slice(0, 30);
  const hwAll = db.homework
    .filter((h) => h.studentId === memberId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const homework: AdminHomeworkSummary[] = hwAll.slice(0, 30).map((h) => ({
    id: h.id,
    studentId: h.studentId,
    subject: h.subject,
    inputMode: h.inputMode,
    questionText: h.questionText,
    status: h.status,
    coinsSpent: h.coinsSpent ?? 0,
    createdAt: h.createdAt,
  }));
  res.json({
    member: toPublicStudent(student),
    homeworkCount: hwAll.length,
    homework,
    transactions,
    invoices,
  });
});

app.put('/api/admin/members/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const memberId = String(req.params.id || '');
  const student = db.students.find((s) => s.id === memberId);
  if (!student) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name ?? student.name, 60);
  const gradeRaw = sanitizeText(body.grade ?? student.gradeRaw, 60);
  if (name.length < 2) {
    res.status(400).json({ error: 'Nama pelanggan minimal 2 karakter.' });
    return;
  }
  if (gradeRaw.length < 1) {
    res.status(400).json({ error: 'Kelas pelanggan tidak boleh kosong.' });
    return;
  }

  let nextWhatsapp: string | null = student.whatsapp ?? null;
  if (body.whatsapp !== undefined) {
    const rawWa = typeof body.whatsapp === 'string' ? body.whatsapp.trim() : '';
    if (!rawWa) {
      nextWhatsapp = null;
    } else {
      const normalized = normalizeWhatsApp(rawWa);
      if (!normalized) {
        res.status(400).json({ error: 'Nomor WhatsApp tidak valid. Contoh: 081234567890' });
        return;
      }
      if (db.students.some((s) => s.id !== memberId && s.whatsapp === normalized)) {
        res.status(409).json({ error: 'Nomor WhatsApp sudah dipakai oleh pelanggan lain.' });
        return;
      }
      nextWhatsapp = normalized;
    }
  }

  const curriculum = resolveCurriculum(gradeRaw);
  student.name = name;
  student.whatsapp = nextWhatsapp;
  student.gradeRaw = gradeRaw;
  student.stage = curriculum.stage;
  student.fase = curriculum.fase;
  student.gradeLabel = curriculum.gradeLabel;
  student.smkMajor = curriculum.smkMajor;
  student.subjects = curriculum.subjects;
  student.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ member: toPublicStudent(student) });
});

app.delete('/api/admin/members/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const memberId = String(req.params.id || '');
  const exists = db.students.some((s) => s.id === memberId);
  if (!exists) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }
  for (const h of db.homework.filter((item) => item.studentId === memberId)) {
    if (h.imageKey) {
      const safePath = resolveSafeImagePath(h.imageKey);
      if (safePath && fs.existsSync(safePath)) {
        try {
          fs.unlinkSync(safePath);
        } catch {
          // ignore
        }
      }
    }
  }
  db.homework = db.homework.filter((h) => h.studentId !== memberId);
  db.coinTransactions = db.coinTransactions.filter((t) => t.studentId !== memberId);
  db.paymentOrders = db.paymentOrders.filter((o) => o.studentId !== memberId);
  db.adRewardSessions = db.adRewardSessions.filter((a) => a.studentId !== memberId);
  db.passwordResetCodes = db.passwordResetCodes.filter((r) => r.studentId !== memberId);
  db.students = db.students.filter((s) => s.id !== memberId);
  saveDb(db);
  res.json({ ok: true });
});

app.delete('/api/admin/homework/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const hwId = String(req.params.id || '');
  const idx = db.homework.findIndex((h) => h.id === hwId);
  if (idx === -1) {
    res.status(404).json({ error: 'Riwayat PR tidak ditemukan.' });
    return;
  }
  const [removed] = db.homework.splice(idx, 1);
  if (removed.imageKey) {
    const safePath = resolveSafeImagePath(removed.imageKey);
    if (safePath && fs.existsSync(safePath)) {
      try {
        fs.unlinkSync(safePath);
      } catch {
        // ignore
      }
    }
  }
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/members/:id/coins', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const memberId = String(req.params.id || '');
  const student = db.students.find((s) => s.id === memberId);
  if (!student) {
    res.status(404).json({ error: 'Member tidak ditemukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const delta = clampInt(body.delta, -50_000, 50_000, 0);
  const bucket = body.bucket === 'paid' ? 'paid' : 'free';
  const reason = sanitizeText(body.note ?? body.reason, 140) || 'Penyesuaian saldo oleh admin';
  if (delta === 0) {
    res.status(400).json({ error: 'Jumlah perubahan koin tidak boleh 0.' });
    return;
  }

  const prevPaid = typeof student.paidCoins === 'number' ? Math.max(0, student.paidCoins) : 0;
  const prevFree =
    typeof student.freeCoins === 'number'
      ? Math.max(0, student.freeCoins)
      : Math.max(0, student.coins - prevPaid);

  let nextPaid = prevPaid;
  let nextFree = prevFree;
  if (bucket === 'paid') {
    nextPaid = Math.max(0, prevPaid + delta);
  } else {
    nextFree = Math.max(0, prevFree + delta);
  }
  const nextTotal = nextPaid + nextFree;
  const actualDelta = nextTotal - student.coins;
  const now = new Date().toISOString();

  student.paidCoins = nextPaid;
  student.freeCoins = nextFree;
  student.coins = nextTotal;
  student.isAdFree = nextPaid > 0;
  student.updatedAt = now;

  const tx: CoinTransaction = {
    id: randomId('tx'),
    studentId: student.id,
    type: 'admin_adjust',
    amount: actualDelta,
    balanceAfter: nextTotal,
    description: `${reason} (${actualDelta > 0 ? `+${actualDelta}` : actualDelta} Koin ${bucket === 'paid' ? 'Beli' : 'Gratis'})`,
    createdAt: now,
  };
  db.coinTransactions.push(tx);
  saveDb(db);

  const member = buildAdminMemberRecords(db).find((m) => m.id === memberId);
  res.json({ member, transaction: tx });
});

app.post('/api/admin/members/:id/password', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const memberId = String(req.params.id || '');
  const student = db.students.find((s) => s.id === memberId);
  if (!student) {
    res.status(404).json({ error: 'Member tidak ditemukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (newPassword.length < 6 || newPassword.length > 100) {
    res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter.' });
    return;
  }
  const { hash, salt } = await hashPassword(newPassword);
  student.passwordHash = hash;
  student.passwordSalt = salt;
  student.sessionTokenHash = null;
  student.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/admin/invoices', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const statusFilter = sanitizeText(req.query.status, 20).toLowerCase();
  const q = sanitizeText(req.query.q, 80).toLowerCase();
  let items = buildAdminInvoiceRecords(db);
  if (statusFilter && ['pending', 'paid', 'expired', 'failed'].includes(statusFilter)) {
    items = items.filter((i) => i.status === statusFilter);
  }
  if (q) {
    items = items.filter(
      (i) =>
        i.partnerRef.toLowerCase().includes(q) ||
        (i.externalRef || '').toLowerCase().includes(q) ||
        i.packageName.toLowerCase().includes(q) ||
        i.studentName.toLowerCase().includes(q) ||
        (i.studentWhatsApp || '').toLowerCase().includes(q)
    );
  }
  res.json({ items, total: items.length });
});

app.post('/api/admin/invoices', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const studentId = sanitizeText(body.studentId, 80);
  const packageId = sanitizeText(body.packageId, 40) || 'manual';
  const packageName = sanitizeText(body.packageName, 80);
  const coins = clampInt(body.coins, 1, 100_000, 0);
  const amountIdr = clampInt(body.amountIdr, 1000, 100_000_000, 0);
  const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);
  const statusRaw = sanitizeText(body.status, 20) || 'pending';
  const externalRef = sanitizeText(body.externalRef, 120) || null;

  if (!studentId) {
    res.status(400).json({ error: 'Pilih pelanggan untuk invoice ini.' });
    return;
  }
  if (packageName.length < 2) {
    res.status(400).json({ error: 'Nama paket minimal 2 karakter.' });
    return;
  }
  if (coins < 1) {
    res.status(400).json({ error: 'Jumlah koin minimal 1.' });
    return;
  }
  if (amountIdr < 1000) {
    res.status(400).json({ error: 'Nominal pembayaran minimal Rp 1.000.' });
    return;
  }
  if (!isValidPaymentMethod(paymentMethodRaw)) {
    res.status(400).json({ error: 'Metode pembayaran tidak valid.' });
    return;
  }
  if (
    statusRaw !== 'pending' &&
    statusRaw !== 'paid' &&
    statusRaw !== 'expired' &&
    statusRaw !== 'failed'
  ) {
    res.status(400).json({ error: 'Status invoice tidak valid.' });
    return;
  }

  const student = db.students.find((s) => s.id === studentId);
  if (!student) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }

  const orderId = randomId('ord');
  const partnerRef = `GL-ADM-${Date.now()}-${orderId.slice(-5).toUpperCase()}`;
  const now = new Date().toISOString();
  const initialStatus: PaymentOrderStatus = statusRaw === 'paid' ? 'pending' : statusRaw;
  const order: PaymentOrder = {
    id: orderId,
    partnerRef,
    externalRef: externalRef || partnerRef,
    studentId: student.id,
    packageId,
    packageName,
    coins,
    amountIdr,
    paymentMethod: paymentMethodRaw,
    provider: 'sandbox',
    status: initialStatus,
    isSandbox: false,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    paidAt: null,
    createdAt: now,
    updatedAt: now,
  };
  db.paymentOrders.push(order);
  let credited = false;
  if (statusRaw === 'paid') {
    const settled = settleOrderLocally(db, order);
    credited = settled.settled;
  } else {
    saveDb(db);
  }
  const created = buildAdminInvoiceRecords(db).find((o) => o.id === orderId);
  res.status(201).json({ order: created, credited });
});

app.put('/api/admin/invoices/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const orderId = String(req.params.id || '');
  const order = db.paymentOrders.find((o) => o.id === orderId);
  if (!order) {
    res.status(404).json({ error: 'Invoice tidak ditemukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const packageName = sanitizeText(body.packageName ?? order.packageName, 80);
  const coins = clampInt(body.coins, 1, 100_000, order.coins);
  const amountIdr = clampInt(body.amountIdr, 1000, 100_000_000, order.amountIdr);
  const paymentMethodRaw = sanitizeText(body.paymentMethod ?? order.paymentMethod, 20);
  const targetStatus = sanitizeText(body.status ?? order.status, 20);
  const externalRef =
    body.externalRef !== undefined
      ? sanitizeText(body.externalRef, 120) || null
      : order.externalRef;

  if (packageName.length < 2) {
    res.status(400).json({ error: 'Nama paket minimal 2 karakter.' });
    return;
  }
  if (!isValidPaymentMethod(paymentMethodRaw)) {
    res.status(400).json({ error: 'Metode pembayaran tidak valid.' });
    return;
  }
  if (
    targetStatus !== 'pending' &&
    targetStatus !== 'paid' &&
    targetStatus !== 'expired' &&
    targetStatus !== 'failed'
  ) {
    res.status(400).json({ error: 'Status invoice tidak valid.' });
    return;
  }
  if (order.status === 'paid' && targetStatus !== 'paid') {
    res
      .status(400)
      .json({ error: 'Status invoice yang sudah lunas tidak dapat dikembalikan ke belum lunas.' });
    return;
  }

  order.packageName = packageName;
  if (order.status !== 'paid') {
    order.coins = coins;
  }
  order.amountIdr = amountIdr;
  order.paymentMethod = paymentMethodRaw;
  order.externalRef = externalRef;
  order.updatedAt = new Date().toISOString();

  let credited = false;
  if (order.status !== 'paid' && targetStatus === 'paid') {
    order.status = 'pending';
    const settled = settleOrderLocally(db, order);
    credited = settled.settled;
  } else {
    order.status = targetStatus as PaymentOrderStatus;
    saveDb(db);
  }
  const updated = buildAdminInvoiceRecords(db).find((o) => o.id === orderId);
  res.json({ order: updated, credited });
});

app.delete('/api/admin/invoices/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const orderId = String(req.params.id || '');
  const idx = db.paymentOrders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    res.status(404).json({ error: 'Invoice tidak ditemukan.' });
    return;
  }
  db.paymentOrders.splice(idx, 1);
  saveDb(db);
  res.json({ ok: true });
});

app.post('/api/admin/invoices/:id/sync', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const orderId = String(req.params.id || '');
  const order = db.paymentOrders.find((o) => o.id === orderId);
  if (!order) {
    res.status(404).json({ error: 'Invoice tidak ditemukan.' });
    return;
  }
  const bpEnv = getEffectiveBinderPayEnv(db);
  if (order.provider !== 'binderpay' || !isBinderPayConfigured(bpEnv)) {
    res.status(400).json({ error: 'Sinkronisasi status hanya tersedia untuk invoice BinderPay aktif.' });
    return;
  }
  try {
    const remoteStatus = await checkBinderPayStatus(bpEnv, {
      partnerRef: order.partnerRef,
      externalRef: order.externalRef,
      paymentMethod: order.paymentMethod,
      vaNumber: order.vaNumber,
      vaBank: order.vaBank,
    });
    let credited = false;
    if (remoteStatus === 'paid' && order.status !== 'paid') {
      const settled = settleOrderLocally(db, order);
      credited = settled.settled;
    } else if ((remoteStatus === 'expired' || remoteStatus === 'failed') && order.status === 'pending') {
      order.status = remoteStatus;
      order.updatedAt = new Date().toISOString();
      saveDb(db);
    }
    const updated = buildAdminInvoiceRecords(db).find((o) => o.id === orderId);
    res.json({ order: updated, invoice: updated, remoteStatus, credited });
  } catch (err) {
    console.error('[BinderPay status check error]', err);
    res.status(500).json({
      error: 'Terjadi kesalahan pada server. Coba lagi sebentar ya.',
    });
  }
});

app.post('/api/admin/invoices/:id/status', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const orderId = String(req.params.id || '');
  const order = db.paymentOrders.find((o) => o.id === orderId);
  if (!order) {
    res.status(404).json({ error: 'Invoice tidak ditemukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const targetStatus = body.status;
  if (targetStatus !== 'paid' && targetStatus !== 'expired' && targetStatus !== 'failed') {
    res.status(400).json({ error: 'Status target tidak valid.' });
    return;
  }
  let credited = false;
  if (order.status === 'paid') {
    if (targetStatus === 'paid') {
      const updated = buildAdminInvoiceRecords(db).find((o) => o.id === orderId);
      res.json({ order: updated, invoice: updated, credited: false });
      return;
    }
    res.status(409).json({ error: 'Invoice yang sudah lunas tidak dapat diubah statusnya.' });
    return;
  }
  if (targetStatus === 'paid') {
    order.status = 'pending';
    const settled = settleOrderLocally(db, order);
    credited = settled.settled;
  } else {
    order.status = targetStatus;
    order.updatedAt = new Date().toISOString();
    saveDb(db);
  }
  const updated = buildAdminInvoiceRecords(db).find((o) => o.id === orderId);
  res.json({ order: updated, invoice: updated, credited });
});

app.get('/api/admin/settings', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const rawEnv = getRawSettingsEnv();
  const bpEnv = getEffectiveBinderPayEnv(db);
  const waCfg = getEffectiveWautomationConfig(rawEnv, db.appSettings);
  res.json({
    settings: resolveRuntimeSettings(rawEnv, db.appSettings),
    secrets: computeAdminSecretStatus(rawEnv, db.appSettings),
    paymentMode: getPaymentGatewayMode(bpEnv),
    wautomationConfigured: isWautomationConfigured(waCfg),
    defaultCallbackPath: '/api/payments/binderpay/webhook',
  });
});

app.put('/api/admin/settings', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const next: StoredAppSettings = { ...db.appSettings };

  if (typeof body.appName === 'string' && body.appName.trim()) {
    next.appName = body.appName.trim().slice(0, 40);
  }
  if (body.welcomeBonusCoins !== undefined) {
    next.welcomeBonusCoins = clampInt(body.welcomeBonusCoins, 0, 1000, WELCOME_BONUS_COINS);
  }
  if (body.solveCostCoins !== undefined) {
    next.solveCostCoins = clampInt(body.solveCostCoins, 1, 100, SOLVE_COST_COINS);
  }
  if (body.adRewardCoins !== undefined) {
    next.adRewardCoins = clampInt(body.adRewardCoins, 1, 20, AD_REWARD_COINS);
  }
  if (body.adRewardDailyCap !== undefined) {
    next.adRewardDailyCap = clampInt(body.adRewardDailyCap, 0, 100, AD_REWARD_DAILY_CAP);
  }
  if (body.adRewardCooldownSeconds !== undefined) {
    next.adRewardCooldownSeconds = clampInt(body.adRewardCooldownSeconds, 0, 3600, AD_REWARD_COOLDOWN_SECONDS);
  }
  if (body.adRewardWatchSeconds !== undefined) {
    next.adRewardWatchSeconds = clampInt(body.adRewardWatchSeconds, 5, 120, AD_REWARD_WATCH_SECONDS);
  }
  if (typeof body.adRewardDirectLink === 'string') {
    next.adRewardDirectLink = isSafeHttpsUrlString(body.adRewardDirectLink);
  }
  if (body.binderpayEnv === 'sandbox' || body.binderpayEnv === 'production') {
    next.binderpayEnv = body.binderpayEnv;
  }
  if (typeof body.binderpayPartnerId === 'string') {
    next.binderpayPartnerId = sanitizeText(body.binderpayPartnerId, 80);
  }
  if (typeof body.binderpayVaChannel === 'string') {
    const ch = body.binderpayVaChannel.trim().toUpperCase();
    if ((VA_CHANNEL_OPTIONS as readonly string[]).includes(ch)) {
      next.binderpayVaChannel = ch;
    }
  }
  if (typeof body.binderpayBaseUrl === 'string') {
    next.binderpayBaseUrl = isSafeHttpsUrlString(body.binderpayBaseUrl);
  }
  if (typeof body.binderpayCallbackUrl === 'string') {
    next.binderpayCallbackUrl = isSafeHttpsUrlString(body.binderpayCallbackUrl);
  }
  if (typeof body.wautomationBaseUrl === 'string') {
    const trimmed = body.wautomationBaseUrl.trim();
    if (trimmed && !isSafeHttpsUrlString(trimmed)) {
      res.status(400).json({ error: 'Base URL Wautomation harus berupa URL HTTPS publik yang valid.' });
      return;
    }
    next.wautomationBaseUrl = trimmed ? isSafeHttpsUrlString(trimmed) : '';
  }
  if (typeof body.wautomationInstanceId === 'string') {
    next.wautomationInstanceId = sanitizeText(body.wautomationInstanceId, 100);
  }
  if (Array.isArray(body.packages)) {
    next.packages = sanitizePackages(body.packages);
  }

  // Write-only secrets: update only if explicitly provided, or clear if flag is true
  if (body.clearBinderpayPrivateKey === true) {
    delete next.binderpayPrivateKey;
  } else if (typeof body.binderpayPrivateKey === 'string' && body.binderpayPrivateKey.trim()) {
    next.binderpayPrivateKey = body.binderpayPrivateKey.trim();
  }

  if (body.clearBinderpayPublicKey === true) {
    delete next.binderpayPublicKey;
  } else if (typeof body.binderpayPublicKey === 'string' && body.binderpayPublicKey.trim()) {
    next.binderpayPublicKey = body.binderpayPublicKey.trim();
  }

  if (body.clearAdPostbackSecret === true) {
    delete next.adPostbackSecret;
  } else if (typeof body.adPostbackSecret === 'string' && body.adPostbackSecret.trim()) {
    next.adPostbackSecret = body.adPostbackSecret.trim().slice(0, 200);
  }

  if (body.clearWautomationApiKey === true) {
    delete next.wautomationApiKey;
  } else if (typeof body.wautomationApiKey === 'string' && body.wautomationApiKey.trim()) {
    next.wautomationApiKey = body.wautomationApiKey.trim().slice(0, 240);
  }

  db.appSettings = next;
  saveDb(db);

  const rawEnv = getRawSettingsEnv();
  const bpEnv = getEffectiveBinderPayEnv(db);
  const waCfg = getEffectiveWautomationConfig(rawEnv, db.appSettings);
  res.json({
    settings: resolveRuntimeSettings(rawEnv, db.appSettings),
    secrets: computeAdminSecretStatus(rawEnv, db.appSettings),
    paymentMode: getPaymentGatewayMode(bpEnv),
    wautomationConfigured: isWautomationConfigured(waCfg),
    defaultCallbackPath: '/api/payments/binderpay/webhook',
  });
});

app.post('/api/admin/wautomation/test', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const whatsapp = normalizeWhatsApp(body.whatsapp ?? body.to);
  if (!whatsapp) {
    res.status(400).json({ error: 'Nomor WhatsApp tujuan tidak valid. Contoh: 081234567890' });
    return;
  }
  const waCfg = getEffectiveWautomationConfig(getRawSettingsEnv(), db.appSettings);
  if (!isWautomationConfigured(waCfg)) {
    res.status(400).json({ error: 'API Key Wautomation belum diatur. Simpan API Key dulu ya.' });
    return;
  }
  const runtime = getEffectiveRuntimeSettings(db);
  const result = await sendWautomationMessage(
    waCfg,
    whatsapp,
    `Tes koneksi WhatsApp dari *${runtime.appName || 'Guru Les'}* berhasil! Integrasi Wautomation siap digunakan untuk reset kata sandi siswa.`
  );
  if (!result.ok && !result.timedOut) {
    res.status(502).json({ error: result.error || 'Gagal mengirim pesan tes ke Wautomation.' });
    return;
  }
  res.json({
    ok: true,
    to: whatsapp,
    timedOut: Boolean(result.timedOut),
    messageId: result.messageId ?? null,
    message: result.timedOut
      ? `Permintaan terkirim ke Wautomation (${whatsapp}), namun server lambat merespons. Cek WhatsApp kamu ya!`
      : `Pesan tes WhatsApp berhasil dikirim ke ${whatsapp}.`,
  });
});

app.get('/api/admin/admins', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const items: AdminAccountPublic[] = db.adminAccounts.map((a) => ({
    id: a.id,
    name: a.name,
    email: a.email,
    role: a.role ?? 'superadmin',
    source: 'db',
    lastLoginAt: a.lastLoginAt ?? null,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  }));
  res.json({ items });
});

app.post('/api/admin/admins', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = sanitizeText(body.name, 60);
  const email = sanitizeText(body.email, 120).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const role: 'superadmin' | 'admin' = body.role === 'superadmin' ? 'superadmin' : 'admin';

  if (name.length < 2) {
    res.status(400).json({ error: 'Nama admin minimal 2 karakter.' });
    return;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Format email admin tidak valid.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Kata sandi admin minimal 8 karakter.' });
    return;
  }
  if (db.adminAccounts.some((a) => a.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar sebagai admin.' });
    return;
  }
  const { hash, salt } = await hashPassword(password);
  const now = new Date().toISOString();
  const created: StoredAdminAccount = {
    id: randomId('adm'),
    name,
    email,
    role,
    passwordHash: hash,
    passwordSalt: salt,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
  };
  db.adminAccounts.push(created);
  if (!db.adminAccount) db.adminAccount = created;
  saveDb(db);
  res.status(201).json({
    admin: {
      id: created.id,
      name: created.name,
      email: created.email,
      role,
      source: 'db',
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    },
  });
});

app.put('/api/admin/admins/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const targetId = String(req.params.id || '');
  const target = db.adminAccounts.find((a) => a.id === targetId);
  if (!target) {
    res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const nextName = sanitizeText(body.name ?? target.name, 60);
  const nextEmail = sanitizeText(body.email ?? target.email, 120).toLowerCase();
  const nextRole: 'superadmin' | 'admin' =
    body.role === 'superadmin' || body.role === 'admin' ? body.role : (target.role ?? 'superadmin');
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (nextName.length < 2) {
    res.status(400).json({ error: 'Nama admin minimal 2 karakter.' });
    return;
  }
  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    res.status(400).json({ error: 'Format email admin tidak valid.' });
    return;
  }
  if (db.adminAccounts.some((a) => a.id !== targetId && a.email.toLowerCase() === nextEmail)) {
    res.status(409).json({ error: 'Email sudah digunakan oleh admin lain.' });
    return;
  }
  if (newPassword) {
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }
    const { hash, salt } = await hashPassword(newPassword);
    target.passwordHash = hash;
    target.passwordSalt = salt;
  }
  target.name = nextName;
  target.email = nextEmail;
  target.role = nextRole;
  target.updatedAt = new Date().toISOString();
  for (const s of db.adminSessions) {
    if (s.adminId === target.id) {
      s.adminName = target.name;
      s.adminEmail = target.email;
    }
  }
  saveDb(db);
  res.json({
    admin: {
      id: target.id,
      name: target.name,
      email: target.email,
      role: nextRole,
      source: 'db',
      lastLoginAt: target.lastLoginAt ?? null,
      createdAt: target.createdAt,
      updatedAt: target.updatedAt,
    },
  });
});

app.delete('/api/admin/admins/:id', async (req: Request, res: Response) => {
  const db = loadDb();
  const admin = await getAuthenticatedAdmin(req, db);
  if (!admin) {
    res.status(401).json({ error: 'Akses admin diperlukan.' });
    return;
  }
  const targetId = String(req.params.id || '');
  if (targetId === admin.id) {
    res
      .status(400)
      .json({ error: 'Kamu tidak bisa menghapus akun admin yang sedang digunakan login.' });
    return;
  }
  if (db.adminAccounts.length <= 1) {
    res.status(400).json({ error: 'Minimal harus ada 1 akun admin aktif.' });
    return;
  }
  const idx = db.adminAccounts.findIndex((a) => a.id === targetId);
  if (idx === -1) {
    res.status(404).json({ error: 'Akun admin tidak ditemukan.' });
    return;
  }
  db.adminAccounts.splice(idx, 1);
  if (db.adminAccount?.id === targetId) {
    db.adminAccount = db.adminAccounts[0] ?? null;
  }
  db.adminSessions = db.adminSessions.filter((s) => s.adminId !== targetId);
  saveDb(db);
  res.json({ ok: true });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PR Pintar Preview Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
