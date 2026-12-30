// Web-Standard Wautomation.io WhatsApp Gateway client & OTP helpers
// Docs: https://wautomation.ai.studio/docs
// Endpoint: POST /api/v1/messages/send
// Auth: Authorization: Bearer wauto_live_...

import { sha256Hex } from './security.ts';

export const DEFAULT_WAUTOMATION_BASE_URL = 'https://wautomation.ai.studio';
export const PASSWORD_RESET_OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000; // 60 seconds between requests
export const PASSWORD_RESET_MAX_PER_HOUR = 5;
export const PASSWORD_RESET_MAX_ATTEMPTS = 5;

export interface WautomationConfig {
  baseUrl: string;
  apiKey: string;
  instanceId: string;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  // IPv4 literal check
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }

  // IPv6 ULA / link-local
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    return true;
  }

  return false;
}

/**
 * Validates that a URL is a safe public HTTPS origin (blocks http:, loopback, private IPs, metadata endpoints).
 */
export function isSafePublicHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.username || parsed.password) return '';
    if (isPrivateOrLocalHostname(parsed.hostname)) return '';
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function isWautomationConfigured(config: WautomationConfig): boolean {
  return Boolean(config.apiKey.trim() && isSafePublicHttpsUrl(config.baseUrl));
}

export function generateNumericOtp(digits = 6): string {
  const result: string[] = [];
  const buf = new Uint8Array(16);
  while (result.length < digits) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && result.length < digits; i++) {
      // Rejection sampling to avoid modulo bias (250 is divisible by 10)
      if (buf[i] < 250) {
        result.push(String(buf[i] % 10));
      }
    }
  }
  return result.join('');
}

export function generateOtpSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashOtpCode(code: string, salt: string): Promise<string> {
  return sha256Hex(`gurules_otp:${salt}:${code}`);
}

export async function verifyOtpCodeHash(
  code: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  const computed = await hashOtpCode(code, salt);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function buildPasswordResetWhatsAppText(
  studentName: string,
  otpCode: string,
  appName = 'Guru Les'
): string {
  const safeName = studentName.trim() || 'Teman';
  return [
    `Halo ${safeName}!`,
    ``,
    `Kode reset kata sandi *${appName}* kamu adalah: *${otpCode}*`,
    ``,
    `Masukkan kode ini di aplikasi untuk membuat kata sandi baru. Kode berlaku selama 10 menit.`,
    `Demi keamanan akun, jangan bagikan kode ini kepada siapa pun ya.`,
  ].join('\n');
}

export interface WautomationSendResult {
  ok: boolean;
  status: number;
  messageId?: string;
  timedOut?: boolean;
  error?: string;
}

export async function sendWautomationMessage(
  config: WautomationConfig,
  toWhatsApp: string,
  text: string
): Promise<WautomationSendResult> {
  const baseUrl = isSafePublicHttpsUrl(config.baseUrl || DEFAULT_WAUTOMATION_BASE_URL);
  const apiKey = config.apiKey.trim();
  const instanceId = config.instanceId.trim();

  if (!baseUrl) {
    return { ok: false, status: 400, error: 'Base URL Wautomation tidak valid (harus HTTPS publik).' };
  }
  if (!apiKey) {
    return { ok: false, status: 503, error: 'API Key Wautomation belum diatur oleh admin.' };
  }

  const endpoint = `${baseUrl}/api/v1/messages/send`;
  const payload: Record<string, string> = {
    to: toWhatsApp.replace(/\D/g, ''),
    text,
  };
  if (instanceId) {
    payload.instance_id = instanceId;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const errorObj =
        body.error && typeof body.error === 'object'
          ? (body.error as Record<string, unknown>)
          : null;
      const msg =
        (typeof body.error === 'string' && body.error) ||
        (errorObj && typeof errorObj.message === 'string' && errorObj.message) ||
        (typeof body.message === 'string' && body.message) ||
        `Wautomation merespons HTTP ${res.status}`;
      return { ok: false, status: res.status, error: msg };
    }

    const dataObj =
      body.data && typeof body.data === 'object'
        ? (body.data as Record<string, unknown>)
        : null;
    const messageId =
      typeof body.id === 'string'
        ? body.id
        : typeof body.message_id === 'string'
          ? body.message_id
          : dataObj && typeof dataObj.id === 'string'
            ? dataObj.id
            : undefined;

    return { ok: true, status: res.status, messageId };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        status: 504,
        timedOut: true,
        error: 'Koneksi ke server Wautomation timeout.',
      };
    }
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Gagal menghubungi server Wautomation.',
    };
  } finally {
    clearTimeout(timer);
  }
}
