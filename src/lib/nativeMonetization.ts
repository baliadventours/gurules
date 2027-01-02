import { getMobilePlatform, isNativeMobileApp } from './mobile.ts';

// Official Google public AdMob test IDs (safe for development & emulator testing ONLY).
// Replace with your real AdMob rewarded ad unit IDs via VITE_ADMOB_REWARDED_ID_* before Play Store release.
const GOOGLE_TEST_REWARDED_ANDROID = 'ca-app-pub-3940256099942544/5224354917';
const GOOGLE_TEST_REWARDED_IOS = 'ca-app-pub-3940256099942544/1712485313';

let admobInitialized = false;
let revenueCatConfiguredForKey: string | null = null;

export function getNativeRevenueCatApiKey(): string {
  const platform = getMobilePlatform();
  if (platform === 'android') {
    return (import.meta.env.VITE_REVENUECAT_ANDROID_KEY as string | undefined)?.trim() || '';
  }
  if (platform === 'ios') {
    return (import.meta.env.VITE_REVENUECAT_IOS_KEY as string | undefined)?.trim() || '';
  }
  return '';
}

export function isNativeBillingConfigured(): boolean {
  return isNativeMobileApp() && getNativeRevenueCatApiKey().length > 0;
}

export function getNativeAdMobRewardedConfig(): { adId: string; isTesting: boolean } {
  const platform = getMobilePlatform();
  const explicitTesting =
    String(import.meta.env.VITE_ADMOB_TESTING ?? '').trim().toLowerCase() === 'true';

  if (platform === 'ios') {
    const iosId =
      (import.meta.env.VITE_ADMOB_REWARDED_ID_IOS as string | undefined)?.trim() || '';
    return {
      adId: iosId || GOOGLE_TEST_REWARDED_IOS,
      isTesting: explicitTesting || !iosId,
    };
  }

  const androidId =
    (import.meta.env.VITE_ADMOB_REWARDED_ID_ANDROID as string | undefined)?.trim() || '';
  return {
    adId: androidId || GOOGLE_TEST_REWARDED_ANDROID,
    isTesting: explicitTesting || !androidId,
  };
}

/**
 * Configures RevenueCat for the signed-in student ID so store webhooks
 * credit coins to the exact same D1 account used on the web app.
 */
export async function ensureNativeBillingReady(studentId: string): Promise<void> {
  if (!isNativeMobileApp()) return;
  const apiKey = getNativeRevenueCatApiKey();
  if (!apiKey) {
    throw new Error(
      'Pembelian Google Play belum dikonfigurasi pada build ini. Hubungi admin aplikasi ya.'
    );
  }

  const { Purchases } = await import('@revenuecat/purchases-capacitor');
  if (revenueCatConfiguredForKey !== apiKey) {
    await Purchases.configure({ apiKey, appUserID: studentId });
    revenueCatConfiguredForKey = apiKey;
    return;
  }

  try {
    const current = await Purchases.getAppUserID();
    if (current.appUserID !== studentId) {
      await Purchases.logIn({ appUserID: studentId });
    }
  } catch {
    await Purchases.logIn({ appUserID: studentId });
  }
}

export interface NativePurchaseResult {
  purchased: boolean;
  cancelled?: boolean;
  productIdentifier?: string;
}

/**
 * Triggers a native Google Play Billing (or Apple IAP) purchase via RevenueCat.
 * Coins are credited authoritatively by the server-side RevenueCat webhook.
 */
export async function purchaseNativeCoinPackage(
  studentId: string,
  packageId: string
): Promise<NativePurchaseResult> {
  await ensureNativeBillingReady(studentId);
  const { Purchases, PRODUCT_CATEGORY } = await import('@revenuecat/purchases-capacitor');

  try {
    // 1. Try matching inside the default RevenueCat Offering first
    const offerings = await Purchases.getOfferings();
    const available = offerings.current?.availablePackages ?? [];
    const matchedOfferPkg = available.find((p) => {
      const pid = p.product.identifier.split(':')[0];
      return p.identifier === packageId || pid === packageId;
    });

    if (matchedOfferPkg) {
      const res = await Purchases.purchasePackage({ aPackage: matchedOfferPkg });
      return { purchased: true, productIdentifier: res.productIdentifier };
    }

    // 2. Fallback: fetch the consumable product directly by product ID
    const { products } = await Purchases.getProducts({
      productIdentifiers: [packageId],
      type: PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    });
    if (!products || products.length === 0) {
      throw new Error(
        `Produk "${packageId}" belum ditemukan di Google Play Console / RevenueCat.`
      );
    }

    const res = await Purchases.purchaseStoreProduct({ product: products[0] });
    return { purchased: true, productIdentifier: res.productIdentifier };
  } catch (err) {
    const maybeErr = err as { userCancelled?: boolean; code?: string | number; message?: string };
    if (
      maybeErr?.userCancelled === true ||
      String(maybeErr?.code) === '1' ||
      (typeof maybeErr?.message === 'string' &&
        maybeErr.message.toLowerCase().includes('cancel'))
    ) {
      return { purchased: false, cancelled: true };
    }
    throw new Error(
      typeof maybeErr?.message === 'string' && maybeErr.message.trim().length > 0
        ? maybeErr.message
        : 'Pembelian via Google Play gagal diproses. Coba lagi sebentar ya.'
    );
  }
}

