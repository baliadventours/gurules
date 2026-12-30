import { parseRawAnswerToHomeworkAnswer } from './cleanAnswer.ts';
import { formatReadableMath } from './formatMath.ts';
import type { FollowUpEntry, HomeworkAnswer, StudentProfile } from './types.ts';

export interface CloudflareAIEnv {
  /** Native Cloudflare Workers AI binding (`"ai": { "binding": "AI" }` in wrangler.jsonc) */
  AI?: {
    run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
  };
  /** Optional REST API credentials for local preview / Node.js or external deployments */
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_TEXT_MODEL?: string;
  CLOUDFLARE_VISION_MODEL?: string;
}

export const DEFAULT_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const DEFAULT_VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
export const FALLBACK_VISION_MODEL = '@cf/google/gemma-3-12b-it';

export function getCloudflareAIMode(env: CloudflareAIEnv): 'binding' | 'rest' | 'demo-preview' {
  if (env.AI && typeof env.AI.run === 'function') return 'binding';
  if (env.CLOUDFLARE_ACCOUNT_ID?.trim() && env.CLOUDFLARE_API_TOKEN?.trim()) return 'rest';
  return 'demo-preview';
}

function extractTextFromCfResponse(payload: unknown): string {
  if (typeof payload === 'string') return payload;
  if (!payload || typeof payload !== 'object') return '';

  const obj = payload as Record<string, unknown>;
  if (typeof obj.response === 'string') return obj.response;
  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const first = obj.choices[0] as Record<string, unknown>;
    const message = first?.message as Record<string, unknown> | undefined;
    if (message && typeof message.content === 'string') return message.content;
    if (Array.isArray(message?.content)) {
      return message.content
        .map((c) => (typeof c === 'object' && c && 'text' in c ? String((c as { text: unknown }).text) : ''))
        .join('');
    }
  }
  if (obj.result && typeof obj.result === 'object') {
    return extractTextFromCfResponse(obj.result);
  }
  return '';
}

function normalizeAnswer(
  rawText: string,
  subject: string,
  fallbackQuestion: string
): HomeworkAnswer {
  return parseRawAnswerToHomeworkAnswer(rawText, subject, fallbackQuestion);
}

