import { Capacitor } from '@capacitor/core';

function normalizeOrigin(value: string) {
  return value.replace(/\/+$/, '');
}

export function getPublicAppOrigin(): string {
  // Browser invite links must stay on the origin the user is actually visiting.
  if (!Capacitor.isNativePlatform() && typeof window !== 'undefined') {
    return normalizeOrigin(window.location.origin);
  }
  const configured = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (configured) return normalizeOrigin(configured);

  throw new Error('Public sharing is not configured for this native build yet. Set VITE_PUBLIC_APP_URL to the deployed Zrizin web URL.');
}

export function getPublicAppUrl(path = '/') {
  const origin = getPublicAppOrigin();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}
