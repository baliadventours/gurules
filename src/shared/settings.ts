import {
  AD_REWARD_COINS,
  AD_REWARD_COOLDOWN_SECONDS,
  AD_REWARD_DAILY_CAP,
  AD_REWARD_WATCH_SECONDS,
  COIN_PACKAGES,
  SOLVE_COST_COINS,
  WELCOME_BONUS_COINS,
} from './coins.ts';
import type { BinderPayEnv } from './binderpay.ts';
import type { AdminSecretStatus, AppRuntimeSettings, CoinPackage } from './types.ts';
import {
  DEFAULT_WAUTOMATION_BASE_URL,
  isSafePublicHttpsUrl,
  type WautomationConfig,
} from './wautomation.ts';

export const ADMIN_COOKIE_NAME = 'pr_pintar_admin_session';

export const VA_CHANNEL_OPTIONS = [
  'BCA',
  'BRI',
  'BNI',
  'MANDIRI',
  'CIMB',
  'PERMATA',
  'BSI',
  'MUAMALAT',
  'SINARMAS',
  'BNC',
  'DANAMON',
  'MAYBANK',
  'INDOMARET',
  'ALFAMART',
  'FASTPAY',
] as const;

export interface StoredAppSettings extends Partial<AppRuntimeSettings> {
  binderpayPrivateKey?: string;
  binderpayPublicKey?: string;
  adPostbackSecret?: string;
  wautomationApiKey?: string;
}

export interface SettingsEnvSource extends BinderPayEnv {
  AD_REWARD_DIRECT_LINK?: string;
  AD_POSTBACK_SECRET?: string;
  AD_REWARD_WATCH_SECONDS?: string;
  WAUTOMATION_BASE_URL?: string;
  WAUTOMATION_INSTANCE_ID?: string;
  WAUTOMATION_API_KEY?: string;
}

export function isSafeHttpsUrlString(raw: unknown): string {
  return isSafePublicHttpsUrl(raw);
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function sanitizePackages(raw: unknown): CoinPackage[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return COIN_PACKAGES.map((p) => ({ ...p }));
  }
  const clean: CoinPackage[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < Math.min(raw.length, 8); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const idRaw = typeof item.id === 'string' ? item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : '';
    const id = idRaw && !seenIds.has(idRaw) ? idRaw : `pack_${i + 1}`;
    seenIds.add(id);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 48) : `Paket ${i + 1}`;
    const tagline = typeof item.tagline === 'string' ? item.tagline.trim().slice(0, 120) : '';
    const coins = clampInt(item.coins, 1, 50_000, 20);
    const priceIdr = clampInt(item.priceIdr, 1000, 50_000_000, 5000);
    const bonusLabel =
      typeof item.bonusLabel === 'string' && item.bonusLabel.trim()
        ? item.bonusLabel.trim().slice(0, 32)
        : undefined;
    const featured = Boolean(item.featured);
    clean.push({
      id,
      name: name || `Paket ${i + 1}`,
      tagline,
      coins,
      priceIdr,
      ...(bonusLabel ? { bonusLabel } : {}),
      ...(featured ? { featured: true } : {}),
    });
  }
  return clean.length > 0 ? clean : COIN_PACKAGES.map((p) => ({ ...p }));
}

export function resolveRuntimeSettings(
  env: SettingsEnvSource,
  stored?: StoredAppSettings | null
): AppRuntimeSettings {
  const s = stored ?? {};
  const envWatch = clampInt(env.AD_REWARD_WATCH_SECONDS, 5, 120, AD_REWARD_WATCH_SECONDS);
  const envBpMode: 'sandbox' | 'production' =
    (env.BINDERPAY_ENV || 'sandbox').trim().toLowerCase() === 'production'
      ? 'production'
      : 'sandbox';
  const storedBpMode =
    s.binderpayEnv === 'production' || s.binderpayEnv === 'sandbox' ? s.binderpayEnv : undefined;
  const vaCandidate = (
    s.binderpayVaChannel ||
    env.BINDERPAY_VA_CHANNEL ||
    env.BINDERPAY_CHANNEL_ID ||
    'BCA'
  )
    .trim()
    .toUpperCase();
  const binderpayVaChannel = (VA_CHANNEL_OPTIONS as readonly string[]).includes(vaCandidate)
    ? vaCandidate
    : 'BCA';

  const resolvedWaBase =
    (s.wautomationBaseUrl !== undefined
      ? isSafePublicHttpsUrl(s.wautomationBaseUrl)
      : isSafePublicHttpsUrl(env.WAUTOMATION_BASE_URL)) || DEFAULT_WAUTOMATION_BASE_URL;

  const resolvedWaInstance =
    s.wautomationInstanceId !== undefined
      ? String(s.wautomationInstanceId ?? '').trim().slice(0, 100)
      : (env.WAUTOMATION_INSTANCE_ID || '').trim().slice(0, 100);

  return {
    appName:
      typeof s.appName === 'string' && s.appName.trim()
        ? s.appName.trim().slice(0, 40)
        : 'Guru Les',
    welcomeBonusCoins: clampInt(s.welcomeBonusCoins, 0, 1000, WELCOME_BONUS_COINS),
    solveCostCoins: clampInt(s.solveCostCoins, 1, 100, SOLVE_COST_COINS),
    adRewardCoins: clampInt(s.adRewardCoins, 1, 20, AD_REWARD_COINS),
    adRewardDailyCap: clampInt(s.adRewardDailyCap, 0, 100, AD_REWARD_DAILY_CAP),
    adRewardCooldownSeconds: clampInt(s.adRewardCooldownSeconds, 0, 3600, AD_REWARD_COOLDOWN_SECONDS),
    adRewardWatchSeconds: clampInt(s.adRewardWatchSeconds, 5, 120, envWatch),
    adRewardDirectLink:
      s.adRewardDirectLink !== undefined
        ? isSafeHttpsUrlString(s.adRewardDirectLink)
        : isSafeHttpsUrlString(env.AD_REWARD_DIRECT_LINK),
    binderpayEnv: storedBpMode ?? envBpMode,
    binderpayPartnerId:
      typeof s.binderpayPartnerId === 'string' && s.binderpayPartnerId.trim()
        ? s.binderpayPartnerId.trim().slice(0, 80)
        : (env.BINDERPAY_PARTNER_ID || '').trim(),
    binderpayVaChannel,
    binderpayBaseUrl:
      s.binderpayBaseUrl !== undefined
        ? isSafeHttpsUrlString(s.binderpayBaseUrl)
        : isSafeHttpsUrlString(env.BINDERPAY_BASE_URL),
    binderpayCallbackUrl:
      s.binderpayCallbackUrl !== undefined
        ? isSafeHttpsUrlString(s.binderpayCallbackUrl)
        : isSafeHttpsUrlString(env.BINDERPAY_CALLBACK_URL),
    wautomationBaseUrl: resolvedWaBase,
    wautomationInstanceId: resolvedWaInstance,
    packages: sanitizePackages(s.packages),
  };
}

