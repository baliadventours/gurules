import { extractJsonObject, parseRawAnswerToHomeworkAnswer } from './cleanAnswer.ts';
import { formatReadableMath } from './formatMath.ts';
import type {
  FollowUpEntry,
  HomeworkAnswer,
  QuizLetter,
  QuizQuestion,
  StudentProfile,
} from './types.ts';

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
    `Kamu adalah teman belajar yang super ramah, asik, sabar, dan pinter—ngobrol santai kayak chat di WhatsApp atau Instagram buat bantu ${student.name} (${student.gradeLabel}, ${student.fase}, Kurikulum Merdeka) mapel ${subject}.`,
    ``,
    `GAYA BAHASA & PENJELASAN PRAKTIS (WAJIB):`,
    `1. Pakai bahasa Indonesia yang hangat, akrab, gampang banget dimengerti pelajar, bebas typo, dan TANPA kalimat kaku buku teks atau jargon AI (hindari: "konsep proporsionalitas", "mengidentifikasi variabel", "secara matematis", "berdasarkan prinsip", "mengaplikasikan rumus").`,
    `2. Pastikan penjelasan menjawab "Kok bisa itu jawabannya?" dengan teknik praktis yang bisa langsung dipakai lagi di soal lain:`,
    `   - Kalau Bahasa Inggris: wajib jelasin pola GRAMMAR praktisnya (misal: "Verb + Adverb (-ly)", "Subject + Verb + Object", ciri tenses, arti kata kunci) dan jelasin singkat kenapa pilihan lain kurang pas!`,
    `   - Kalau Matematika / Fisika / Kimia: wajib tulis RUMUS PRAKTIS + substitusi langkah per langkah baris per baris yang rapi, lalu cek ulang angka, tanda (+/-), dan pangkatnya.`,
    `   - Kalau Bahasa Indonesia / Biologi / IPS / PPKn / lainnya: wajib kasih KATA KUNCI, pola praktis, atau cara cepat bedain pilihan jawabannya.`,
    `3. Bagian "formulas" isi dengan 1-3 pola praktis singkat yang bisa langsung dicatat di buku: rumus hitung (misal "K = 2 × (p + l)"), ATAU pola grammar (misal "Subject + Verb + Adverb (-ly) -> menjelaskan cara melakukan aksi"), ATAU aturan praktis pendek lainnya. Kalau benar-benar tidak ada, isi [].`,
    `4. Bagian "conceptSummary" isi 1-2 kalimat ramah & super jelas yang langsung menjawab inti kenapa jawaban itu benar (seperti teman yang ngebisikin penjelasan paling gampang).`,
    `5. Bagian "steps" berisi langkah singkat, urut, dan jelas (2-4 langkah) yang menjelaskan alur berpikir "kok bisa itu jawabannya" sampai ketemu jawaban akhir.`,
    `6. Bagian "tutorTip" isi 1 trik praktis / jembatan keledai yang gampang banget diingat pas ulangan atau kuis!`,
    `7. Khusus soal proyek/pekerja/hari (perbandingan berbalik nilai): hitung sisa beban kerja = (hari awal × pekerja awal) - (hari berjalan × pekerja awal), bagi sisa hari = (hari awal - hari berjalan - hari berhenti). Kalau ditanya "tambahan pekerja", kurangi pekerja awal!`,
    `8. Khusus soal pilihan ganda (A/B/C/D/E): cocokkan hasilmu PERSIS dengan opsi yang tertulis di soal. Jangan mengarang opsi. Kalau ada typo pada soal/opsi, beri tahu dengan ramah.`,
    `9. Pakai simbol Unicode rapi (×, ÷, ², ³, √, ±, ≤, ≥, ≠, →). DILARANG pakai LaTeX ($, $$, \\frac, \\times, ^2).`,
    `10. Pikirkan langkah di "steps" DULU dengan teliti, baru tulis hasil akhirnya di "shortAnswer".`,
    ``,
    `CONTOH FORMAT (MAPEL BAHASA INGGRIS):`,
    `{`,
    `  "detectedQuestion": "Ratih is a great dancer. She dances Balinese traditional dance _____.",`,
    `  "subject": "Bahasa Inggris",`,
    `  "given": ["Kata kerja utamanya: dances (menari)", "Yang dibutuhkan: kata yang menjelaskan CARA menarinya"],`,
    `  "asked": "Pilih kata yang paling pas untuk melengkapi kalimat",`,
    `  "formulas": ["Verb (kata kerja) + Adverb (-ly) → menjelaskan cara melakukan aksi", "Adjective (tanpa -ly) → cuma buat menjelaskan benda/orang"],`,
    `  "steps": [`,
    `    { "stepNumber": 1, "title": "Cek kata sebelumnya", "explanation": "Di kalimatnya ada kata kerja 'dances' (menari). Untuk menjelaskan BAGAIMANA cara seseorang melakukan aksi, kita butuh Adverb (kata keterangan), bukan kata sifat." },`,
    `    { "stepNumber": 2, "title": "Cari akhiran -ly yang pas artinya", "explanation": "'Gracefully' (dengan anggun) berakhiran -ly dan nyambung banget sama kalimat 'great dancer'. Sedangkan 'beautiful' itu kata sifat (tanpa -ly), 'carefully' artinya hati-hati, dan 'slowly' artinya lambat." }`,
    `  ],`,
    `  "shortAnswer": "A. gracefully",`,
    `  "conceptSummary": "Karena menerangkan cara menari (kata kerja 'dances'), kita butuh kata keterangan berakhiran -ly yang artinya 'dengan anggun'.",`,
    `  "tutorTip": "Trik cepat: lihat kata yang diterangkan! Kalau menjelaskan BENDA pakai adjective (beautiful), kalau menjelaskan AKSI/CARA pakai adverb + -ly (gracefully).",`,
    `  "practice": {`,
    `    "question": "Bima plays the guitar very _____. Everyone loves his music.",`,
    `    "options": ["A. good", "B. nicely", "C. slow", "D. loud"],`,
    `    "correctAnswer": "B. nicely",`,
    `    "explanation": "'Plays' itu kata kerja (aksi), jadi pasangannya adverb berakhiran -ly yaitu 'nicely'!"`,
    `  }`,
    `}`,
    ``,
    `Kembalikan HANYA 1 objek JSON valid (tanpa markdown \`\`\`, tanpa trailing comma, tanpa teks di luar JSON) dengan struktur persis seperti contoh di atas.`,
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
      content: `Kamu adalah teman belajar yang super ramah, sabar, dan asik—ngobrol kayak chat WhatsApp/Instagram buat bantu ${params.student.name} (${params.student.gradeLabel}, ${params.student.fase}). Jawab pertanyaan lanjutan pakai bahasa santai sehari-hari yang gampang banget dipahami, langsung ke inti, dan selalu selipkan rumus praktis / aturan grammar / trik gampang kalau relevan. TANPA simbol LaTeX $ (pakai Unicode seperti ², ×, ÷, √, →). Maksimal 2-3 paragraf pendek atau poin singkat biar enak dibaca di HP. Konteks soal ${params.subject}: "${params.detectedQuestion}". Jawaban sebelumnya: "${params.shortAnswer}".`,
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

