/**
 * Typed access to the desktop shell, when there is one.
 *
 * `window.archon` is only ever defined inside the Electron app (exposed by
 * electron/preload.ts via contextBridge). In a browser tab it is always
 * `undefined`, so every function here degrades to a safe no-op there — this
 * module is the one place the rest of the app needs to know that desktop
 * mode exists at all.
 */

export interface CachedEntitlementsSnapshot {
  tier: string;
  features: string[];
  expiresAt: string | null;
  expired: boolean;
  inGrace: boolean;
  organizationName: string | null;
}

export interface ArchonDesktopBridge {
  getServerUrl(): Promise<string | null>;
  setServerUrl(url: string): Promise<boolean>;
  checkReachable(url: string): Promise<boolean>;

  cacheLicence(token: string): Promise<boolean>;
  verifyCachedLicence(): Promise<{ valid: boolean; reason?: string; cached: boolean }>;

  cacheSession(snapshot: { userEmail: string | null; orgSlug: string | null }): Promise<boolean>;
  getCachedSession(): Promise<{ userEmail: string | null; orgSlug: string | null } | null>;

  cacheEntitlements(entitlements: CachedEntitlementsSnapshot): Promise<boolean>;
  getCachedEntitlements(): Promise<(CachedEntitlementsSnapshot & { cachedAt: number }) | null>;

  cacheSet(resourceType: string, key: string, value: unknown): Promise<boolean>;
  cacheGet(resourceType: string, key: string): Promise<unknown | null>;
  cacheList(resourceType: string): Promise<Array<{ key: string; value: unknown; cachedAt: number }>>;

  outboxEnqueue(actionName: string, args: unknown): Promise<number | null>;
  outboxList(): Promise<Array<{ id: number; actionName: string; args: unknown; createdAt: number }>>;
  outboxRemove(id: number): Promise<boolean>;
  outboxCount(): Promise<number>;

  isDesktop: true;
}

declare global {
  interface Window {
    archon?: ArchonDesktopBridge;
  }
}

/** True only inside the Electron desktop app — always false in a browser tab. */
export function isDesktopApp(): boolean {
  return typeof window !== "undefined" && !!window.archon;
}

/** The desktop bridge, or null when running in a plain browser. */
export function getDesktopBridge(): ArchonDesktopBridge | null {
  return typeof window !== "undefined" ? (window.archon ?? null) : null;
}

/**
 * Whether an offline-aware write should be queued instead of sent directly.
 *
 * Only true inside the desktop app *and* actually offline — a browser tab
 * with no connectivity gets the normal fetch failure, since it has nowhere
 * local to queue the action and nothing to replay it later.
 */
export function shouldQueueOffline(): boolean {
  return isDesktopApp() && typeof navigator !== "undefined" && !navigator.onLine;
}
