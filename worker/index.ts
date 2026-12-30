import {
  checkBinderPayStatus,
  createBinderPayPayment,
  getPaymentGatewayMode,
  isBinderPayConfigured,
  parseBinderPayWebhookPayload,
  verifyBinderPayWebhookSignature,
  type BinderPayEnv,
} from '../src/shared/binderpay.ts';
import {
  answerFollowUpWithCloudflareAI,
  getCloudflareAIMode,
  solveHomeworkWithCloudflareAI,
  type CloudflareAIEnv,
} from '../src/shared/cloudflareAI.ts';
import {
  COIN_PACKAGES,
  FOLLOWUP_COST_COINS,
  SOLVE_COST_COINS,
  WELCOME_BONUS_COINS,
  findCoinPackage,
  isValidPaymentMethod,
} from '../src/shared/coins.ts';
import { resolveCurriculum } from '../src/shared/curriculum.ts';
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
  validateAndDecodeImageDataUrl,
  verifyPassword,
} from '../src/shared/security.ts';
import type {
  AppHealth,
  CoinTransaction,
  CoinTransactionType,
  FollowUpEntry,
  HomeworkAnswer,
  HomeworkInputMode,
  HomeworkSession,
  PaymentMethodId,
  PaymentOrder,
  PaymentOrderStatus,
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
  created_at: string;
  updated_at: string;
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
      type TEXT NOT NULL CHECK (type IN ('welcome_bonus', 'solve_spend', 'topup', 'refund')),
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
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  // Upgrade older D1 tables gracefully if columns didn't exist yet
  await db.prepare('ALTER TABLE students ADD COLUMN coins INTEGER NOT NULL DEFAULT 10').run().catch(() => {});
  await db.prepare('ALTER TABLE homework_sessions ADD COLUMN coins_spent INTEGER NOT NULL DEFAULT 0').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN whatsapp TEXT').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN password_hash TEXT').run().catch(() => {});
  await db.prepare('ALTER TABLE students ADD COLUMN password_salt TEXT').run().catch(() => {});
  await db
    .prepare(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_students_whatsapp_unique ON students (whatsapp) WHERE whatsapp IS NOT NULL'
    )
    .run()
    .catch(() => {});

  schemaBootstrapped = true;
}

