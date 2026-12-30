// BinderPay SNAP-compatible payment gateway helper
// Pure Web Standard / Web Crypto API so it runs identically on Cloudflare Workers & Node.js 22+

import type { CoinPackage, PaymentMethodId, PaymentOrderStatus } from './types.ts';
import { sha256Hex } from './security.ts';

export interface BinderPayEnv {
  BINDERPAY_PARTNER_ID?: string;
  BINDERPAY_CLIENT_SECRET?: string;
  BINDERPAY_PRIVATE_KEY?: string;
  BINDERPAY_PUBLIC_KEY?: string;
  BINDERPAY_BASE_URL?: string;
  BINDERPAY_CALLBACK_URL?: string;
  BINDERPAY_ENV?: string;
  BINDERPAY_CHANNEL_ID?: string;
  BINDERPAY_CREATE_QRIS_PATH?: string;
  BINDERPAY_CREATE_VA_PATH?: string;
  BINDERPAY_STATUS_QRIS_PATH?: string;
  BINDERPAY_STATUS_VA_PATH?: string;
}

export type PaymentGatewayMode = 'binderpay' | 'sandbox-preview';

export interface CreateBinderPayResult {
  externalRef: string | null;
  qrString: string | null;
  vaNumber: string | null;
  vaBank: string | null;
  paymentUrl: string | null;
  expiresAt: string;
  rawStatus: PaymentOrderStatus;
}

export interface BinderPayWebhookEvent {
  partnerRef: string | null;
  externalRef: string | null;
  status: PaymentOrderStatus;
  amountIdr: number | null;
}

function normalizePem(raw: string | undefined): string {
  if (!raw) return '';
  return raw.replace(/\\n/g, '\n').trim();
}

export function isBinderPayConfigured(env: BinderPayEnv): boolean {
  return Boolean(
    env.BINDERPAY_PARTNER_ID?.trim() &&
      normalizePem(env.BINDERPAY_PRIVATE_KEY) &&
      normalizePem(env.BINDERPAY_PUBLIC_KEY) &&
      env.BINDERPAY_BASE_URL?.trim()
  );
}