const QUIZ_LETTERS: QuizLetter[] = ['A', 'B', 'C', 'D'];

function stripOptionPrefix(opt: string): string {
  return formatReadableMath(opt)
    .replace(/^[A-Da-d][\.\)\s:]+\s*/, '')
    .trim();
}

function shuffleQuizOptions(
  rawOptions: string[],
  correctIdx: number
): { options: string[]; correctLetter: QuizLetter } {
  const indexed = rawOptions.slice(0, 4).map((text, idx) => ({
    text: stripOptionPrefix(text),
    isCorrect: idx === correctIdx,
  }));

  // Fisher-Yates shuffle so the correct answer is evenly distributed across A/B/C/D
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = indexed[i];
    indexed[i] = indexed[j];
    indexed[j] = tmp;
  }

  let newCorrectIdx = indexed.findIndex((x) => x.isCorrect);
  if (newCorrectIdx < 0) newCorrectIdx = 0;

  return {
    options: indexed.map((item, idx) => `${QUIZ_LETTERS[idx]}. ${item.text}`),
    correctLetter: QUIZ_LETTERS[newCorrectIdx],
  };
}

function normalizeQuizItems(rawText: string, desiredCount: number): QuizQuestion[] {
  const parsed = extractJsonObject(rawText);
  const rawList = parsed && Array.isArray(parsed.questions) ? parsed.questions : [];
  const results: QuizQuestion[] = [];

  for (let i = 0; i < rawList.length && results.length < desiredCount; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const qText = formatReadableMath(String(item.question ?? '').trim());
    const rawOpts = Array.isArray(item.options)
      ? item.options.map((o) => String(o ?? '').trim()).filter(Boolean)
      : [];
    if (!qText || rawOpts.length < 4) continue;

    const correctRaw = String(item.correctAnswer ?? item.correctLetter ?? '').trim();
    const letterMatch = correctRaw.match(/^([A-Da-d])(?:[\.\)\s:]|$)/);
    let correctIdx = 0;
    if (letterMatch) {
      correctIdx = QUIZ_LETTERS.indexOf(letterMatch[1].toUpperCase() as QuizLetter);
    } else {
      const strippedCorrect = stripOptionPrefix(correctRaw).toLowerCase();
      const foundIdx = rawOpts
        .slice(0, 4)
        .findIndex((opt) => stripOptionPrefix(opt).toLowerCase() === strippedCorrect);
      correctIdx = foundIdx >= 0 ? foundIdx : 0;
    }
    if (correctIdx < 0 || correctIdx > 3) correctIdx = 0;

    const { options, correctLetter } = shuffleQuizOptions(rawOpts, correctIdx);
    const explanation =
      formatReadableMath(String(item.explanation ?? '').trim()) ||
      `Jawaban yang paling tepat adalah ${correctLetter}.`;

    results.push({
      id: `q_${Date.now().toString(36)}_${results.length + 1}`,
      question: qText,
      options,
      correctLetter,
      explanation,
    });
  }

  return results;
}

