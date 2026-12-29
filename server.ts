import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  answerFollowUpWithCloudflareAI,
  getCloudflareAIMode,
  solveHomeworkWithCloudflareAI,
  type CloudflareAIEnv,
} from './src/shared/cloudflareAI.ts';
import {
  COIN_PACKAGES,
  FOLLOWUP_COST_COINS,
  SOLVE_COST_COINS,
  WELCOME_BONUS_COINS,
  findCoinPackage,
  isValidPaymentMethod,
} from './src/shared/coins.ts';
import { resolveCurriculum } from './src/shared/curriculum.ts';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  extractSessionToken,
  generateSessionToken,
  isSameOriginMutation,
  isValidImageKey,
  randomId,
  sanitizeText,
  sha256Hex,
  validateAndDecodeImageDataUrl,
} from './src/shared/security.ts';
import type {
  AppHealth,
  CoinTransaction,
  FollowUpEntry,
  HomeworkInputMode,
  HomeworkSession,
  StudentProfile,
} from './src/shared/types.ts';

// Local preview persistence mimicking Cloudflare D1 (JSON store) and R2 (disk bucket)
const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'dev-db.json');
const IMAGES_DIR = path.resolve(DATA_DIR, 'r2-images');

interface StoredStudent extends StudentProfile {
  sessionTokenHash: string | null;
}

interface LocalDatabase {
  students: StoredStudent[];
  homework: HomeworkSession[];
  coinTransactions: CoinTransaction[];
}

function ensureStorageDirs(): void {
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
}

function loadDb(): LocalDatabase {
  ensureStorageDirs();
  if (!fs.existsSync(DB_FILE)) {
    return { students: [], homework: [], coinTransactions: [] };
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDatabase>;
    const students = Array.isArray(parsed.students)
      ? parsed.students.map((s) => ({
          ...s,
          coins: typeof s.coins === 'number' ? s.coins : WELCOME_BONUS_COINS,
        }))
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
    };
  } catch {
    return { students: [], homework: [], coinTransactions: [] };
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

function toPublicStudent(s: StoredStudent): StudentProfile {
  const { sessionTokenHash: _omit, ...pub } = s;
  return pub;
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
app.use(express.json({ limit: '8mb' }));

// Security headers & mutation origin check for API routes
app.use('/api', (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !checkMutationOrigin(req)) {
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
    paymentMode: process.env.PAYMENT_GATEWAY_KEY?.trim() ? 'gateway' : 'sandbox-preview',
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

  res.json({
    coins: student.coins,
    transactions,
    paymentMode: process.env.PAYMENT_GATEWAY_KEY?.trim() ? 'gateway' : 'sandbox-preview',
  });
});

app.post('/api/coins/topup', async (req: Request, res: Response) => {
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
  student.updatedAt = now;

  const isSandbox = !process.env.PAYMENT_GATEWAY_KEY?.trim();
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
    isSandbox,
    createdAt: now,
  };
  db.coinTransactions.push(transaction);
  saveDb(db);

  res.json({ coins: student.coins, transaction, isSandbox });
});

app.post('/api/student/register', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = sanitizeText(body.name, 60);
    const gradeRaw = sanitizeText(body.grade, 60);

    if (name.length < 2) {
      res.status(400).json({ error: 'Isi nama kamu minimal 2 huruf dulu ya!' });
      return;
    }
    if (gradeRaw.length < 1) {
      res.status(400).json({ error: 'Kasih tahu kamu kelas berapa dulu ya!' });
      return;
    }

    const curriculum = resolveCurriculum(gradeRaw);
    const id = randomId('std');
    const token = generateSessionToken();
    const tokenHash = await sha256Hex(token);
    const now = new Date().toISOString();

    const stored: StoredStudent = {
      id,
      name,
      gradeRaw,
      stage: curriculum.stage,
      fase: curriculum.fase,
      gradeLabel: curriculum.gradeLabel,
      smkMajor: curriculum.smkMajor,
      subjects: curriculum.subjects,
      coins: WELCOME_BONUS_COINS,
      sessionTokenHash: tokenHash,
      createdAt: now,
      updatedAt: now,
    };

    const db = loadDb();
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
