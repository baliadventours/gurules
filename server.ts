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
  getCloudflareAIMode,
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
import type {
  AdRewardSessionStart,
  AdRewardStatus,
  AppHealth,
  CoinTransaction,
  FollowUpEntry,
  HomeworkInputMode,
  HomeworkSession,
  PaymentOrder,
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

interface LocalDatabase {
  students: StoredStudent[];
  homework: HomeworkSession[];
  coinTransactions: CoinTransaction[];
  paymentOrders: PaymentOrder[];
  adRewardSessions: StoredAdRewardSession[];
}

function ensureStorageDirs(): void {
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
}

function loadDb(): LocalDatabase {
  ensureStorageDirs();
  if (!fs.existsSync(DB_FILE)) {
    return { students: [], homework: [], coinTransactions: [], paymentOrders: [], adRewardSessions: [] };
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
    return {
      students,
      homework,
      coinTransactions: Array.isArray(parsed.coinTransactions) ? parsed.coinTransactions : [],
      paymentOrders: Array.isArray(parsed.paymentOrders) ? parsed.paymentOrders : [],
      adRewardSessions: Array.isArray(parsed.adRewardSessions) ? parsed.adRewardSessions : [],
    };
  } catch {
    return { students: [], homework: [], coinTransactions: [], paymentOrders: [], adRewardSessions: [] };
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

function getAdWatchSeconds(): number {
  const parsed = Number(process.env.AD_REWARD_WATCH_SECONDS);
  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 120) {
    return Math.round(parsed);
  }
  return AD_REWARD_WATCH_SECONDS;
}

function getSafeAdUrl(): string | null {
  const raw = process.env.AD_REWARD_DIRECT_LINK?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function computeAdRewardStatusLocal(db: LocalDatabase, studentId: string): AdRewardStatus {
  const dayKey = getWibDayKey();
  const claimed = db.adRewardSessions
    .filter((s) => s.studentId === studentId && s.dayKey === dayKey && s.status === 'claimed')
    .sort((a, b) => (b.claimedAt || '').localeCompare(a.claimedAt || ''));

  const claimedToday = claimed.reduce((sum, s) => sum + (s.rewardCoins || 0), 0);
  const remainingToday = Math.max(0, AD_REWARD_DAILY_CAP - claimedToday);
  const lastClaimIso = claimed[0]?.claimedAt ?? null;
  let nextClaimAt: string | null = null;
  if (lastClaimIso) {
    const nextMs = Date.parse(lastClaimIso) + AD_REWARD_COOLDOWN_SECONDS * 1000;
    if (Number.isFinite(nextMs) && nextMs > Date.now()) {
      nextClaimAt = new Date(nextMs).toISOString();
    }
  }
  return {
    rewardCoins: AD_REWARD_COINS,
    dailyCap: AD_REWARD_DAILY_CAP,
    claimedToday,
    remainingToday,
    cooldownSeconds: AD_REWARD_COOLDOWN_SECONDS,
    nextClaimAt,
    watchSeconds: getAdWatchSeconds(),
    configured: Boolean(getSafeAdUrl()),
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

// Security headers & mutation origin check for API routes (skip external BinderPay webhook)
app.use('/api', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const isWebhook = req.path === '/payments/binderpay/webhook' || req.path === '/ads/postback';
  if (!isWebhook && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !checkMutationOrigin(req)) {
    res.status(403).json({ error: 'Permintaan lintas origin tidak diizinkan.' });
    return;
  }
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  const aiMode = getCloudflareAIMode(getAiEnv());
  const health: AppHealth = {
    ok: true,
    runtime: 'node-preview',
    database: 'local-sqlite-store',
    storage: 'local-disk',
    aiConfigured: aiMode !== 'demo-preview',
    aiMode,
  };
  res.json(health);
});

app.get('/api/coins/packages', (_req: Request, res: Response) => {
  res.json({
    packages: COIN_PACKAGES,
    solveCost: SOLVE_COST_COINS,
    followUpCost: FOLLOWUP_COST_COINS,
    welcomeBonus: WELCOME_BONUS_COINS,
    paymentMode: getPaymentGatewayMode(getBinderPayEnv()),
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
    paymentMode: getPaymentGatewayMode(getBinderPayEnv()),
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

    const pkg = findCoinPackage(packageId);
    if (!pkg) {
      res.status(400).json({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' });
      return;
    }
    if (!isValidPaymentMethod(paymentMethodRaw)) {
      res.status(400).json({ error: 'Pilih metode pembayaran yang valid ya.' });
      return;
    }

    const bpEnv = getBinderPayEnv();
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
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal membuat pesanan pembayaran BinderPay.',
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
  const bpEnv = getBinderPayEnv();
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
    const bpEnv = getBinderPayEnv();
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
  const bpEnv = getBinderPayEnv();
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
  const db = loadDb();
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

app.post('/api/coins/topup', async (req: Request, res: Response) => {
  if (isBinderPayConfigured(getBinderPayEnv())) {
    res.status(403).json({ error: 'Pembayaran langsung dinonaktifkan. Gunakan checkout BinderPay.' });
    return;
  }
  const db = loadDb();
  const student = await getAuthenticatedStudent(req, db);
  if (!student) {
    res.status(401).json({ error: 'Yuk kenalan & daftar dulu ya!' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const packageId = sanitizeText(body.packageId, 40);
  const paymentMethodRaw = sanitizeText(body.paymentMethod, 20);

  const pkg = findCoinPackage(packageId);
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
  if (status.remainingToday < AD_REWARD_COINS) {
    res.status(429).json({
      error: `Kuota koin gratis hari ini sudah habis (${AD_REWARD_DAILY_CAP}/${AD_REWARD_DAILY_CAP} Koin). Balik lagi besok atau isi koin biar bebas iklan!`,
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
    rewardCoins: AD_REWARD_COINS,
    dayKey: getWibDayKey(now),
    startedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    claimedAt: null,
  };
  db.adRewardSessions.push(session);
  saveDb(db);

  const adUrl = getSafeAdUrl();
  const payload: AdRewardSessionStart = {
    sessionId: session.id,
    rewardCoins: AD_REWARD_COINS,
    watchSeconds: status.watchSeconds,
    expiresAt: session.expiresAt,
    adUrl,
    configured: Boolean(adUrl),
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
  const expectedSecret = process.env.AD_POSTBACK_SECRET?.trim();
  if (!expectedSecret) {
    res.status(503).json({ error: 'Ad postback belum dikonfigurasi.' });
    return;
  }
  const providedSecret =
    req.header('x-ad-postback-secret')?.trim() || String(req.query.secret || '').trim();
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
  const db = loadDb();
  if (db.adRewardSessions.some((s) => s.providerTxId === providerTxId)) {
    res.json({ ok: true, skipped: 'duplicate' });
    return;
  }
  const statusBefore = computeAdRewardStatusLocal(db, studentId);
  if (statusBefore.remainingToday < AD_REWARD_COINS) {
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
      coins: WELCOME_BONUS_COINS,
      freeCoins: WELCOME_BONUS_COINS,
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
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mendaftar.' });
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

    const db = loadDb();
    const student = db.students.find((s) => s.whatsapp === whatsapp);
    const valid =
      student && (await verifyPassword(password, student.passwordHash, student.passwordSalt));
    if (!student || !valid) {
      res.status(401).json({ error: 'Nomor WhatsApp atau password belum cocok. Coba cek lagi ya!' });
      return;
    }

    const token = generateSessionToken();
    student.sessionTokenHash = await sha256Hex(token);
    student.updatedAt = new Date().toISOString();
    saveDb(db);

    res.setHeader('Set-Cookie', buildSessionCookie(token, isHttpsReq(req), 'none'));
    res.json({ student: toPublicStudent(student), sessionToken: token });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal masuk.' });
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

  if (student.coins < SOLVE_COST_COINS) {
    res.status(402).json({
      error: `Koin kamu tinggal ${student.coins} nih (butuh ${SOLVE_COST_COINS} Koin). Yuk isi koin dulu biar bisa lanjut!`,
      code: 'INSUFFICIENT_COINS',
      requiredCoins: SOLVE_COST_COINS,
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
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal memproses gambar.',
      });
      return;
    }
  }

  const now = new Date().toISOString();
  const freeAvail = typeof student.freeCoins === 'number' ? Math.max(0, student.freeCoins) : 0;
  const spentFromFree = Math.min(freeAvail, SOLVE_COST_COINS);
  const spentFromPaid = Math.max(0, SOLVE_COST_COINS - spentFromFree);
  student.freeCoins = Math.max(0, freeAvail - spentFromFree);
  student.paidCoins = Math.max(0, (student.paidCoins ?? 0) - spentFromPaid);
  student.isAdFree = student.paidCoins > 0;
  student.coins -= SOLVE_COST_COINS;
  student.updatedAt = now;

  db.coinTransactions.push({
    id: randomId('tx'),
    studentId: student.id,
    type: 'solve_spend',
    amount: -SOLVE_COST_COINS,
    balanceAfter: student.coins,
    description: `Kerjain soal ${subject} (-${SOLVE_COST_COINS} Koin)`,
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
    coinsSpent: SOLVE_COST_COINS,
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

      const msg =
        aiErr instanceof Error
          ? aiErr.message
          : 'Waduh, AI lagi agak sibuk nih. Tenang, koin kamu udah dibalikin otomatis!';
      target.status = 'error';
      target.coinsSpent = 0;
      target.errorMessage = msg.slice(0, 300);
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
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal mengirim pertanyaan lanjutan.',
    });
  }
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