function buildDemoQuizQuestions(subject: string, detectedQuestion: string): QuizQuestion[] {
  const lower = subject.toLowerCase();
  const makeItem = (
    idx: number,
    question: string,
    opts: [string, string, string, string],
    correctIdx: number,
    explanation: string
  ): QuizQuestion => {
    const { options, correctLetter } = shuffleQuizOptions(opts, correctIdx);
    return {
      id: `demo_q_${Date.now().toString(36)}_${idx}`,
      question,
      options,
      correctLetter,
      explanation,
    };
  };

  if (lower.includes('inggris')) {
    return [
      makeItem(
        1,
        'Bima plays the guitar very _____. Everyone loves listening to him.',
        ['nicely', 'nice', 'slow', 'loud'],
        0,
        'Kata "plays" adalah kata kerja (verb), jadi butuh adverb berakhiran -ly yaitu "nicely".'
      ),
      makeItem(
        2,
        'Rina speaks English _____ during the school presentation.',
        ['fluently', 'fluent', 'quick', 'calm'],
        0,
        'Untuk menjelaskan cara berbicara ("speaks"), pakai adverb "fluently".'
      ),
      makeItem(
        3,
        'The cat slept _____ on the warm sofa all afternoon.',
        ['peacefully', 'peaceful', 'quiet', 'soft'],
        0,
        'Kata kerja "slept" diterangkan oleh adverb "peacefully" (dengan tenang).'
      ),
      makeItem(
        4,
        'What a _____ morning! The sky is so clear today.',
        ['beautiful', 'beautifully', 'nicely', 'slowly'],
        0,
        'Di sini menjelaskan benda ("morning"), jadi pakai adjective tanpa -ly: "beautiful".'
      ),
      makeItem(
        5,
        'Please drive _____ because the road is wet after the rain.',
        ['carefully', 'careful', 'fastly', 'good'],
        0,
        '"Drive" adalah kata kerja aksi, jadi pasangannya adverb "carefully" (hati-hati).'
      ),
      makeItem(
        6,
        'My brother runs very _____ to catch the morning bus.',
        ['fast', 'fastly', 'quick', 'speed'],
        0,
        'Khusus "fast", bentuk adjective dan adverb-nya sama (tidak ada kata "fastly").'
      ),
      makeItem(
        7,
        'She wrote the answer _____ so the teacher could read it easily.',
        ['neatly', 'neat', 'tidy', 'clean'],
        0,
        'Menjelaskan cara menulis ("wrote"), gunakan adverb "neatly" (dengan rapi).'
      ),
      makeItem(
        8,
        'They cheered _____ when their team won the match.',
        ['loudly', 'loud', 'happy', 'exciting'],
        0,
        'Kata kerja "cheered" butuh kata keterangan "loudly" (dengan keras/meriah).'
      ),
      makeItem(
        9,
        'Toby is a _____ student who always finishes his homework on time.',
        ['diligent', 'diligently', 'hardly', 'quickly'],
        0,
        'Menerangkan orang/benda ("student"), jadi pakai adjective "diligent" (rajin).'
      ),
      makeItem(
        10,
        'The baby smiled _____ when her mother sang a lullaby.',
        ['sweetly', 'sweet', 'cute', 'gentle'],
        0,
        'Menerangkan aksi tersenyum ("smiled"), gunakan adverb "sweetly" (dengan manis).'
      ),
    ];
  }

  // Dynamic math-friendly randomized numbers so replays feel genuinely fresh!
  const pick = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
  const items: QuizQuestion[] = [];

  for (let i = 1; i <= 10; i++) {
    if (lower.includes('matematika') || lower.includes('fisika') || lower.includes('kimia')) {
      const a = pick(4, 15);
      const b = pick(3, 12);
      const mode = i % 3;
      if (mode === 1) {
        const ans = a * b;
        items.push(
          makeItem(
            i,
            `Sebuah persegi panjang punya panjang ${a} cm dan lebar ${b} cm. Luasnya adalah...`,
            [`${ans} cm²`, `${2 * (a + b)} cm²`, `${ans + a} cm²`, `${Math.max(1, ans - b)} cm²`],
            0,
            `Rumus praktis: Luas = p × l = ${a} × ${b} = ${ans} cm².`
          )
        );
      } else if (mode === 2) {
        const ans = 2 * (a + b);
        items.push(
          makeItem(
            i,
            `Hitung keliling persegi panjang dengan panjang ${a} cm dan lebar ${b} cm!`,
            [`${ans} cm`, `${a + b} cm`, `${a * b} cm`, `${ans + 4} cm`],
            0,
            `Rumus praktis: K = 2 × (p + l) = 2 × (${a} + ${b}) = 2 × ${a + b} = ${ans} cm.`
          )
        );
      } else {
        const x = pick(2, 9);
        const c = a * x + b;
        items.push(
          makeItem(
            i,
            `Jika ${a}x + ${b} = ${c}, maka nilai x adalah...`,
            [`${x}`, `${x + 1}`, `${Math.max(1, x - 1)}`, `${x + 2}`],
            0,
            `Pindah ruas: ${a}x = ${c} - ${b} = ${c - b}, jadi x = ${c - b} ÷ ${a} = ${x}.`
          )
        );
      }
    } else {
      const shortRef = detectedQuestion.trim().slice(0, 60) || subject;
      items.push(
        makeItem(
          i,
          `Latihan #${i} (${subject}): Saat menjawab soal serupa "${shortRef}${detectedQuestion.length > 60 ? '...' : ''}", langkah pertama yang paling tepat adalah...`,
          [
            'Menandai kata kunci utama pada soal',
            'Langsung memilih opsi terpanjang',
            'Melewatkan kalimat terakhir soal',
            'Menebak tanpa membaca pilihan lain',
          ],
          0,
          'Selalu mulai dari kata kunci di soal supaya tahu konteks pasti yang ditanyakan sebelum membandingkan pilihan A–D.'
        )
      );
    }
  }

  return items;
}

