// BinderPay SNAP-compatible payment gateway helper
// Aligned with official BinderPay docs: https://binderpay.id/docs
// Pure Web Standard / Web Crypto API so it runs identically on Cloudflare Workers & Node.js 22+

import type { CoinPackage, PaymentMethodId, PaymentOrderStatus } from './types.ts';
import { sha256Hex, timingSafeEqualBytes } from './security.ts';

export interface BinderPayEnv {
  BINDERPAY_PARTNER_ID?: string;
  BINDERPAY_CLIENT_SECRET?: string;
  BINDERPAY_PRIVATE_KEY?: string;
  BINDERPAY_PUBLIC_KEY?: string;
  BINDERPAY_BASE_URL?: string;
  BINDERPAY_CALLBACK_URL?: string;
  BINDERPAY_ENV?: string;
  BINDERPAY_CHANNEL_ID?: string;
  BINDERPAY_VA_CHANNEL?: string;
  BINDERPAY_CREATE_QRIS_PATH?: string;
  BINDERPAY_CREATE_VA_PATH?: string;
  BINDERPAY_STATUS_QRIS_PATH?: string;
  BINDERPAY_STATUS_VA_PATH?: string;
  BINDERPAY_CANCEL_QRIS_PATH?: string;
}

export type PaymentGatewayMode = 'binderpay' | 'sandbox-preview';

export interface CreateBinderPayResult {
  /** BinderPay additionalInfo.contractId (required for QRIS Service 51 query / Service 77 cancel & VA Service 26 status) */
  externalRef: string | null;
  qrString: string | null;
  vaNumber: string | null;
  vaBank: string | null;
  paymentUrl: string | null;
  expiresAt: string;
  rawStatus: PaymentOrderStatus;
}

export interface BinderPayWebhookEvent {
  type: 'qris' | 'va';
  partnerRef: string | null;
  externalRef: string | null;
  contractId: string | null;
  status: PaymentOrderStatus;
  amountIdr: number | null;
}

const DEFAULT_SANDBOX_BASE_URL = 'https://api-sandbox.binderpay.id';
const DEFAULT_PRODUCTION_BASE_URL = 'https://api.binderpay.id';
const WEBHOOK_MAX_AGE_MS = 5 * 60 * 1000; // ±5 minutes replay window per BinderPay docs

const ALLOWED_VA_CHANNELS = new Set([
  'PERMATA',
  'BRI',
  'MANDIRI',
  'CIMB',
  'BNI',
  'BCA',
  'MUAMALAT',
  'BSI',
  'SINARMAS',
  'BNC',
  'DANAMON',
  'MAYBANK',
  'INDOMARET',
  'ALFAMART',
  'FASTPAY',
]);

function normalizePem(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/\\n/g, '\n').trim();
}

export function isBinderPayProduction(env: BinderPayEnv): boolean {
  return (env.BINDERPAY_ENV || 'sandbox').trim().toLowerCase() === 'production';
}

export function getBinderPayBaseUrl(env: BinderPayEnv): string {
  const override = env.BINDERPAY_BASE_URL?.trim();
  if (override) {
    try {
      const parsed = new URL(override);
      if (parsed.protocol === 'https:') {
        return override.replace(/\/+$/, '');
      }
    } catch {
      // Fall through to official default base URL
    }
  }
  return isBinderPayProduction(env) ? DEFAULT_PRODUCTION_BASE_URL : DEFAULT_SANDBOX_BASE_URL;
}

/**
 * Creating & querying BinderPay orders only requires Partner ID + Merchant RSA Private Key.
 * Base URL defaults automatically to https://api-sandbox.binderpay.id or https://api.binderpay.id.
 */
export function isBinderPayConfigured(env: BinderPayEnv): boolean {
  return Boolean(
    env.BINDERPAY_PARTNER_ID?.trim() && normalizePem(env.BINDERPAY_PRIVATE_KEY)
  );
}

/**
 * Verifying incoming BinderPay callbacks requires BinderPay's Public Key (PEM).
 */
