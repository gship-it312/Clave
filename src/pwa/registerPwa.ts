import { Capacitor } from '@capacitor/core';

export interface PwaRegistrationDeps {
  isNativePlatform?: () => boolean;
  hasServiceWorker?: boolean;
  registerServiceWorker?: () => void;
}

/**
 * Registers the browser PWA service worker only when running outside a native
 * Capacitor container. Inside Capacitor Android/iOS builds, assets are already
 * bundled locally and registering Workbox is redundant and risks interfering with
 * Capacitor's local WebView asset server.
 */
export function initPwaRegistration(deps: PwaRegistrationDeps = {}): boolean {
  const isNative = deps.isNativePlatform ?? (() => Capacitor.isNativePlatform());
  if (isNative()) {
    return false;
  }

  const swSupported =
    deps.hasServiceWorker ??
    (typeof navigator !== 'undefined' && 'serviceWorker' in navigator);
  if (!swSupported) {
    return false;
  }

  deps.registerServiceWorker?.();
  return true;
}