function buildSystemPrompt(student: StudentProfile, subject: string): string {
  return [
    `Kamu adalah guru sekolah Indonesia yang santai, to-the-point, dan teliti. Kamu lagi ngebahas PR buat ${student.name} (${student.gradeLabel}, ${student.fase}, Kurikulum Merdeka) mapel ${subject}.`,
    ``,
    `GAYA BAHASA & ALUR JAWABAN (WAJIB):`,
    `1. Tulis seperti pembahasan buku Kurikulum Merdeka / coretan guru di papan tulis: SINGKAT, LANGSUNG KE HITUNGAN, tanpa basa-basi AI.`,
    `2. DILARANG pakai jargon atau kalimat kaku ala AI seperti: "konsep proporsionalitas", "waktu kerja efektif", "menghitung proporsionalitas awal", "mengidentifikasi nilai variabel", "berdasarkan prinsip", "mengaplikasikan rumus", "secara matematis", atau paragraf panjang yang bertele-tele.`,
    `3. Bagian "formulas" HANYA boleh berisi rumus/persamaan singkat pakai angka atau simbol (contoh: "K = 2 × (p + l)" atau "Pekerja = (total awal - sudah dikerjakan) ÷ sisa hari"). Jika tidak ada rumus matematis, isi array kosong [].`,
    `4. Bagian "steps" WAJIB berisi hitungan baris per baris yang gampang disalin ke buku tulis, lalu cek ulang hasil perkalian, pembagian, tanda (+/-), dan pangkatnya sebelum menulis jawaban akhir.`,
    `5. Khusus soal proyek/pekerja/hari (perbandingan berbalik nilai): hitung dulu sisa beban kerja = (hari awal × pekerja awal) - (hari berjalan × pekerja awal), lalu bagi sisa hari = (hari awal - hari berjalan - hari berhenti). Jika yang ditanya "tambahan pekerja", kurangi dengan pekerja awal!`,
    `6. Khusus soal pilihan ganda (a/b/c/d/e): cocokkan hasil hitunganmu PERSIS dengan opsi yang tertulis di soal. Jangan mengarang opsi. Jika tidak ada opsi yang cocok karena typo soal, tulis jawaban benarnya dan sebutkan singkat ada typo di opsi.`,
    `7. Gunakan simbol Unicode rapi (×, ÷, ², ³, √, ±, ≤, ≥, ≠). DILARANG pakai LaTeX ($, $$, \\frac, \\times, ^2).`,
    `8. Kerjakan hitungan di "steps" DULU, baru salin hasil akhirnya ke "shortAnswer".`,
    ``,
    `CONTOH GAYA PEMBAHASAN YANG BENAR:`,
    `{`,
    `  "detectedQuestion": "Seorang pemborong memperkirakan proyek selesai 60 hari dengan 20 pekerja. Setelah dikerjakan 15 hari, proyek terhenti 9 hari. Tambahan pekerja agar selesai tepat waktu adalah...",`,
    `  "subject": "Matematika",`,
    `  "given": ["60 hari = 20 pekerja", "Sudah dikerjakan: 15 hari (20 pekerja)", "Berhenti: 9 hari"],`,
    `  "asked": "Tambahan pekerja",`,
    `  "formulas": ["Pekerja = (60 × 20 - 15 × 20) ÷ (60 - 15 - 9)"],`,
    `  "steps": [`,
    `    { "stepNumber": 1, "title": "Hitung sisa hari", "explanation": "60 - 15 - 9 = 36 hari" },`,
    `    { "stepNumber": 2, "title": "Cari total pekerja yang dibutuhkan", "explanation": "Pekerja = (60 × 20 - 15 × 20) ÷ 36\\nPekerja = (1200 - 300) ÷ 36\\nPekerja = 900 ÷ 36\\nPekerja = 25 orang" },`,
    `    { "stepNumber": 3, "title": "Cari tambahan pekerja", "explanation": "Tambahan pekerja = 25 - 20 = 5 orang" }`,
    `  ],`,
    `  "shortAnswer": "A. 5 orang",`,
    `  "conceptSummary": "",`,
    `  "tutorTip": "Cek ulang: 15×20 + 36×25 = 300 + 900 = 1200 (pas sama 60×20)!",`,
    `  "practice": {`,
    `    "question": "Proyek selesai 40 hari oleh 12 pekerja. Setelah 10 hari, berhenti 6 hari. Tambahan pekerja?",`,
    `    "options": ["A. 2 orang", "B. 3 orang", "C. 4 orang", "D. 6 orang"],`,
    `    "correctAnswer": "B. 3 orang",`,
    `    "explanation": "(480 - 120) ÷ 24 = 15 pekerja, jadi tambah 15 - 12 = 3 orang."`,
    `  }`,
    `}`,
    ``,
    `Kembalikan HANYA 1 objek JSON valid (tanpa markdown \`\`\`, tanpa trailing comma, tanpa teks di luar JSON) dengan struktur persis seperti contoh di atas. Untuk "conceptSummary", biarkan "" kecuali memang ada 1 kalimat sederhana yang benar-benar membantu.`,
  ].join('\n');
}

function isLicenseAgreementError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b5016\b/.test(msg) || /submit the prompt ['"]?agree['"]?/i.test(msg);
}

function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b(408|429|499|500|502|503|504)\b|timeout|timed out|abort|client closed|overloaded|capacity/i.test(
    msg
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} terlalu lama merespons (timeout ${Math.round(ms / 1000)} dtk).`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function submitModelLicenseAgreement(env: CloudflareAIEnv, model: string): Promise<void> {
  if (env.AI && typeof env.AI.run === 'function') {
    await withTimeout(env.AI.run(model, { prompt: 'agree' }), 10_000, 'License agree').catch(() => {});
    return;
  }
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) return;

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  await fetch(endpoint, {
    method: 'POST',
    signal: controller.signal,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt: 'agree' }),
  })
    .catch(() => {})
    .finally(() => clearTimeout(timer));
}

async function invokeCloudflareModel(
  env: CloudflareAIEnv,
  model: string,
  messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string | Array<Record<string, unknown>>;
  }>,
  options: { maxTokens: number; timeoutMs: number; temperature?: number }
): Promise<string> {
  const temperature = options.temperature ?? 0.2;

  if (env.AI && typeof env.AI.run === 'function') {
    const result = await withTimeout(
      env.AI.run(model, {
        messages,
        max_tokens: options.maxTokens,
        temperature,
      }),
      options.timeoutMs,
      'Cloudflare Workers AI'
    );
    return extractTextFromCfResponse(result);
  }

  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) {
    throw new Error('CLOUDFLARE_AI_NOT_CONFIGURED');
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: options.maxTokens,
        temperature,
      }),
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Cloudflare Workers AI timeout (${Math.round(options.timeoutMs / 1000)} dtk).`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(`Cloudflare Workers AI HTTP ${response.status}: ${errBody.slice(0, 240)}`);
  }

  const json = await response.json();
  return extractTextFromCfResponse(json);
}

