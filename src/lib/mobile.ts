import { Capacitor } from '@capacitor/core';

export const DEFAULT_PRODUCTION_API_BASE = 'https://gurules.web.id';
export const SESSION_TOKEN_STORAGE_KEY = 'pr_pintar_session_token';

/**
 * Returns true when running inside the Capacitor iOS or Android native shell.
 */
export function isNativeMobileApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getMobilePlatform(): 'ios' | 'android' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'ios' || p === 'android') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

/**
 * Resolves an API path like '/api/student/me' into a full HTTPS URL when running
 * inside a native Capacitor app (or when VITE_API_BASE_URL is explicitly configured).
 * On standard web deployments, returns the relative path unchanged.
 */
export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
  if (envBase) {
    return `${envBase.replace(/\/+$/, '')}${normalizedPath}`;
  }
  if (isNativeMobileApp()) {
    return `${DEFAULT_PRODUCTION_API_BASE}${normalizedPath}`;
  }
  return normalizedPath;
}

export function getStoredStudentToken(): string | null {
  try {
    const val = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    return val && /^[a-f0-9]{64}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

/**
 * Captures or picks a homework photo using the native iOS/Android camera/gallery
 * plugin when running inside Capacitor. Returns a compressed JPEG data URL, or
 * null if the user cancelled.
 */
export async function captureNativePhoto(source: 'camera' | 'gallery'): Promise<string | null> {
  if (!isNativeMobileApp()) return null;

  const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
  try {
    const photo = await Camera.getPhoto({
      quality: 85,
      width: 1280,
      allowEditing: false,
      resultType: CameraResultType.Base64,
      source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      correctOrientation: true,
      promptLabelHeader: 'Foto Soal PR',
      promptLabelPhoto: 'Pilih dari Galeri',
      promptLabelPicture: 'Ambil Foto Baru',
      promptLabelCancel: 'Batal',
    });

    if (!photo.base64String) return null;
    const format = (photo.format || 'jpeg').toLowerCase();
    const mime =
      format === 'png'
        ? 'image/png'
        : format === 'webp'
          ? 'image/webp'
          : 'image/jpeg';
    return `data:${mime};base64,${photo.base64String}`;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('cancel') || msg.includes('user cancelled') || msg.includes('no image')) {
      return null;
    }
    throw new Error(
      source === 'camera'
        ? 'Izin kamera belum aktif. Izinkan akses kamera Guru Les di Pengaturan HP kamu ya.'
        : 'Izin galeri belum aktif. Izinkan akses foto Guru Les di Pengaturan HP kamu ya.'
    );
  }
}

/**
 * Configures native StatusBar, hides SplashScreen smoothly, and wires Android
 * hardware Back button navigation when running inside Capacitor.
 */
export async function initNativeMobileShell(onAndroidBack?: () => boolean): Promise<() => void> {
  if (!isNativeMobileApp()) return () => {};

  const cleanups: Array<() => void> = [];

  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    if (getMobilePlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#FFFDF9' }).catch(() => {});
    }
  } catch {
    // StatusBar plugin unavailable in web preview
  }

  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide().catch(() => {});
  } catch {
    // SplashScreen plugin unavailable in web preview
  }

  try {
    const { App: CapApp } = await import('@capacitor/app');
    const listener = await CapApp.addListener('backButton', ({ canGoBack }) => {
      if (onAndroidBack && onAndroidBack()) {
        return;
      }
      if (canGoBack) {
        window.history.back();
      } else {
        void CapApp.minimizeApp();
      }
    });
    cleanups.push(() => {
      void listener.remove();
    });
  } catch {
    // App plugin unavailable in web preview
  }

  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}