export function buildEffectiveBinderPayEnv(
  env: SettingsEnvSource,
  stored?: StoredAppSettings | null
): BinderPayEnv {
  const effective = resolveRuntimeSettings(env, stored);
  const s = stored ?? {};
  return {
    ...env,
    BINDERPAY_ENV: effective.binderpayEnv,
    BINDERPAY_PARTNER_ID: effective.binderpayPartnerId || env.BINDERPAY_PARTNER_ID || '',
    BINDERPAY_VA_CHANNEL: effective.binderpayVaChannel,
    BINDERPAY_BASE_URL: effective.binderpayBaseUrl || env.BINDERPAY_BASE_URL || '',
    BINDERPAY_CALLBACK_URL: effective.binderpayCallbackUrl || env.BINDERPAY_CALLBACK_URL || '',
    // Environment variables take precedence when set; otherwise fall back to DB-stored key
    BINDERPAY_PRIVATE_KEY: env.BINDERPAY_PRIVATE_KEY?.trim() || s.binderpayPrivateKey?.trim() || '',
    BINDERPAY_PUBLIC_KEY: env.BINDERPAY_PUBLIC_KEY?.trim() || s.binderpayPublicKey?.trim() || '',
  };
}

export function getEffectiveWautomationConfig(
  env: SettingsEnvSource,
  stored?: StoredAppSettings | null
): WautomationConfig {
  const effective = resolveRuntimeSettings(env, stored);
  const s = stored ?? {};
  return {
    baseUrl: effective.wautomationBaseUrl || DEFAULT_WAUTOMATION_BASE_URL,
    instanceId: effective.wautomationInstanceId || '',
    apiKey: env.WAUTOMATION_API_KEY?.trim() || s.wautomationApiKey?.trim() || '',
  };
}

export function getEffectiveAdPostbackSecret(
  env: SettingsEnvSource,
  stored?: StoredAppSettings | null
): string {
  return env.AD_POSTBACK_SECRET?.trim() || stored?.adPostbackSecret?.trim() || '';
}

export function computeAdminSecretStatus(
  env: SettingsEnvSource,
  stored?: StoredAppSettings | null
): AdminSecretStatus {
  const envPriv = Boolean(env.BINDERPAY_PRIVATE_KEY?.trim());
  const dbPriv = Boolean(stored?.binderpayPrivateKey?.trim());
  const envPub = Boolean(env.BINDERPAY_PUBLIC_KEY?.trim());
  const dbPub = Boolean(stored?.binderpayPublicKey?.trim());
  const envAd = Boolean(env.AD_POSTBACK_SECRET?.trim());
  const dbAd = Boolean(stored?.adPostbackSecret?.trim());
  const envWa = Boolean(env.WAUTOMATION_API_KEY?.trim());
  const dbWa = Boolean(stored?.wautomationApiKey?.trim());

  return {
    hasBinderpayPrivateKey: envPriv || dbPriv,
    binderpayPrivateKeySource: envPriv ? 'env' : dbPriv ? 'db' : 'none',
    hasBinderpayPublicKey: envPub || dbPub,
    binderpayPublicKeySource: envPub ? 'env' : dbPub ? 'db' : 'none',
    hasAdPostbackSecret: envAd || dbAd,
    adPostbackSecretSource: envAd ? 'env' : dbAd ? 'db' : 'none',
    hasWautomationApiKey: envWa || dbWa,
    wautomationApiKeySource: envWa ? 'env' : dbWa ? 'db' : 'none',
  };
}

export function extractAdminToken(requestHeaders: {
  authorization?: string | null;
  cookie?: string | null;
}): string | null {
  const auth = requestHeaders.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (/^[a-f0-9]{64}$/.test(token)) return token;
  }
  const cookieHeader = requestHeaders.cookie ?? '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== ADMIN_COOKIE_NAME) continue;
    const val = part.slice(idx + 1).trim();
    try {
      const decoded = decodeURIComponent(val);
      if (/^[a-f0-9]{64}$/.test(decoded)) return decoded;
    } catch {
      if (/^[a-f0-9]{64}$/.test(val)) return val;
    }
  }
  return null;
}

export function buildAdminSessionCookie(token: string, isHttps: boolean): string {
  const maxAge = 60 * 60 * 24 * 7; // 7 days
  if (isHttps) {
    return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`;
  }
  return `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

export function buildClearAdminCookie(isHttps: boolean): string {
  if (isHttps) {
    return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  }
  return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