async function runCloudflareChat(
  env: CloudflareAIEnv,
  model: string,
  messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string | Array<Record<string, unknown>>;
  }>,
  options: { isVision: boolean; maxTokens: number; temperature?: number }
): Promise<{ text: string; modelUsed: string }> {
  const candidates = options.isVision
    ? Array.from(new Set([model, FALLBACK_VISION_MODEL, DEFAULT_VISION_MODEL]))
    : [model];

  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const activeModel = candidates[i];
    const timeoutMs = options.isVision ? (i === 0 ? 30_000 : 25_000) : 28_000;

    try {
      const text = await invokeCloudflareModel(env, activeModel, messages, {
        maxTokens: options.maxTokens,
        timeoutMs,
        temperature: options.temperature,
      });
      if (text.trim()) {
        return { text, modelUsed: activeModel };
      }
      throw new Error('Model mengembalikan respons kosong.');
    } catch (err) {
      lastError = err;
      if (isLicenseAgreementError(err)) {
        await submitModelLicenseAgreement(env, activeModel);
        try {
          const text = await invokeCloudflareModel(env, activeModel, messages, {
            maxTokens: options.maxTokens,
            timeoutMs,
            temperature: options.temperature,
          });
          if (text.trim()) {
            return { text, modelUsed: activeModel };
          }
        } catch (retryErr) {
          lastError = retryErr;
        }
      }

      const hasNextCandidate = i < candidates.length - 1;
      if (hasNextCandidate && (isRetryableModelError(lastError) || isLicenseAgreementError(lastError))) {
        continue;
      }
      if (!hasNextCandidate) {
        break;
      }
    }
  }

  const rawMsg = lastError instanceof Error ? lastError.message : String(lastError ?? '');
  if (isRetryableModelError(lastError)) {
    throw new Error(
      'Server AI lagi padat saat membaca foto soal. Koinmu udah balik otomatis — coba kirim ulang atau potong (crop) fotonya lebih dekat ke soalnya ya!'
    );
  }
  throw new Error(rawMsg || 'AI lagi sibuk nih. Tenang, koinmu balik otomatis — coba lagi ya!');
}

function buildDemoFallbackAnswer(
  student: StudentProfile,
  subject: string,
  questionText: string,
  hasImage: boolean
): HomeworkAnswer {
  const cleanQ = questionText.trim();
  if (hasImage && !cleanQ) {
    return {
      detectedQuestion: 'Foto soal udah mendarat aman! (Lagi di Mode Pratinjau karena Cloudflare Workers AI belum tersambung).',
      subject,
      shortAnswer: 'Foto kamu udah aman tersimpan! Sambungkan Cloudflare Workers AI biar soal di fotomu langsung dibaca dan dihitung otomatis.',
      conceptSummary: `Begitu nyambung ke Cloudflare Workers AI, sistem langsung nyesuain gaya bahasa buat ${student.gradeLabel} (${student.fase}).`,
      given: ['Foto soal sudah tersimpan aman', `Jenjang: ${student.gradeLabel} (${student.fase})`],
      asked: `Pembahasan lengkap soal ${subject} dari foto`,
      formulas: [],
      steps: [
        {
          stepNumber: 1,
          title: 'Foto udah ke-upload rapi',
          explanation: 'Gambar soal kamu barusan udah dicek formatnya dan disimpan aman ke penyimpanan R2 / lokal.',
        },
        {
          stepNumber: 2,
          title: 'Tinggal aktifin Cloudflare Workers AI',
          explanation:
            'Kalau udah di-deploy ke Cloudflare Workers (pakai tombol Deploy to Cloudflare), binding AI otomatis baca foto pakai Llama Vision tanpa ribet API key!',
        },
      ],
      tutorTip: 'Kalau lagi nyoba di lokal, cukup pasang CLOUDFLARE_ACCOUNT_ID dan CLOUDFLARE_API_TOKEN di env ya!',
    };
  }

  return {
    detectedQuestion: cleanQ || `Latihan ${subject}`,
    subject,
    shortAnswer: 'Mode Pratinjau lagi aktif — sambungkan Cloudflare Workers AI biar jawabannya langsung keitung otomatis ya!',
    conceptSummary: `Pembahasan ${subject} bakal dijelasin santai & pas buat ${student.gradeLabel} (${student.fase}).`,
    given: [cleanQ ? `Soal: "${cleanQ}"` : `Mata pelajaran: ${subject}`, `Jenjang: ${student.gradeLabel} (${student.fase})`],
    asked: 'Menemukan jawaban akhir beserta langkah pengerjaannya',
    formulas: [],
    steps: [
      {
        stepNumber: 1,
        title: 'Tangkap dulu info penting di soal',
        explanation: `Coba baca santai soal "${cleanQ || subject}" terus tandai angka atau kata kunci utamanya biar nggak kecoh.`,
      },
      {
        stepNumber: 2,
        title: 'Cocokin sama materi kelasmu',
        explanation: `Pakai konsep ${subject} standar ${student.gradeLabel} (${student.fase}, Kurikulum Merdeka) supaya langkahnya nyambung sama ajaran guru di kelas.`,
      },
      {
        stepNumber: 3,
        title: 'Aktifin AI beneran biar langsung beres',
        explanation:
          'Deploy ke Cloudflare Workers lewat 1-klik atau pasang CLOUDFLARE_ACCOUNT_ID & CLOUDFLARE_API_TOKEN di environment supaya kakak tutor AI langsung ngitung jawabannya.',
      },
    ],
    tutorTip: 'Biar makin jago, biasain tulis "Diketahui → Ditanya → Jawab" — simpel tapi ampuh banget pas ujian!',
  };
}