export function getPaymentGatewayMode(env: BinderPayEnv): PaymentGatewayMode {
  return isBinderPayConfigured(env) ? 'binderpay' : 'sandbox-preview';
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN [A-Z0-9 ]+-----/g, '')
    .replace(/-----END [A-Z0-9 ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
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
  // WIB (UTC+07:00) ISO-8601 format expected by Indonesian SNAP gateways
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}T${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())}+07:00`;
}

async function signRsaSha256Base64(privateKeyPem: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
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

function getBaseUrl(env: BinderPayEnv): string {
  const raw = env.BINDERPAY_BASE_URL?.trim() || '';
  return raw.replace(/\/+$/, '');
}

function resolveChannelBank(method: PaymentMethodId): string {
  switch (method) {
    case 'va':
      return 'BCA';
    case 'gopay':
      return 'GOPAY';
    case 'dana':
      return 'DANA';
    case 'ovo':
      return 'OVO';
    default:
      return 'QRIS';
  }
}

function normalizeStatusValue(raw: unknown): PaymentOrderStatus {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (['PAID', 'SUCCESS', 'SETTLED', 'COMPLETED', '00'].includes(val)) return 'paid';
  if (['EXPIRED', 'TIMEOUT', 'CANCELLED', 'CANCELED', '05'].includes(val)) return 'expired';
  if (['FAILED', 'ERROR', 'REJECTED', '06'].includes(val)) return 'failed';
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

async function callBinderPayEndpoint(
  env: BinderPayEnv,
  relativePath: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const baseUrl = getBaseUrl(env);
  if (!baseUrl) {
    throw new Error('Konfigurasi BINDERPAY_BASE_URL belum diisi.');
  }
  const normalizedPath = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
  const bodyJson = JSON.stringify(payload);
  const bodyHash = (await sha256Hex(bodyJson)).toLowerCase();
  const timestamp = formatSnapTimestamp();
  const externalId = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
  const stringToSign = `POST:${normalizedPath}:${bodyHash}:${timestamp}`;
  const signature = await signRsaSha256Base64(normalizePem(env.BINDERPAY_PRIVATE_KEY), stringToSign);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-PARTNER-ID': env.BINDERPAY_PARTNER_ID!.trim(),
    'X-TIMESTAMP': timestamp,
    'X-EXTERNAL-ID': externalId,
    'X-SIGNATURE': signature,
    'CHANNEL-ID': env.BINDERPAY_CHANNEL_ID?.trim() || '95221',
  };

  if (env.BINDERPAY_CLIENT_SECRET?.trim()) {
    headers['X-CLIENT-KEY'] = env.BINDERPAY_PARTNER_ID!.trim();
  }

  const response = await fetch(`${baseUrl}${normalizedPath}`, {
    method: 'POST',
    headers,
    body: bodyJson,
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const errMsg =
      (typeof data.responseMessage === 'string' && data.responseMessage) ||
      (typeof data.message === 'string' && data.message) ||
      `BinderPay menolak permintaan (HTTP ${response.status}).`;
    throw new Error(errMsg);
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
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const isVa = params.paymentMethod === 'va';
  const amountValue = `${params.pkg.priceIdr}.00`;
  const effectiveCallback = params.callbackUrl || env.BINDERPAY_CALLBACK_URL?.trim() || undefined;

  if (isVa) {
    const path = env.BINDERPAY_CREATE_VA_PATH?.trim() || '/v1.0/transfer-va/create-va';
    const bank = resolveChannelBank(params.paymentMethod);
    const data = await callBinderPayEndpoint(env, path, {
      partnerReferenceNo: params.partnerRef,
      trxId: params.partnerRef,
      virtualAccountName: params.studentName.slice(0, 40),
      totalAmount: { value: amountValue, currency: 'IDR' },
      expiredDate: formatSnapTimestamp(new Date(Date.now() + 30 * 60 * 1000)),
      additionalInfo: {
        channel: bank,
        description: `Top-up ${params.pkg.name} (${params.pkg.coins} Koin)`,
        customerPhone: params.studentWhatsApp || undefined,
        callbackUrl: effectiveCallback,
      },
    });

    const vaData =
      data.virtualAccountData && typeof data.virtualAccountData === 'object'
        ? (data.virtualAccountData as Record<string, unknown>)
        : data;
    const vaNumber =
      (typeof vaData.virtualAccountNo === 'string' && vaData.virtualAccountNo.trim()) ||
      (typeof data.vaNumber === 'string' && data.vaNumber.trim()) ||
      null;
    const paymentUrl =
      (typeof data.paymentUrl === 'string' && data.paymentUrl) ||
      (typeof data.checkoutUrl === 'string' && data.checkoutUrl) ||
      null;
    const externalRef =
      (typeof vaData.trxId === 'string' && vaData.trxId) ||
      (typeof data.referenceNo === 'string' && data.referenceNo) ||
      params.partnerRef;

    return {
      externalRef,
      qrString: null,
      vaNumber,
      vaBank: bank,
      paymentUrl,
      expiresAt,
      rawStatus: 'pending',
    };
  }

  // QRIS & E-Wallet dynamic QR generation via SNAP QR MPM
  const path = env.BINDERPAY_CREATE_QRIS_PATH?.trim() || '/v1.0/qr/qr-mpm-generate';
  const data = await callBinderPayEndpoint(env, path, {
    partnerReferenceNo: params.partnerRef,
    amount: { value: amountValue, currency: 'IDR' },
    validityPeriod: formatSnapTimestamp(new Date(Date.now() + 30 * 60 * 1000)),
    additionalInfo: {
      channel: resolveChannelBank(params.paymentMethod),
      description: `Top-up ${params.pkg.name} (${params.pkg.coins} Koin)`,
      customerName: params.studentName.slice(0, 40),
      customerPhone: params.studentWhatsApp || undefined,
      callbackUrl: effectiveCallback,
    },
  });

  const qrString =
    (typeof data.qrContent === 'string' && data.qrContent.trim()) ||
    (typeof data.qrString === 'string' && data.qrString.trim()) ||
    (typeof data.qr_string === 'string' && data.qr_string.trim()) ||
    null;
  const paymentUrl =
    (typeof data.qrUrl === 'string' && data.qrUrl) ||
    (typeof data.paymentUrl === 'string' && data.paymentUrl) ||
    (typeof data.checkoutUrl === 'string' && data.checkoutUrl) ||
    (typeof data.redirectUrl === 'string' && data.redirectUrl) ||
    null;
  const externalRef =
    (typeof data.referenceNo === 'string' && data.referenceNo) ||
    (typeof data.trxId === 'string' && data.trxId) ||
    params.partnerRef;

  return {
    externalRef,
    qrString,
    vaNumber: null,
    vaBank: null,
    paymentUrl,
    expiresAt,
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
  }
): Promise<PaymentOrderStatus> {
  const isVa = params.paymentMethod === 'va';
  if (isVa) {
    const path = env.BINDERPAY_STATUS_VA_PATH?.trim() || '/v1.0/transfer-va/status';
    const data = await callBinderPayEndpoint(env, path, {
      virtualAccountNo: params.vaNumber || undefined,
      trxId: params.externalRef || params.partnerRef,
      partnerReferenceNo: params.partnerRef,
      additionalInfo: { channel: resolveChannelBank(params.paymentMethod) },
    });
    const statusRaw =
      data.latestTransactionStatus ??
      data.paymentStatus ??
      data.transactionStatusDesc ??
      data.status;
    return normalizeStatusValue(statusRaw);
  }

  const path = env.BINDERPAY_STATUS_QRIS_PATH?.trim() || '/v1.0/qr/qr-mpm-query';
  const data = await callBinderPayEndpoint(env, path, {
    originalPartnerReferenceNo: params.partnerRef,
    originalReferenceNo: params.externalRef || undefined,
    serviceCode: '47',
  });
  const statusRaw =
    data.latestTransactionStatus ??
    data.transactionStatusDesc ??
    data.paymentStatus ??
    data.status;
  return normalizeStatusValue(statusRaw);
}

/**
 * Verifies an incoming BinderPay webhook signature against BINDERPAY_PUBLIC_KEY
 * using raw body text bytes (never re-serialized JSON).
 */
export async function verifyBinderPayWebhookSignature(
  env: BinderPayEnv,
  params: {
    rawBody: string;
    signature: string | null;
    timestamp: string | null;
    requestPath: string;
  }
): Promise<boolean> {
  const pubKey = normalizePem(env.BINDERPAY_PUBLIC_KEY);
  if (!pubKey || !params.signature?.trim()) return false;

  const sig = params.signature.trim();

  // 1. Standard SNAP asymmetric webhook signature: POST:<path>:<lowercase sha256(body)>:<timestamp>
  if (params.timestamp?.trim()) {
    const bodyHash = (await sha256Hex(params.rawBody)).toLowerCase();
    const snapString = `POST:${params.requestPath}:${bodyHash}:${params.timestamp.trim()}`;
    if (await verifyRsaSha256Base64(pubKey, snapString, sig)) {
      return true;
    }
  }

  // 2. Fallback: direct RSA-SHA256 over raw body text
  return verifyRsaSha256Base64(pubKey, params.rawBody, sig);
}

export function parseBinderPayWebhookPayload(rawBody: string): BinderPayWebhookEvent | null {
  try {
    const data = JSON.parse(rawBody) as Record<string, unknown>;
    const partnerRef =
      (typeof data.originalPartnerReferenceNo === 'string' && data.originalPartnerReferenceNo) ||
      (typeof data.partnerReferenceNo === 'string' && data.partnerReferenceNo) ||
      (typeof data.trxId === 'string' && data.trxId) ||
      (typeof data.order_id === 'string' && data.order_id) ||
      null;
    const externalRef =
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
      partnerRef: partnerRef?.trim() || null,
      externalRef: externalRef?.trim() || null,
      status: normalizeStatusValue(statusRaw),
      amountIdr,
    };
  } catch {
    return null;
  }
}