export function isBinderPayWebhookConfigured(env: BinderPayEnv): boolean {
  return Boolean(isBinderPayConfigured(env) && normalizePem(env.BINDERPAY_PUBLIC_KEY));
}

export function getPaymentGatewayMode(env: BinderPayEnv): PaymentGatewayMode {
  return isBinderPayConfigured(env) ? 'binderpay' : 'sandbox-preview';
}

function encodeDerLength(len: number): Uint8Array {
  if (len < 0x80) return new Uint8Array([len]);
  const bytes: number[] = [];
  let rem = len;
  while (rem > 0) {
    bytes.unshift(rem & 0xff);
    rem >>= 8;
  }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

/**
 * Wraps an OpenSSL PKCS#1 RSAPrivateKey DER buffer into a PKCS#8 PrivateKeyInfo DER buffer
 * so Web Crypto API (crypto.subtle.importKey('pkcs8', ...)) accepts both
 * -----BEGIN PRIVATE KEY----- and -----BEGIN RSA PRIVATE KEY----- PEM keys.
 */
function wrapPkcs1InPkcs8(pkcs1Der: Uint8Array): ArrayBuffer {
  const version = new Uint8Array([0x02, 0x01, 0x00]); // INTEGER 0
  // SEQUENCE { OID 1.2.840.113549.1.1.1 (rsaEncryption), NULL }
  const algorithmId = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
  ]);
  const privateKeyOctet = concatBytes(
    new Uint8Array([0x04]),
    encodeDerLength(pkcs1Der.length),
    pkcs1Der
  );
  const inner = concatBytes(version, algorithmId, privateKeyOctet);
  const pkcs8 = concatBytes(new Uint8Array([0x30]), encodeDerLength(inner.length), inner);
  return toArrayBuffer(pkcs8);
}