export interface SolveHomeworkInput {
  student: StudentProfile;
  subject: string;
  questionText: string;
  imageDataUrl?: string | null;
}

export interface SolveHomeworkOutput {
  answer: HomeworkAnswer;
  modelUsed: string;
  isDemo: boolean;
}

async function transcribeHomeworkImage(
  env: CloudflareAIEnv,
  visionModel: string,
  imageDataUrl: string,
  studentNote: string
): Promise<{ transcript: string; visionModelUsed: string }> {
  const ocrSystemPrompt = [
    'Kamu adalah mesin OCR soal sekolah super teliti.',
    'Tugasmu HANYA menyalin teks dan simbol matematika yang terlihat di foto PERSIS APA ADANYA (verbatim).',
    'ATURAN KETAT:',
    '- Salin setiap angka, tanda minus (-), tanda plus (+), pangkat (², ³), pecahan, dan huruf pilihan ganda (a, b, c, d, e) PERSIS seperti tertulis di gambar.',
    '- JANGAN menyelesaikan soal dan JANGAN mengoreksi typo yang tercetak di soal atau pilihan ganda.',
    '- Perhatikan baik-baik perbedaan tanda negatif (-) vs positif (+), angka 6 vs 12, dan pangkat kecil (²).',
    '- Jika ada lebih dari satu soal bernomor, salin semuanya secara rapi sesuai nomornya.',
    '- Gunakan simbol Unicode rapi (², ³, ×, ÷, √) dan JANGAN pakai simbol $ LaTeX.',
  ].join('\n');

  const ocrUserText = studentNote
    ? `Salin teks soal & semua opsi pilihan ganda pada foto ini secara persis apa adanya. Catatan siswa: "${studentNote}".`
    : 'Salin teks soal & semua opsi pilihan ganda (a, b, c, d, e jika ada) pada foto ini secara persis apa adanya tanpa diubah.';

  const { text, modelUsed } = await runCloudflareChat(
    env,
    visionModel,
    [
      { role: 'system', content: ocrSystemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: ocrUserText },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      },
    ],
    {
      isVision: true,
      maxTokens: 480,
      temperature: 0.0,
    }
  );

  return {
    transcript: formatReadableMath(text.trim()),
    visionModelUsed: modelUsed,
  };
}

