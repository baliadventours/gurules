import React, { useEffect, useState } from 'react';
import { getStoredStudentToken, isNativeMobileApp, resolveApiUrl } from '../lib/mobile.ts';

interface SecureImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string | null | undefined;
  onBroken?: () => void;
}

/**
 * Safely renders student homework images both on the Web (direct same-origin cookie)
 * and inside Capacitor iOS/Android native apps (authenticated fetch via Bearer header
 * converted to a local Blob URL so tokens never appear in URLs).
 */
export const SecureImage: React.FC<SecureImageProps> = ({
  src,
  onBroken,
  onError,
  alt = '',
  ...rest
}) => {
  const isApiImage = Boolean(src && src.startsWith('/api/images/'));
  const isDataImage = Boolean(src && src.startsWith('data:image/'));
  const needsBearerFetch = isApiImage && (isNativeMobileApp() || Boolean(import.meta.env.VITE_API_BASE_URL));

  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!src) return null;
    if (isDataImage) return src;
    if (isApiImage && !needsBearerFetch) return src;
    return null;
  });

  useEffect(() => {
    if (!src) {
      setResolvedSrc(null);
      return;
    }
    if (isDataImage) {
      setResolvedSrc(src);
      return;
    }
    if (!isApiImage) {
      setResolvedSrc(null);
      onBroken?.();
      return;
    }
    if (!needsBearerFetch) {
      setResolvedSrc(src);
      return;
    }

    let active = true;
    let objectUrl: string | null = null;
    const token = getStoredStudentToken();

    fetch(resolveApiUrl(src), {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
      .then((res) => {
        if (!res.ok) throw new Error('Image fetch failed');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedSrc(objectUrl);
      })
      .catch(() => {
        if (active) {
          setResolvedSrc(null);
          onBroken?.();
        }
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, isApiImage, isDataImage, needsBearerFetch, onBroken]);

  if (!resolvedSrc) return null;

  return (
    <img
      {...rest}
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={(e) => {
        onBroken?.();
        onError?.(e);
      }}
    />
  );
};