let admobInitPromise: Promise<void> | null = null;
let preloadedAdKey: string | null = null;
let preloadPromise: Promise<void> | null = null;

async function ensureAdMobInitialized(isTesting: boolean): Promise<void> {
  if (admobInitialized) return;
  if (!admobInitPromise) {
    admobInitPromise = (async () => {
      const { AdMob, MaxAdContentRating } = await import('@capacitor-community/admob');
      await AdMob.initialize({
        initializeForTesting: isTesting,
        maxAdContentRating: MaxAdContentRating.General,
        tagForUnderAgeOfConsent: true,
      });
      admobInitialized = true;
    })().finally(() => {
      admobInitPromise = null;
    });
  }
  await admobInitPromise;
}

/**
 * Preloads a student-safe Google AdMob Rewarded Video Ad in the background
 * so tapping "Tonton Iklan" opens the video almost instantaneously.
 */
export async function preloadNativeRewardedAd(studentId?: string): Promise<void> {
  if (!isNativeMobileApp()) return;
  const { adId, isTesting } = getNativeAdMobRewardedConfig();
  const nextKey = `${adId}:${studentId ?? ''}`;
  if (preloadedAdKey === nextKey) return;
  if (preloadPromise) return preloadPromise;

  preloadPromise = (async () => {
    try {
      await ensureAdMobInitialized(isTesting);
      const { AdMob } = await import('@capacitor-community/admob');
      await AdMob.prepareRewardVideoAd({
        adId,
        isTesting,
        ...(studentId
          ? {
              ssv: {
                userId: studentId,
              },
            }
          : {}),
      });
      preloadedAdKey = nextKey;
    } catch {
      preloadedAdKey = null;
    } finally {
      preloadPromise = null;
    }
  })();

  await preloadPromise;
}

/**
 * Loads and displays a native, student-safe Google AdMob Rewarded Video Ad.
 * Reuses a preloaded ad when ready for instant playback.
 * Resolves { rewarded: true } ONLY after the SDK confirms the user earned the reward.
 */
export async function showNativeRewardedAd(
  studentId: string,
  sessionId?: string
): Promise<{ rewarded: boolean; cancelled?: boolean; isTesting: boolean }> {
  if (!isNativeMobileApp()) {
    throw new Error('Iklan native hanya tersedia di aplikasi Android / iOS.');
  }

  const { AdMob, RewardAdPluginEvents } = await import('@capacitor-community/admob');
  const { adId, isTesting } = getNativeAdMobRewardedConfig();
  await ensureAdMobInitialized(isTesting);

  let earned = false;
  const handles: Array<{ remove: () => Promise<void> }> = [];

  try {
    handles.push(
      await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        earned = true;
      })
    );

    let dismissResolve: (() => void) | null = null;
    const dismissedPromise = new Promise<void>((resolve) => {
      dismissResolve = resolve;
    });

    handles.push(
      await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
        dismissResolve?.();
      })
    );
    handles.push(
      await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => {
        dismissResolve?.();
      })
    );

    // Wait briefly if a preload is already mid-flight, otherwise prepare now
    if (preloadPromise) {
      await preloadPromise;
    }
    const expectedKey = `${adId}:${studentId}`;
    const canUsePreloaded = preloadedAdKey === expectedKey || preloadedAdKey === `${adId}:`;

    if (!canUsePreloaded) {
      await AdMob.prepareRewardVideoAd({
        adId,
        isTesting,
        ssv: {
          userId: studentId,
          ...(sessionId ? { customData: sessionId } : {}),
        },
      });
    }

    // Consume the preloaded slot immediately so the next ad prepares cleanly
    preloadedAdKey = null;

    const rewardItem = await AdMob.showRewardVideoAd();
    if (rewardItem && typeof rewardItem.amount === 'number' && rewardItem.amount > 0) {
      earned = true;
    }

    // Give the Dismissed event a brief window if it fires slightly after reward
    await Promise.race([
      dismissedPromise,
      new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
    ]);

    return {
      rewarded: earned,
      cancelled: !earned,
      isTesting,
    };
  } catch (err) {
    preloadedAdKey = null;
    console.error('[AdMob rewarded ad error]', err);
    throw new Error('Iklan video belum tersedia saat ini. Coba lagi sebentar lagi ya!');
  } finally {
    await Promise.allSettled(handles.map((h) => h.remove()));
    // Warm up the next ad in background without blocking the user
    void preloadNativeRewardedAd(studentId);
  }
}