export async function solveHomeworkWithCloudflareAI(
  env: CloudflareAIEnv,
  input: SolveHomeworkInput
): Promise<SolveHomeworkOutput> {
  const mode = getCloudflareAIMode(env);
  const textModel = env.CLOUDFLARE_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL;
  const visionModel = env.CLOUDFLARE_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL;
  const hasImage = Boolean(input.imageDataUrl);
  const cleanNote = input.questionText.trim();

  if (mode === 'demo-preview') {
    return {
      answer: buildDemoFallbackAnswer(input.student, input.subject, cleanNote, hasImage),
      modelUsed: 'demo-preview',
      isDemo: true,
    };
  }

  const systemPrompt = buildSystemPrompt(input.student, input.subject);

  if (hasImage && input.imageDataUrl) {
    // Stage 1: Dedicated strict OCR pass (temperature 0) for faithful reading of signs, exponents, and options
    const { transcript, visionModelUsed } = await transcribeHomeworkImage(
      env,
      visionModel,
      input.imageDataUrl,
      cleanNote
    );

    // Stage 2: High-accuracy 70B reasoning & strict multiple-choice verification pass
    const solverPrompt = [
      `Berikut hasil pembacaan teks persis dari foto soal ${input.subject} milik ${input.student.name}:`,
      `"""`,
      transcript,
      `"""`,
      cleanNote ? `Catatan tambahan dari siswa: "${cleanNote}"` : '',
      `Kerjakan soal ini dengan sangat teliti. Verifikasi hitunganmu sebelum membandingkan dengan opsi a/b/c/d/e yang tertulis di atas. Jika tidak ada opsi yang cocok karena typo pada lembar soal, tuliskan jawaban matematis yang benar dan beri tahu siswa soal typo tersebut!`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const { text: rawText, modelUsed: solverModel } = await runCloudflareChat(
        env,
        textModel,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: solverPrompt },
        ],
        {
          isVision: false,
          maxTokens: 1500,
          temperature: 0.0,
        }
      );

      return {
        answer: normalizeAnswer(rawText, input.subject, transcript || cleanNote),
        modelUsed: `${visionModelUsed} -> ${solverModel}`,
        isDemo: false,
      };
    } catch {
      // Graceful fallback: direct single-pass vision solve if 70B text model had a transient hiccup
      const { text: rawText, modelUsed } = await runCloudflareChat(
        env,
        visionModelUsed,
        [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: cleanNote
                  ? `Bacalah soal pada foto ini secara teliti (termasuk tanda minus, pangkat, dan opsi a/b/c/d persis seperti tertulis) lalu selesaikan. Catatan siswa: ${cleanNote}`
                  : 'Bacalah soal pada foto ini secara teliti (termasuk tanda minus, pangkat, dan opsi a/b/c/d persis seperti tertulis) lalu selesaikan langkah demi langkah.',
              },
              { type: 'image_url', image_url: { url: input.imageDataUrl } },
            ],
          },
        ],
        {
          isVision: true,
          maxTokens: 1400,
          temperature: 0.0,
        }
      );

      return {
        answer: normalizeAnswer(rawText, input.subject, transcript || cleanNote),
        modelUsed,
        isDemo: false,
      };
    }
  }

  const { text: rawText, modelUsed } = await runCloudflareChat(
    env,
    textModel,
    [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Bahas soal ${input.subject} ini singkat, jelas, dan akurat baris per baris seperti pembahasan guru/buku Kurikulum Merdeka:\n\n${cleanNote}`,
      },
    ],
    {
      isVision: false,
      maxTokens: 1500,
      temperature: 0.0,
    }
  );

  return {
    answer: normalizeAnswer(rawText, input.subject, cleanNote),
    modelUsed,
    isDemo: false,
  };
}

export async function answerFollowUpWithCloudflareAI(
  env: CloudflareAIEnv,
  params: {
    student: StudentProfile;
    subject: string;
    detectedQuestion: string;
    shortAnswer: string;
    history: FollowUpEntry[];
    question: string;
  }
): Promise<{ answer: string; modelUsed: string; isDemo: boolean }> {
  const mode = getCloudflareAIMode(env);
  const textModel = env.CLOUDFLARE_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL;

  if (mode === 'demo-preview') {
    return {
      answer:
        'Mode Pratinjau lagi nyala nih! Begitu Cloudflare Workers AI aktif, aku bisa langsung jelasin ulang bagian yang bikin bingung pakai bahasa santai.',
      modelUsed: 'demo-preview',
      isDemo: true,
    };
  }

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    {
      role: 'system',
      content: `Kamu adalah kakak tutor yang asik, teliti, dan sabar untuk ${params.student.name} (${params.student.gradeLabel}, ${params.student.fase}). Jawab pertanyaan lanjutan dengan bahasa Indonesia anak muda yang santai, ringan, suportif, akurat, dan TANPA simbol LaTeX $ (pakai Unicode seperti ², ×, ÷, √). Maksimal 2-3 paragraf pendek. Konteks soal ${params.subject}: "${params.detectedQuestion}". Jawaban sebelumnya: "${params.shortAnswer}".`,
    },
  ];

  for (const item of params.history.slice(-6)) {
    messages.push({ role: 'user', content: item.question });
    messages.push({ role: 'assistant', content: item.answer });
  }
  messages.push({ role: 'user', content: params.question });

  const { text: reply, modelUsed } = await runCloudflareChat(env, textModel, messages, {
    isVision: false,
    maxTokens: 600,
    temperature: 0.2,
  });
  return {
    answer:
      formatReadableMath(reply.trim()) ||
      'Waduh, agak kepotong dikit. Coba ulang pertanyaannya ya!',
    modelUsed,
    isDemo: false,
  };
}
