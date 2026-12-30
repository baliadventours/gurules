import { formatReadableMath } from './formatMath.ts';
import type { HomeworkAnswer, SolutionStep } from './types.ts';

function stripNoiseChars(raw: string): string {
  return formatReadableMath(raw)
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\\n/g, '\n')
    .replace(/\\"/g, '"')
    .replace(/\\t/g, ' ')
    .trim();
}

function isActualFormula(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  // Drop vague prose like "Konsep proporsionalitas antara jumlah pekerja..." that has no equation/operator
  if (/^(konsep|prinsip|hubungan|teori|pengertian|cara|gunakan|menggunakan)\b/i.test(clean) && !/[=×÷+\-^√²³/]/.test(clean)) {
    return false;
  }
  return true;
}

function sanitizeJsonStringControls(input: string): string {
  // Replace unescaped newlines/tabs inside double-quoted JSON strings and strip trailing commas
  let result = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        result += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        result += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        result += ch;
        inString = false;
        continue;
      }
      if (ch === '\n') {
        result += '\\n';
        continue;
      }
      if (ch === '\r') {
        continue;
      }
      if (ch === '\t') {
        result += ' ';
        continue;
      }
      result += ch;
    } else {
      if (ch === '"') {
        inString = true;
      }
      result += ch;
    }
  }

  // Remove trailing commas before } or ]
  return result.replace(/,\s*([}\]])/g, '$1');
}

function tryParseJsonCandidate(candidate: string): Record<string, unknown> | null {
  const attempts = [
    candidate.trim(),
    sanitizeJsonStringControls(
      candidate
        .trim()
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[\u2018\u2019]/g, "'")
    ),
  ];

  for (const text of attempts) {
    if (!text) continue;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next repair attempt
    }
  }
  return null;
}

export function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  const candidates: string[] = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) candidates.unshift(fenceMatch[1].trim());

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    const parsed = tryParseJsonCandidate(candidate);
    if (parsed) return parsed;
  }
  return null;
}

function extractStringFieldLoose(raw: string, key: string): string {
  const re = new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, 's');
  const match = raw.match(re);
  if (match && match[1]) {
    return stripNoiseChars(match[1]);
  }
  return '';
}

function extractStringArrayLoose(raw: string, key: string): string[] {
  const re = new RegExp(`"${key}"\\s*:\\s*\\[([\\s\\S]*?)\\]`);
  const match = raw.match(re);
  if (!match) return [];
  const items: string[] = [];
  const itemRe = /"((?:\\.|[^"\\])*)"/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(match[1])) !== null) {
    const val = stripNoiseChars(m[1]);
    if (val) items.push(val);
  }
  return items;
}

