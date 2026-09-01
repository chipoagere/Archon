/**
 * Context-isolated bridge exposed to the renderer as `window.archon`.
 *
 * The renderer here is the same Next.js app that runs in a browser tab — it
 * feature-detects `window.archon` and only uses it when running inside the
 * desktop shell (see src/lib/offline/bridge.ts). In a browser, `window.archon`
 * is simply undefined and every offline-mode code path in the web app no-ops.
 */

import { contextBridge, ipcRenderer } from "electron";

const archonBridge = {
  getServerUrl: (): Promise<string | null> => ipcRenderer.invoke("archon:getServerUrl"),
  setServerUrl: (url: string): Promise<boolean> => ipcRenderer.invoke("archon:setServerUrl", url),
  checkReachable: (url: string): Promise<boolean> => ipcRenderer.invoke("archon:checkReachable", url),

  cacheLicence: (token: string): Promise<boolean> => ipcRenderer.invoke("archon:cacheLicence", token),
  verifyCachedLicence: () => ipcRenderer.invoke("archon:verifyCachedLicence"),

  cacheSession: (snapshot: { userEmail: string | null; orgSlug: string | null }): Promise<boolean> =>
    ipcRenderer.invoke("archon:cacheSession", snapshot),
  getCachedSession: () => ipcRenderer.invoke("archon:getCachedSession"),

  cacheEntitlements: (entitlements: {
    tier: string;
    features: string[];
    expiresAt: string | null;
    expired: boolean;
    inGrace: boolean;
    organizationName: string | null;
  }): Promise<boolean> => ipcRenderer.invoke("archon:cacheEntitlements", entitlements),
  getCachedEntitlements: () => ipcRenderer.invoke("archon:getCachedEntitlements"),

  cacheSet: (resourceType: string, key: string, value: unknown): Promise<boolean> =>
    ipcRenderer.invoke("archon:cacheSet", resourceType, key, value),
  cacheGet: (resourceType: string, key: string) => ipcRenderer.invoke("archon:cacheGet", resourceType, key),
  cacheList: (resourceType: string) => ipcRenderer.invoke("archon:cacheList", resourceType),

  outboxEnqueue: (actionName: string, args: unknown): Promise<number | null> =>
    ipcRenderer.invoke("archon:outboxEnqueue", actionName, args),
  outboxList: () => ipcRenderer.invoke("archon:outboxList"),
  outboxRemove: (id: number): Promise<boolean> => ipcRenderer.invoke("archon:outboxRemove", id),
  outboxCount: (): Promise<number> => ipcRenderer.invoke("archon:outboxCount"),

  isDesktop: true as const,
};

export type ArchonBridge = typeof archonBridge;

contextBridge.exposeInMainWorld("archon", archonBridge);