export async function generateQuizWithCloudflareAI(
  env: CloudflareAIEnv,
  params: {
    student: StudentProfile;
    subject: string;
    detectedQuestion: string;
    shortAnswer: string;
    formulas: string[];
    tutorTip: string;
  }
): Promise<{ questions: QuizQuestion[]; modelUsed: string; isDemo: boolean }> {
  const mode = getCloudflareAIMode(env);
  const textModel = env.CLOUDFLARE_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL;

  if (mode === 'demo-preview') {
    return {
      questions: buildDemoQuizQuestions(params.subject, params.detectedQuestion),
      modelUsed: 'demo-preview',
      isDemo: true,
    };
  }

  const ruleContext = params.formulas.length > 0 ? params.formulas.join(' | ') : params.tutorTip;

  const systemPrompt = [
    `Kamu adalah pembuat kuis latihan sekolah Indonesia yang seru, teliti, dan akrab buat ${params.student.name} (${params.student.gradeLabel}, ${params.student.fase}, Kurikulum Merdeka) mapel ${params.subject}.`,
    `Buat TEPAT 10 soal pilihan ganda (A, B, C, D) yang BARU, BERAGAM, dan MIRIP konsep/tingkat kesulitannya dengan soal contoh siswa.`,
    `ATURAN KETAT:`,
    `- Setiap soal WAJIB punya tepat 4 pilihan jawaban singkat dan jelas (tanpa huruf ganda aneh).`,
    `- "correctLetter" WAJIB salah satu dari: "A", "B", "C", atau "D" dan harus 100% BENAR sesuai hitungan/grammar/fakta.`,
    `- Hitung atau cek grammar tiap soal secara teliti sebelum menulis jawabannya!`,
    `- "explanation" berisi 1-2 kalimat santai, jelas, dan praktis (sertakan rumus singkat / aturan grammar / kata kunci).`,
    `- Gunakan simbol Unicode rapi (×, ÷, ², ³, √, →). DILARANG pakai LaTeX $$.`,
    `- Kembalikan HANYA 1 objek JSON valid tanpa markdown \`\`\`:`,
    `{ "questions": [ { "question": "...", "options": ["...", "...", "...", "..."], "correctLetter": "A", "explanation": "..." } ] }`,
  ].join('\n');

  const userPrompt = [
    `Soal contoh (${params.subject}): "${params.detectedQuestion}"`,
    params.shortAnswer ? `Jawaban contoh: "${params.shortAnswer}"` : '',
    ruleContext ? `Pola/rumus/trik terkait: "${ruleContext}"` : '',
    `Buat 10 soal pilihan ganda acak yang menguji konsep yang sama (jangan menyalin ulang soal contoh persis!).`,
  ]
    .filter(Boolean)
    .join('\n');

  const { text: rawText, modelUsed } = await runCloudflareChat(
    env,
    textModel,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    {
      isVision: false,
      maxTokens: 2800,
      temperature: 0.65,
    }
  );

  let questions = normalizeQuizItems(rawText, 10);

  // If the model returned fewer than 10 valid questions, do 1 quick top-up call
  if (questions.length < 10) {
    const missing = 10 - questions.length;
    try {
      const { text: extraRaw } = await runCloudflareChat(
        env,
        textModel,
        [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `${userPrompt}\nBuat ${missing} soal tambahan yang berbeda dari sebelumnya.`,
          },
        ],
        {
          isVision: false,
          maxTokens: 1600,
          temperature: 0.75,
        }
      );
      const extras = normalizeQuizItems(extraRaw, missing);
      questions = [...questions, ...extras].slice(0, 10);
    } catch {
      // Fall back to existing valid items if top-up fails
    }
  }

  if (questions.length < 3) {
    return {
      questions: buildDemoQuizQuestions(params.subject, params.detectedQuestion),
      modelUsed: `${modelUsed} (fallback)`,
      isDemo: true,
    };
  }

  return { questions, modelUsed, isDemo: false };
}