function extractStepsLoose(raw: string): SolutionStep[] {
  const startMatch = raw.match(/"steps"\s*:\s*\[/);
  if (!startMatch || startMatch.index === undefined) return [];
  const tail = raw.slice(startMatch.index + startMatch[0].length);
  const steps: SolutionStep[] = [];
  const stepRe =
    /\{\s*(?:"stepNumber"\s*:\s*(\d+)\s*,?\s*)?(?:"title"\s*:\s*"((?:\\.|[^"\\])*)"\s*,?\s*)?"explanation"\s*:\s*"((?:\\.|[^"\\])*)"/g;
  let m: RegExpExecArray | null;
  while ((m = stepRe.exec(tail)) !== null) {
    const explanation = stripNoiseChars(m[3] || '');
    if (!explanation) continue;
    steps.push({
      stepNumber: Number(m[1]) || steps.length + 1,
      title: stripNoiseChars(m[2] || `Langkah ${steps.length + 1}`),
      explanation,
    });
  }
  return steps;
}

function looksLikeJsonDump(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  if (!t) return false;
  if (
    t.startsWith('{') &&
    /"(?:detectedQuestion|shortAnswer|conceptSummary|given|asked|formulas|steps|subject|tutorTip)"\s*:/.test(
      t
    )
  ) {
    return true;
  }
  if (/"detectedQuestion"\s*:/.test(t) || /"shortAnswer"\s*:/.test(t)) {
    return true;
  }
  return false;
}

function mapParsedObjectToAnswer(
  parsed: Record<string, unknown>,
  subject: string,
  fallbackQuestion: string
): HomeworkAnswer {
  const stepsRaw = Array.isArray(parsed.steps) ? parsed.steps : [];
  const steps = stepsRaw
    .map((item, idx) => {
      if (typeof item === 'string') {
        const exp = stripNoiseChars(item);
        return exp ? { stepNumber: idx + 1, title: `Langkah ${idx + 1}`, explanation: exp } : null;
      }
      if (item && typeof item === 'object') {
        const s = item as Record<string, unknown>;
        const exp = stripNoiseChars(String(s.explanation || ''));
        if (!exp) return null;
        return {
          stepNumber: Number(s.stepNumber) || idx + 1,
          title: stripNoiseChars(String(s.title || `Langkah ${idx + 1}`)),
          explanation: exp,
        };
      }
      return null;
    })
    .filter((s): s is SolutionStep => Boolean(s));

  const formulas = Array.isArray(parsed.formulas)
    ? parsed.formulas.map((f) => stripNoiseChars(String(f))).filter(isActualFormula)
    : [];

  const given = Array.isArray(parsed.given)
    ? parsed.given.map((g) => stripNoiseChars(String(g))).filter(Boolean)
    : typeof parsed.given === 'string'
      ? parsed.given
          .split(/\n|;/)
          .map((g) => stripNoiseChars(g.replace(/^[-•*]\s*/, '')))
          .filter(Boolean)
      : [];

  const asked = typeof parsed.asked === 'string' ? stripNoiseChars(parsed.asked) : '';

  let practice: HomeworkAnswer['practice'] = undefined;
  if (parsed.practice && typeof parsed.practice === 'object') {
    const p = parsed.practice as Record<string, unknown>;
    const options = Array.isArray(p.options)
      ? p.options.map((o) => stripNoiseChars(String(o))).filter(Boolean)
      : [];
    const question = stripNoiseChars(String(p.question || ''));
    const correctAnswer = stripNoiseChars(String(p.correctAnswer || ''));
    if (question && options.length >= 2 && correctAnswer) {
      practice = {
        question,
        options: options.slice(0, 4),
        correctAnswer,
        explanation: stripNoiseChars(String(p.explanation || '')),
      };
    }
  }

  return {
    detectedQuestion: stripNoiseChars(
      String(parsed.detectedQuestion || fallbackQuestion || 'Soal dari foto kamu')
    ),
    subject: stripNoiseChars(String(parsed.subject || subject)),
    shortAnswer: stripNoiseChars(
      String(parsed.shortAnswer || 'Yuk cek langkah penyelesaiannya di bawah ya!')
    ),
    conceptSummary: stripNoiseChars(String(parsed.conceptSummary || '')),
    given,
    asked,
    formulas,
    steps,
    tutorTip: stripNoiseChars(
      String(
        parsed.tutorTip ||
          'Coba tutup dulu jawabannya terus tes kerjain ulang — dijamin langsung nempel!'
      )
    ),
    practice,
  };
}

function parseLooseJsonToAnswer(
  rawText: string,
  subject: string,
  fallbackQuestion: string
): HomeworkAnswer | null {
  if (!looksLikeJsonDump(rawText)) return null;

  const detectedQuestion =
    extractStringFieldLoose(rawText, 'detectedQuestion') || stripNoiseChars(fallbackQuestion);
  const parsedSubject = extractStringFieldLoose(rawText, 'subject') || subject;
  const shortAnswer = extractStringFieldLoose(rawText, 'shortAnswer');
  const conceptSummary = extractStringFieldLoose(rawText, 'conceptSummary');
  const given = extractStringArrayLoose(rawText, 'given');
  const asked = extractStringFieldLoose(rawText, 'asked');
  const formulas = extractStringArrayLoose(rawText, 'formulas').filter(isActualFormula);
  const steps = extractStepsLoose(rawText);
  const tutorTip = extractStringFieldLoose(rawText, 'tutorTip');

  if (!shortAnswer && !conceptSummary && given.length === 0 && !asked && steps.length === 0) {
    return null;
  }

  return {
    detectedQuestion: detectedQuestion || 'Soal yang dibahas',
    subject: parsedSubject,
    shortAnswer:
      shortAnswer ||
      conceptSummary ||
      'Jawaban terpotong sedikit. Coba kirim ulang soalnya biar lengkap ya!',
    conceptSummary,
    given,
    asked,
    formulas,
    steps,
    tutorTip,
  };
}

export function parseRawAnswerToHomeworkAnswer(
  rawText: string,
  subject: string,
  fallbackQuestion: string
): HomeworkAnswer {
  const parsed = extractJsonObject(rawText);
  if (parsed) {
    const answer = mapParsedObjectToAnswer(parsed, subject, fallbackQuestion);
    if (answer.steps.length === 0 && answer.shortAnswer) {
      answer.steps = [
        {
          stepNumber: 1,
          title: 'Penjelasan',
          explanation: answer.conceptSummary || answer.shortAnswer,
        },
      ];
    }
    return answer;
  }

  const loose = parseLooseJsonToAnswer(rawText, subject, fallbackQuestion);
  if (loose) {
    return loose;
  }

  // Final plain-text fallback — never show raw JSON braces or keys to the student
  const cleaned = stripNoiseChars(rawText)
    .replace(/^\s*\{[\s\S]*$/m, '')
    .trim();

  if (!cleaned) {
    return {
      detectedQuestion: stripNoiseChars(fallbackQuestion || 'Soal yang kamu kirim'),
      subject,
      shortAnswer: 'Jawaban agak terpotong nih. Coba kirim ulang soalnya sebentar ya!',
      conceptSummary: '',
      given: [],
      asked: '',
      formulas: [],
      steps: [],
      tutorTip: 'Tenang, kamu bisa kirim ulang soal atau tanya di kolom bawah!',
    };
  }

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    detectedQuestion: stripNoiseChars(fallbackQuestion || 'Soal dari foto yang kamu kirim'),
    subject,
    shortAnswer: paragraphs[0]?.slice(0, 220) || 'Pembahasannya udah siap di bawah ya!',
    conceptSummary: '',
    given: [],
    asked: '',
    formulas: [],
    steps: paragraphs.map((p, i) => ({
      stepNumber: i + 1,
      title: `Langkah ${i + 1}`,
      explanation: p,
    })),
    tutorTip: 'Masih ada step yang bikin bingung? Langsung tanya aja di kolom bawah, gratis kok!',
  };
}

/**
 * Defensively repairs already-saved homework answers (e.g. older D1 rows)
 * where raw JSON accidentally leaked into shortAnswer or steps.
 */
export function cleanHomeworkAnswer(
  answer: HomeworkAnswer,
  fallbackSubject: string,
  fallbackQuestion: string
): HomeworkAnswer {
  const stepText = answer.steps?.[0]?.explanation || '';
  const leakedSource = looksLikeJsonDump(stepText)
    ? stepText
    : looksLikeJsonDump(answer.shortAnswer)
      ? answer.shortAnswer
      : null;

  if (leakedSource) {
    const recovered = parseRawAnswerToHomeworkAnswer(
      leakedSource,
      answer.subject || fallbackSubject,
      answer.detectedQuestion || fallbackQuestion
    );
    return {
      ...answer,
      ...recovered,
      detectedQuestion:
        recovered.detectedQuestion || stripNoiseChars(answer.detectedQuestion || fallbackQuestion),
      subject: recovered.subject || answer.subject || fallbackSubject,
    };
  }

  return {
    ...answer,
    detectedQuestion: stripNoiseChars(answer.detectedQuestion || fallbackQuestion),
    subject: stripNoiseChars(answer.subject || fallbackSubject),
    shortAnswer: stripNoiseChars(answer.shortAnswer),
    conceptSummary: stripNoiseChars(answer.conceptSummary || ''),
    given: Array.isArray(answer.given)
      ? answer.given.map((g) => stripNoiseChars(g)).filter(Boolean)
      : [],
    asked: answer.asked ? stripNoiseChars(answer.asked) : '',
    formulas: Array.isArray(answer.formulas)
      ? answer.formulas.map((f) => stripNoiseChars(f)).filter(isActualFormula)
      : [],
    steps: Array.isArray(answer.steps)
      ? answer.steps
          .map((s, i) => ({
            stepNumber: s.stepNumber || i + 1,
            title: stripNoiseChars(s.title || `Langkah ${i + 1}`),
            explanation: stripNoiseChars(s.explanation || ''),
          }))
          .filter((s) => Boolean(s.explanation))
      : [],
    tutorTip: stripNoiseChars(answer.tutorTip || ''),
  };
}