function pemToUint8Array(pem: string): Uint8Array {
  const clean = pem
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, '')
    .replace(/-----END [A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pemToPrivateKeyPkcs8Buffer(pem: string): ArrayBuffer {
  const rawBytes = pemToUint8Array(pem);
  if (/-----BEGIN RSA PRIVATE KEY-----/i.test(pem)) {
    return wrapPkcs1InPkcs8(rawBytes);
  }
  return toArrayBuffer(rawBytes);
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  return toArrayBuffer(pemToUint8Array(pem));
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array | null {
  try {
    const clean = b64.trim().replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function formatSnapTimestamp(date = new Date()): string {
  // WIB (UTC+07:00) ISO-8601 format required by BinderPay SNAP API
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}T${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())}+07:00`;
}

function generateExternalId(): string {
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  const suffix = String(rand[0] % 1_000_000).padStart(6, '0');
  return `${Date.now()}${suffix}`;
}

async function signRsaSha256Base64(privateKeyPem: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPrivateKeyPkcs8Buffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(message)
  );
  return arrayBufferToBase64(sig);
}

async function verifyRsaSha256Base64(
  publicKeyPem: string,
  message: string,
  signatureBase64: string
): Promise<boolean> {
  const sigBytes = base64ToUint8Array(signatureBase64);
  if (!sigBytes) return false;
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      pemToArrayBuffer(publicKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      new Uint8Array(sigBytes),
      new TextEncoder().encode(message)
    );
  } catch {
    return false;
  }
}

function resolveVaChannel(env: BinderPayEnv, override?: string | null): string {
  const candidates = [
    override?.trim().toUpperCase(),
    env.BINDERPAY_VA_CHANNEL?.trim().toUpperCase(),
    env.BINDERPAY_CHANNEL_ID?.trim().toUpperCase(),
  ];
  for (const c of candidates) {
    if (c && ALLOWED_VA_CHANNELS.has(c)) return c;
  }
  return 'BCA';
}

function sanitizeVaName(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9 _-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned.length >= 5 ? cleaned : `Guru Les ${cleaned || 'Siswa'}`.trim();
  return base.slice(0, 24).trim();
}

function sanitizePartnerRef(ref: string): string {
  const cleaned = ref.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 50);
  return cleaned.length >= 5 ? cleaned : `GL-${Date.now()}`;
}

function normalizeStatusValue(raw: unknown): PaymentOrderStatus {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (['00', 'PAID', 'SUCCESS', 'SUCCESSFUL', 'SETTLED', 'COMPLETED'].includes(val)) return 'paid';
  if (['04', '05', 'EXPIRED', 'TIMEOUT', 'CANCELLED', 'CANCELED', 'REFUNDED'].includes(val)) return 'expired';
  if (['06', 'FAILED', 'ERROR', 'REJECTED'].includes(val)) return 'failed';
  // 01 = Initiated, 02 = Paying, 03 = Pending, 07 = Not found
  return 'pending';
}

function parseAmountValue(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string') {
    const num = Number(raw.replace(/[^\d.]/g, ''));
    if (Number.isFinite(num) && num > 0) return Math.round(num);
  }
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return parseAmountValue((raw as { value?: unknown }).value);
  }
  return null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

async function callBinderPayEndpoint(
  env: BinderPayEnv,
  relativePath: string,
  channelId: string,
  payload: Record<string, unknown>,
  httpMethod: 'POST' | 'DELETE' = 'POST'
): Promise<Record<string, unknown>> {
  const baseUrl = getBinderPayBaseUrl(env);
  const normalizedPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  // Minified JSON without escaped slashes per BinderPay signature docs
  const bodyJson = JSON.stringify(payload);
  const bodyHash = (await sha256Hex(bodyJson)).toLowerCase();
  const timestamp = formatSnapTimestamp();
  const externalId = generateExternalId();
  const stringToSign = `${httpMethod}:${normalizedPath}:${bodyHash}:${timestamp}`;
  const signature = await signRsaSha256Base64(normalizePem(env.BINDERPAY_PRIVATE_KEY), stringToSign);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-PARTNER-ID': env.BINDERPAY_PARTNER_ID!.trim(),
    'X-TIMESTAMP': timestamp,
    'X-EXTERNAL-ID': externalId,
    'X-SIGNATURE': signature,
    'CHANNEL-ID': channelId,
  };

  const response = await fetch(`${baseUrl}${normalizedPath}`, {
    method: httpMethod,
    headers,
    body: bodyJson,
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const responseCode = typeof data.responseCode === 'string' ? data.responseCode.trim() : '';

  if (!response.ok || (responseCode && !responseCode.startsWith('200'))) {
    const errMsg =
      (typeof data.responseMessage === 'string' && data.responseMessage) ||
      (typeof data.message === 'string' && data.message) ||
      `BinderPay menolak permintaan (HTTP ${response.status}).`;
    throw new Error(responseCode ? `${errMsg} (${responseCode})` : errMsg);
  }
  return data;
}

export async function createBinderPayPayment(
  env: BinderPayEnv,
  params: {
    partnerRef: string;
    pkg: CoinPackage;
    paymentMethod: PaymentMethodId;
    studentName: string;
    studentWhatsApp?: string | null;
    callbackUrl?: string;
  }
): Promise<CreateBinderPayResult> {
  const safePartnerRef = sanitizePartnerRef(params.partnerRef);
  const expiresDate = new Date(Date.now() + 30 * 60 * 1000);
  const expiresIsoFallback = expiresDate.toISOString();
  const expiresSnap = formatSnapTimestamp(expiresDate);
  const isVa = params.paymentMethod === 'va';
  const amountValue = `${params.pkg.priceIdr}.00`;

  if (isVa) {
    // Create VA — Service 27: POST /v1.0/transfer-va/create-va
    const path = env.BINDERPAY_CREATE_VA_PATH?.trim() || '/v1.0/transfer-va/create-va';
    const bank = resolveVaChannel(env);
    const data = await callBinderPayEndpoint(env, path, bank, {
      virtualAccountName: sanitizeVaName(params.studentName),
      trxId: safePartnerRef,
      totalAmount: { value: amountValue, currency: 'IDR' },
      virtualAccountTrxType: 'C',
      expiredDate: expiresSnap,
      additionalInfo: {
        channel: bank,
      },
    });

    const vaData = asRecord(data.virtualAccountData) ?? data;
    const vaAddInfo = asRecord(vaData.additionalInfo) ?? asRecord(data.additionalInfo);
    const vaNumber =
      (typeof vaData.virtualAccountNo === 'string' && vaData.virtualAccountNo.trim()) ||
      (typeof data.vaNumber === 'string' && data.vaNumber.trim()) ||
      null;
    const contractId =
      (typeof vaAddInfo?.contractId === 'string' && vaAddInfo.contractId.trim()) ||
      (typeof data.referenceNo === 'string' && data.referenceNo.trim()) ||
      safePartnerRef;
    const expiredAt =
      (typeof vaData.expiredDate === 'string' && vaData.expiredDate.trim()) ||
      expiresIsoFallback;

    return {
      externalRef: contractId,
      qrString: null,
      vaNumber,
      vaBank: (typeof vaAddInfo?.channel === 'string' && vaAddInfo.channel.trim()) || bank,
      paymentUrl: null,
      expiresAt: expiredAt,
      rawStatus: 'pending',
    };
  }

  // Generate QRIS MPM — Service 47: POST /v1.0/qr/qr-mpm-generate
  // Used for QRIS as well as GoPay/DANA/OVO (universal Indonesian QRIS MPM)
  const path = env.BINDERPAY_CREATE_QRIS_PATH?.trim() || '/v1.0/qr/qr-mpm-generate';
  const description = `Guru Les - ${params.pkg.name} (${params.pkg.coins} Koin)`.slice(0, 255);
  const data = await callBinderPayEndpoint(env, path, 'QRIS', {
    partnerReferenceNo: safePartnerRef,
    amount: { value: amountValue, currency: 'IDR' },
    validityPeriod: expiresSnap,
    additionalInfo: {
      isStatic: false,
      description,
    },
  });

  const addInfo = asRecord(data.additionalInfo);
  const qrString =
    (typeof data.qrContent === 'string' && data.qrContent.trim()) ||
    (typeof data.qrString === 'string' && data.qrString.trim()) ||
    (typeof data.qr_string === 'string' && data.qr_string.trim()) ||
    null;
  const paymentUrl =
    (typeof data.qrUrl === 'string' && data.qrUrl.trim()) ||
    (typeof data.paymentUrl === 'string' && data.paymentUrl.trim()) ||
    null;
  const contractId =
    (typeof addInfo?.contractId === 'string' && addInfo.contractId.trim()) ||
    (typeof data.referenceNo === 'string' && data.referenceNo.trim()) ||
    safePartnerRef;
  const expiredAt =
    (typeof addInfo?.expiredAt === 'string' && addInfo.expiredAt.trim()) ||
    expiresIsoFallback;

  return {
    externalRef: contractId,
    qrString,
    vaNumber: null,
    vaBank: null,
    paymentUrl,
    expiresAt: expiredAt,
    rawStatus: 'pending',
  };
}

export async function checkBinderPayStatus(
  env: BinderPayEnv,
  params: {
    partnerRef: string;
    externalRef?: string | null;
    paymentMethod: PaymentMethodId;
    vaNumber?: string | null;
    vaBank?: string | null;
  }
): Promise<PaymentOrderStatus> {
  const isVa = params.paymentMethod === 'va';
  if (isVa) {
    // Inquiry Status VA — Service 26: POST /v1.0/transfer-va/status
    const path = env.BINDERPAY_STATUS_VA_PATH?.trim() || '/v1.0/transfer-va/status';
    const bank = resolveVaChannel(env, params.vaBank);
    const data = await callBinderPayEndpoint(env, path, bank, {
      virtualAccountNo: params.vaNumber || undefined,
      trxId: params.partnerRef,
      additionalInfo: {
        contractId: params.externalRef || params.partnerRef,
        channel: bank,
      },
    });
    // 2002601 = "Success, No Payment Found" -> still pending
    if (data.responseCode === '2002601') {
      return 'pending';
    }
    const vaData = asRecord(data.virtualAccountData);
    const statusRaw =
      vaData?.paymentFlagStatus ??
      data.latestTransactionStatus ??
      data.paymentStatus ??
      data.transactionStatusDesc ??
      data.status;
    return normalizeStatusValue(statusRaw);
  }

  // Query QRIS — Service 51: POST /v1.0/qr/qr-mpm-query
  const path = env.BINDERPAY_STATUS_QRIS_PATH?.trim() || '/v1.0/qr/qr-mpm-query';
  const data = await callBinderPayEndpoint(env, path, 'QRIS', {
    originalPartnerReferenceNo: params.partnerRef,
    serviceCode: '47',
    additionalInfo: {
      contractId: params.externalRef || params.partnerRef,
    },
  });
  const statusRaw =
    data.latestTransactionStatus ??
    data.transactionStatusDesc ??
    data.paymentStatus ??
    data.status;
  return normalizeStatusValue(statusRaw);
}

/**
 * Cancel QRIS — Service 77: POST /v1.0/qr/qr-mpm-cancel
 */
export async function cancelBinderPayQris(
  env: BinderPayEnv,
  params: {
    partnerRef: string;
    contractId?: string | null;
    reason?: string;
  }
): Promise<boolean> {
  if (!isBinderPayConfigured(env) || !params.contractId) return false;
  const path = env.BINDERPAY_CANCEL_QRIS_PATH?.trim() || '/v1.0/qr/qr-mpm-cancel';
  await callBinderPayEndpoint(env, path, 'QRIS', {
    originalPartnerReferenceNo: params.partnerRef,
    reason: (params.reason || 'Cancel by merchant').slice(0, 100),
    additionalInfo: {
      contractId: params.contractId,
    },
  });
  return true;
}

/**
 * Verifies an incoming BinderPay webhook signature against BINDERPAY_PUBLIC_KEY
 * using raw body text bytes (never re-serialized JSON), following:
 * https://binderpay.id/docs#signature-callback
 *
 * 1. Validates X-TIMESTAMP within ±5 minutes (replay protection)
 * 2. Validates X-PARTNER-ID if present
 * 3. Verifies RSA-SHA256 over POST:{snapEndpointPath}:{lowercaseSha256(rawBody)}:{timestamp}
 *    using official SNAP paths (/v1.0/qr/qr-mpm-notify or /v1.0/transfer-va/payment)
 */
export async function verifyBinderPayWebhookSignature(
  env: BinderPayEnv,
  params: {
    rawBody: string;
    signature: string | null;
    timestamp: string | null;
    partnerIdHeader?: string | null;
    requestPath: string;
  }
): Promise<boolean> {
  const pubKey = normalizePem(env.BINDERPAY_PUBLIC_KEY);
  const sig = params.signature?.trim();
  const ts = params.timestamp?.trim();
  if (!pubKey || !sig || !ts) return false;

  // 1. Replay protection: X-TIMESTAMP must be within ±5 minutes
  const parsedTs = Date.parse(ts);
  if (!Number.isFinite(parsedTs) || Math.abs(Date.now() - parsedTs) > WEBHOOK_MAX_AGE_MS) {
    return false;
  }

  // 2. Partner ID check when header is provided
  const expectedPartner = env.BINDERPAY_PARTNER_ID?.trim();
  const incomingPartner = params.partnerIdHeader?.trim();
  if (expectedPartner && incomingPartner) {
    const enc = new TextEncoder();
    if (!timingSafeEqualBytes(enc.encode(incomingPartner), enc.encode(expectedPartner))) {
      return false;
    }
  }

  // 3. Hash exact raw body bytes (lowercase hex SHA-256)
  const bodyHash = (await sha256Hex(params.rawBody)).toLowerCase();

  // Official BinderPay SNAP callback endpoint paths per #signature-callback docs
  const candidatePaths = ['/v1.0/qr/qr-mpm-notify', '/v1.0/transfer-va/payment'];
  if (params.requestPath && !candidatePaths.includes(params.requestPath)) {
    candidatePaths.push(params.requestPath);
  }

  for (const endpointPath of candidatePaths) {
    const snapString = `POST:${endpointPath}:${bodyHash}:${ts}`;
    if (await verifyRsaSha256Base64(pubKey, snapString, sig)) {
      return true;
    }
  }

  return false;
}

export function parseBinderPayWebhookPayload(rawBody: string): BinderPayWebhookEvent | null {
  try {
    const data = JSON.parse(rawBody) as Record<string, unknown>;
    const addInfo = asRecord(data.additionalInfo);
    const contractId =
      typeof addInfo?.contractId === 'string' && addInfo.contractId.trim()
        ? addInfo.contractId.trim()
        : null;

    // Auto-detect VA vs QRIS callback per BinderPay SDK docs:
    // QRIS has originalPartnerReferenceNo / latestTransactionStatus
    // VA has trxId + paidAmount / virtualAccountNo
    const isQris =
      typeof data.originalPartnerReferenceNo === 'string' ||
      typeof data.latestTransactionStatus === 'string' ||
      (typeof addInfo?.channel === 'string' && addInfo.channel.toUpperCase() === 'QRIS');

    if (isQris) {
      const partnerRef =
        (typeof data.originalPartnerReferenceNo === 'string' && data.originalPartnerReferenceNo) ||
        (typeof data.partnerReferenceNo === 'string' && data.partnerReferenceNo) ||
        null;
      const externalRef =
        contractId ||
        (typeof data.originalReferenceNo === 'string' && data.originalReferenceNo) ||
        (typeof data.referenceNo === 'string' && data.referenceNo) ||
        null;
      const statusRaw =
        data.latestTransactionStatus ??
        data.transactionStatusDesc ??
        data.paymentStatus ??
        data.status;
      const amountIdr =
        parseAmountValue(data.amount) ??
        parseAmountValue(data.paidAmount) ??
        parseAmountValue(data.totalAmount);

      return {
        type: 'qris',
        partnerRef: partnerRef?.trim() || null,
        externalRef: externalRef?.trim() || null,
        contractId,
        status: normalizeStatusValue(statusRaw),
        amountIdr,
      };
    }

    // Virtual Account callback (#va-callback) — payment notification carries paidAmount & trxId (no status field)
    const partnerRef =
      (typeof data.trxId === 'string' && data.trxId) ||
      (typeof data.partnerReferenceNo === 'string' && data.partnerReferenceNo) ||
      (typeof data.order_id === 'string' && data.order_id) ||
      null;
    const externalRef =
      contractId ||
      (typeof data.referenceNo === 'string' && data.referenceNo) ||
      (typeof data.referenceNo === 'number' && String(data.referenceNo)) ||
      null;
    const amountIdr =
      parseAmountValue(data.paidAmount) ??
      parseAmountValue(data.totalAmount) ??
      parseAmountValue(data.amount);
    const explicitStatus =
      data.paymentFlagStatus ?? data.latestTransactionStatus ?? data.paymentStatus ?? data.status;
    // In BinderPay VA callback, receipt of a signed payment notification with paidAmount means paid
    const status: PaymentOrderStatus =
      explicitStatus !== undefined
        ? normalizeStatusValue(explicitStatus)
        : amountIdr !== null
          ? 'paid'
          : 'pending';

    return {
      type: 'va',
      partnerRef: partnerRef?.trim() || null,
      externalRef: externalRef?.trim() || null,
      contractId,
      status,
      amountIdr,
    };
  } catch {
    return null;
  }
}

export function buildBinderPayWebhookAck(type: 'qris' | 'va'): {
  responseCode: string;
  responseMessage: string;
} {
  if (type === 'qris') {
    return { responseCode: '2005200', responseMessage: 'success' };
  }
  return { responseCode: '2002500', responseMessage: 'Successful' };
}