function jsonResponse(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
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
    coins: typeof row.coins === 'number' ? row.coins : WELCOME_BONUS_COINS,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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
    'SELECT id, name, whatsapp, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, created_at, updated_at FROM students WHERE session_token_hash = ? LIMIT 1'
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
    .prepare('UPDATE students SET coins = coins + ?, updated_at = ? WHERE id = ?')
    .bind(order.coins, now, order.student_id)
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

export default {
  async fetch(request: Request, env: Env, ctx?: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    const isExternalWebhook = pathname === '/api/payments/binderpay/webhook';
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
        const aiMode = getCloudflareAIMode(env);
        const health: AppHealth = {
          ok: true,
          runtime: 'cloudflare-worker',
          database: 'd1',
          storage: env.IMAGES_BUCKET ? 'r2' : 'd1-fallback',
          aiConfigured: aiMode !== 'demo-preview',
          aiMode,
        };
        return jsonResponse(health);
      }

      // GET /api/coins/packages
      if (pathname === '/api/coins/packages' && method === 'GET') {
        return jsonResponse({
          packages: COIN_PACKAGES,
          solveCost: SOLVE_COST_COINS,
          followUpCost: FOLLOWUP_COST_COINS,
          welcomeBonus: WELCOME_BONUS_COINS,
          paymentMode: getPaymentGatewayMode(env),
        });
      }

      // GET /api/coins/wallet
      if (pathname === '/api/coins/wallet' && method === 'GET') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk kenalan & daftar dulu ya!' }, 401);
        }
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
          transactions: results.map(mapCoinTxRow),
          paymentMode: getPaymentGatewayMode(env),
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

        const pkg = findCoinPackage(packageId);
        if (!pkg) {
          return jsonResponse({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' }, 400);
        }
        if (!isValidPaymentMethod(paymentMethodRaw)) {
          return jsonResponse({ error: 'Pilih metode pembayaran yang valid ya.' }, 400);
        }

        const orderId = randomId('ord');
        const partnerRef = `GL-${Date.now()}-${orderId.slice(-6).toUpperCase()}`;
        const now = new Date().toISOString();
        const useBinderPay = isBinderPayConfigured(env);

        if (useBinderPay) {
          const callbackUrl =
            env.BINDERPAY_CALLBACK_URL?.trim() || `${url.origin}/api/payments/binderpay/webhook`;
          const gatewayRes = await createBinderPayPayment(env, {
            partnerRef,
            pkg,
            paymentMethod: paymentMethodRaw,
            studentName: student.name,
            studentWhatsApp: student.whatsapp,
            callbackUrl,
          });
          const isSandboxEnv = (env.BINDERPAY_ENV || 'sandbox').toLowerCase() !== 'production';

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

        let currentCoins = student.coins;
        let settledTx: CoinTransaction | null = null;
        if (row.status === 'pending' && row.provider === 'binderpay' && isBinderPayConfigured(env)) {
          try {
            const remoteStatus = await checkBinderPayStatus(env, {
              partnerRef: row.partner_ref,
              externalRef: row.external_ref,
              paymentMethod: row.payment_method,
              vaNumber: row.va_number,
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
                'UPDATE payment_orders SET status = ?, updated_at = ? WHERE id = ? AND status = \'pending\''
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

      // POST /api/payments/binderpay/webhook (public endpoint verified strictly by RSA-SHA256 signature)
      if (pathname === '/api/payments/binderpay/webhook' && method === 'POST') {
        if (!isBinderPayConfigured(env)) {
          return jsonResponse({ error: 'BinderPay belum dikonfigurasi.' }, 503);
        }
        const rawBody = await request.text();
        const signature =
          request.headers.get('x-signature') || request.headers.get('x-binderpay-signature');
        const timestamp = request.headers.get('x-timestamp');
        const valid = await verifyBinderPayWebhookSignature(env, {
          rawBody,
          signature,
          timestamp,
          requestPath: pathname,
        });
        if (!valid) {
          return jsonResponse({ responseCode: '4010000', responseMessage: 'Signature webhook tidak valid.' }, 401);
        }

        const event = parseBinderPayWebhookPayload(rawBody);
        if (!event || (!event.partnerRef && !event.externalRef)) {
          return jsonResponse({ responseCode: '4000000', responseMessage: 'Payload webhook tidak valid.' }, 400);
        }

        const order = event.partnerRef
          ? await env.DB.prepare('SELECT * FROM payment_orders WHERE partner_ref = ? LIMIT 1')
              .bind(event.partnerRef)
              .first<PaymentOrderRow>()
          : await env.DB.prepare('SELECT * FROM payment_orders WHERE external_ref = ? LIMIT 1')
              .bind(event.externalRef)
              .first<PaymentOrderRow>();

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

        return jsonResponse({ responseCode: '2000000', responseMessage: 'Successful' }, 200);
      }

      // POST /api/coins/topup (sandbox-only fallback; blocked when BinderPay is live)
      if (pathname === '/api/coins/topup' && method === 'POST') {
        if (isBinderPayConfigured(env)) {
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

        const pkg = findCoinPackage(packageId);
        if (!pkg) {
          return jsonResponse({ error: 'Paket koin nggak ketemu. Pilih paket yang tersedia ya!' }, 400);
        }
        if (!isValidPaymentMethod(paymentMethodRaw)) {
          return jsonResponse({ error: 'Pilih metode pembayaran yang valid ya.' }, 400);
        }

        const now = new Date().toISOString();
        await env.DB.prepare(
          'UPDATE students SET coins = coins + ?, updated_at = ? WHERE id = ?'
        )
          .bind(pkg.coins, now, student.id)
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

        const curriculum = resolveCurriculum(gradeRaw);
        const id = randomId('std');
        const token = generateSessionToken();
        const tokenHash = await sha256Hex(token);
        const { hash: passwordHash, salt: passwordSalt } = await hashPassword(password);
        const now = new Date().toISOString();

        try {
          await env.DB.prepare(
            `INSERT INTO students (id, name, whatsapp, password_hash, password_salt, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, session_token_hash, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
              WELCOME_BONUS_COINS,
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

        await insertCoinTx(env.DB, {
          studentId: id,
          type: 'welcome_bonus',
          amount: WELCOME_BONUS_COINS,
          balanceAfter: WELCOME_BONUS_COINS,
          description: `Bonus kenalan pertama (+${WELCOME_BONUS_COINS} Koin Gratis!)`,
          createdAt: now,
        });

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
          coins: WELCOME_BONUS_COINS,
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

        const row = await env.DB.prepare(
          `SELECT id, name, whatsapp, password_hash, password_salt, grade_raw, stage, fase, grade_label, smk_major, subjects_json, coins, created_at, updated_at
           FROM students WHERE whatsapp = ? LIMIT 1`
        )
          .bind(whatsapp)
          .first<StudentRow>();

        const valid =
          row && (await verifyPassword(password, row.password_hash, row.password_salt));
        if (!row || !valid) {
          return jsonResponse(
            { error: 'Nomor WhatsApp atau password belum cocok. Coba cek lagi ya!' },
            401
          );
        }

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
          `SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at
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

        // Atomic balance check & deduction to prevent race/double-spend
        const deductNow = new Date().toISOString();
        const deductResult = await env.DB.prepare(
          'UPDATE students SET coins = coins - ?, updated_at = ? WHERE id = ? AND coins >= ?'
        )
          .bind(SOLVE_COST_COINS, deductNow, student.id, SOLVE_COST_COINS)
          .run();

        const deducted = (deductResult.meta?.changes ?? 0) > 0;
        if (!deducted) {
          return jsonResponse(
            {
              error: `Koin kamu tinggal ${student.coins} nih (butuh ${SOLVE_COST_COINS} Koin). Yuk isi koin dulu biar bisa lanjut!`,
              code: 'INSUFFICIENT_COINS',
              requiredCoins: SOLVE_COST_COINS,
              currentCoins: student.coins,
            },
            402
          );
        }

        const afterDeductRow = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
          .bind(student.id)
          .first<{ coins: number }>();
        const remainingCoins = afterDeductRow?.coins ?? Math.max(0, student.coins - SOLVE_COST_COINS);

        const refundCoins = async (reason: string) => {
          const refundTime = new Date().toISOString();
          await env.DB.prepare('UPDATE students SET coins = coins + ?, updated_at = ? WHERE id = ?')
            .bind(SOLVE_COST_COINS, refundTime, student.id)
            .run();
          const row = await env.DB.prepare('SELECT coins FROM students WHERE id = ? LIMIT 1')
            .bind(student.id)
            .first<{ coins: number }>();
          const restored = row?.coins ?? remainingCoins + SOLVE_COST_COINS;
          await insertCoinTx(env.DB, {
            studentId: student.id,
            type: 'refund',
            amount: SOLVE_COST_COINS,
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
            const restored = await refundCoins('Koin dikembalikan (foto soal gagal dibaca)');
            return jsonResponse(
              {
                error: err instanceof Error ? err.message : 'Gagal memproses gambar.',
                coins: restored,
              },
              400
            );
          }
        }

        await insertCoinTx(env.DB, {
          studentId: student.id,
          type: 'solve_spend',
          amount: -SOLVE_COST_COINS,
          balanceAfter: remainingCoins,
          description: `Kerjain soal ${subject} (-${SOLVE_COST_COINS} Koin)`,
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
            SOLVE_COST_COINS,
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
          coinsSpent: SOLVE_COST_COINS,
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
            const msg =
              aiErr instanceof Error
                ? aiErr.message
                : 'Waduh, AI lagi agak sibuk nih. Tenang, koin kamu udah dibalikin otomatis!';
            const failTime = new Date().toISOString();
            const marked = await env.DB.prepare(
              `UPDATE homework_sessions
               SET status = 'error', coins_spent = 0, error_message = ?, updated_at = ?
               WHERE id = ? AND student_id = ? AND status = 'processing' AND coins_spent > 0`
            )
              .bind(msg.slice(0, 300), failTime, sessionId, student.id)
              .run();

            let restored = remainingCoins;
            if ((marked.meta?.changes ?? 0) > 0) {
              restored = await refundCoins(`Koin balik otomatis (AI lagi sibuk pas bahas ${subject})`);
            }
            return { ok: false, error: msg, coins: restored };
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
          { error: inlineResult.error || 'Gagal mengerjakan soal.', coins: inlineResult.coins },
          502
        );
      }

      // POST /api/homework/:id/followup (free!)
      const followUpMatch = pathname.match(/^\/api\/homework\/([^/]+)\/followup$/);
      if (followUpMatch && method === 'POST') {
        const student = await getAuthenticatedStudent(request, env);
        if (!student) {
          return jsonResponse({ error: 'Yuk daftar dulu ya.' }, 401);
        }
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
            'SELECT id, student_id, subject, input_mode, question_text, image_key, image_mime, status, answer_json, followups_json, model_used, coins_spent, is_demo, error_message, created_at, updated_at FROM homework_sessions WHERE id = ? AND student_id = ? LIMIT 1'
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

      return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Terjadi kesalahan pada server.' },
        500
      );
    }
  },
};
