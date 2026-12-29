// Web-Standard security helpers compatible with both Cloudflare Workers and Node.js 22+

export const SESSION_COOKIE_NAME = 'pr_pintar_session';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

export function randomId(prefix = 'id'): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function extractSessionToken(requestHeaders: {
  authorization?: string | null;
  cookie?: string | null;
}): string | null {
  const auth = requestHeaders.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (/^[a-f0-9]{64}$/.test(token)) return token;
  }
  const cookies = parseCookieHeader(requestHeaders.cookie ?? null);
  const fromCookie = cookies[SESSION_COOKIE_NAME];
  if (fromCookie && /^[a-f0-9]{64}$/.test(fromCookie)) {
    return fromCookie;
  }
  return null;
}

export function buildSessionCookie(
  token: string,
  isHttps: boolean,
  sameSite: 'lax' | 'none' = 'none'
): string {
  const maxAge = 60 * 60 * 24 * 30; // 30 days
  if (isHttps && sameSite === 'none') {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`;
  }
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildClearSessionCookie(
  isHttps: boolean,
  sameSite: 'lax' | 'none' = 'none'
): string {
  if (isHttps && sameSite === 'none') {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  }
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function isValidImageKey(key: string): boolean {
  return /^[a-zA-Z0-9_-]{8,80}\.(jpg|png|webp)$/.test(key);
}

function matchesImageMagicBytes(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length < 12) return false;
  if (ext === 'jpg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (ext === 'png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  if (ext === 'webp') {
    // RIFF....WEBP
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

export interface ValidatedImagePayload {
  bytes: Uint8Array;
  mimeType: string;
  extension: string;
  dataUrl: string;
}

export function validateAndDecodeImageDataUrl(dataUrl: string): ValidatedImagePayload {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new Error('Format gambar tidak valid. Gunakan JPG, PNG, atau WebP.');
  }
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('Format gambar harus berupa base64 JPG, PNG, atau WebP.');
  }
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const extension = ALLOWED_MIME_TYPES.get(mimeType);
  if (!extension) {
    throw new Error('Jenis file gambar tidak didukung.');
  }

  const base64Clean = match[2].replace(/\s+/g, '');
  const binary = atob(base64Clean);
  if (binary.length === 0 || binary.length > MAX_IMAGE_BYTES) {
    throw new Error('Ukuran gambar maksimal 5 MB.');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  if (!matchesImageMagicBytes(bytes, extension)) {
    throw new Error('Isi file tidak sesuai dengan format gambar yang diunggah.');
  }

  return {
    bytes,
    mimeType,
    extension,
    dataUrl: `data:${mimeType};base64,${base64Clean}`,
  };
}

export function isSameOriginMutation(requestHeaders: {
  origin?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  requestedWith?: string | null;
}): boolean {
  // Allow explicit API clients sending a custom header
  if (requestHeaders.requestedWith) return true;
  const origin = requestHeaders.origin;
  if (!origin) return true; // Same-origin fetch or curl without Origin
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHosts = [requestHeaders.forwardedHost, requestHeaders.host]
      .filter((h): h is string => Boolean(h))
      .flatMap((h) => h.split(',').map((part) => part.trim().toLowerCase()));
    return expectedHosts.includes(originHost);
  } catch {
    return false;
  }
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\0/g, '').trim().slice(0, maxLen);
}
