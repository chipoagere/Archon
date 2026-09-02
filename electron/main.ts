/**
 * Electron main process.
 *
 * Archon's desktop app is a native window around the same web app served in
 * a browser — this file does not reimplement any Archon feature. It adds
 * three things a browser tab cannot give you: an installable, OS-native app;
 * a place to cache a licence and session so the app can still open with no
 * network; and a local outbox so new DRAFT records can be created while
 * offline and synced once the configured server is reachable again.
 *
 * What it deliberately does NOT do: compute or replay anything touching the
 * audit hash chain. `appendAuditEntry` (src/lib/audit/chain.ts) is the only
 * writer of that chain, and it only ever runs on the server, inside a
 * Postgres advisory lock. Outbox items are replayed by calling the same
 * authenticated Next.js Server Actions the browser calls — never faked
 * locally — so every synced write is audited exactly as if made online.
 */

import { app, BrowserWindow, Menu, ipcMain, net, shell } from "electron";
import { autoUpdater } from "electron-updater";
import path from "node:path";
import Store from "electron-store";
import { verifyLicence, type VerifyResult } from "../src/lib/licence/sign";
import { OfflineDb } from "./offline-db";

interface CachedEntitlements {
  tier: string;
  features: string[];
  expiresAt: string | null;
  expired: boolean;
  inGrace: boolean;
  organizationName: string | null;
  cachedAt: number;
}

interface StoreSchema {
  serverUrl: string | null;
  cachedLicence: { token: string; verifiedAt: number } | null;
  cachedSession: { userEmail: string | null; orgSlug: string | null } | null;
  cachedEntitlements: CachedEntitlements | null;
}

const store = new Store<StoreSchema>({
  name: "archon-desktop",
  defaults: { serverUrl: null, cachedLicence: null, cachedSession: null, cachedEntitlements: null },
  // Not a secrecy boundary (the file is on the user's own machine, same trust
  // level as the OS keychain would be) — this only stops a casual "open in a
  // text editor" read of a pasted licence key or session cookie.
  encryptionKey: "archon-desktop-local-store-v1",
});

let offlineDb: OfflineDb | null = null;
let mainWindow: BrowserWindow | null = null;

function getServerUrl(): string | null {
  const url = store.get("serverUrl");
  return url && url.trim() !== "" ? url : null;
}

async function checkServerReachable(serverUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const request = net.request({ method: "GET", url: `${serverUrl.replace(/\/$/, "")}/api/health` });
      const timer = setTimeout(() => {
        request.abort();
        resolve(false);
      }, 5000);
      request.on("response", (response) => {
        clearTimeout(timer);
        // 200 (healthy) or 503 (server up, one check failing) both mean the
        // server is reachable — only a network failure means "offline".
        resolve(response.statusCode > 0);
      });
      request.on("error", () => {
        clearTimeout(timer);
        resolve(false);
      });
      request.end();
    } catch {
      resolve(false);
    }
  });
}

function buildMenu(serverUrl: string | null) {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: "Archon",
      submenu: [
        { role: "about" },
        { type: "separator" },
        {
          label: "Change server…",
          click: () => {
            store.set("serverUrl", null);
            app.relaunch();
            app.exit(0);
          },
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { label: "Window", submenu: [{ role: "minimize" }, { role: "close" }] },
    {
      label: "Help",
      submenu: [
        {
          label: "Documentation",
          click: () => shell.openExternal(`${serverUrl ?? "https://archon.yourlab.org"}/docs`),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(url: string) {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    // The packaged app icon (electron-builder.yml) already covers the
    // taskbar/dock/installer everywhere except while running unpacked
    // (`npm run electron:dev`) and on Linux, where the window manager reads
    // this rather than any bundle metadata — set explicitly so dev and
    // Linux don't fall back to the generic Electron icon. Copied alongside
    // main.js by scripts/copy-electron-assets.mjs, not referenced from
    // build/ directly — that directory is build-time-only input to
    // electron-builder and isn't part of the packaged app's own files.
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    show: false,
  });

  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.loadURL(url);

  // Keep the desktop app scoped to the configured deployment. An outbound
  // link (e.g. a documentation reference) opens in the OS browser instead of
  // navigating the app window away from Archon.
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (!targetUrl.startsWith(url)) {
      shell.openExternal(targetUrl);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  mainWindow.webContents.on("did-fail-load", async (_event, errorCode) => {
    // -2 = ERR_FAILED, -105 = ERR_NAME_NOT_RESOLVED, -106 = ERR_INTERNET_DISCONNECTED, -118 = ERR_CONNECTION_TIMED_OUT
    if ([-2, -105, -106, -118, -109].includes(errorCode)) {
      mainWindow?.loadFile(path.join(__dirname, "offline.html"));
    }
  });

  buildMenu(url);
}

function createSetupWindow() {
  const setupWindow = new BrowserWindow({
    width: 480,
    height: 420,
    resizable: false,
    icon: path.join(__dirname, "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  setupWindow.setMenuBarVisibility(false);
  setupWindow.loadFile(path.join(__dirname, "setup.html"));
}

// ── IPC: server connection ────────────────────────────────────────────────

ipcMain.handle("archon:getServerUrl", () => getServerUrl());

ipcMain.handle("archon:setServerUrl", (_event, url: string) => {
  const trimmed = url.trim().replace(/\/$/, "");
  store.set("serverUrl", trimmed);
  const setupWindow = BrowserWindow.getFocusedWindow();
  createWindow(trimmed);
  setupWindow?.close();
  return true;
});

ipcMain.handle("archon:checkReachable", async (_event, url: string) => checkServerReachable(url));

// ── IPC: offline licence cache ────────────────────────────────────────────
//
// verifyLicence is the exact same offline Ed25519 check the web app uses
// (src/lib/licence/sign.ts) — nothing new is trusted here, it's the same
// crypto run inside the desktop shell instead of inside the Next.js server.

ipcMain.handle("archon:cacheLicence", (_event, token: string) => {
  store.set("cachedLicence", { token, verifiedAt: Date.now() });
  return true;
});

ipcMain.handle("archon:verifyCachedLicence", (): VerifyResult & { cached: boolean } => {
  const cached = store.get("cachedLicence");
  if (!cached) {
    return { valid: false, reason: "No licence has been cached on this device yet.", cached: false };
  }
  const result = verifyLicence(cached.token, process.env.LICENCE_PUBLIC_KEY);
  return { ...result, cached: true };
});

// ── IPC: offline session cache ────────────────────────────────────────────

ipcMain.handle("archon:cacheSession", (_event, snapshot: { userEmail: string | null; orgSlug: string | null }) => {
  store.set("cachedSession", snapshot);
  return true;
});

ipcMain.handle("archon:getCachedSession", () => store.get("cachedSession"));

/**
 * Entitlements cache — tier/feature *display* only, never enforcement.
 *
 * Deliberately holds no secret: no licence token, nothing signature-bearing.
 * `src/lib/auth/access.ts` remains the only place a capability is actually
 * granted, and that always runs server-side against a live licence row. This
 * cache exists so the offline fallback shell can show "you're on Accredited"
 * instead of nothing — it has no power to unlock anything itself.
 */
ipcMain.handle("archon:cacheEntitlements", (_event, entitlements: Omit<CachedEntitlements, "cachedAt">) => {
  store.set("cachedEntitlements", { ...entitlements, cachedAt: Date.now() });
  return true;
});

ipcMain.handle("archon:getCachedEntitlements", () => store.get("cachedEntitlements"));

// ── IPC: offline data cache + outbox ──────────────────────────────────────

ipcMain.handle("archon:cacheSet", (_event, resourceType: string, key: string, value: unknown) => {
  offlineDb?.cacheSet(resourceType, key, value);
  return true;
});

ipcMain.handle("archon:cacheGet", (_event, resourceType: string, key: string) => offlineDb?.cacheGet(resourceType, key) ?? null);

ipcMain.handle("archon:cacheList", (_event, resourceType: string) => offlineDb?.cacheList(resourceType) ?? []);

ipcMain.handle("archon:outboxEnqueue", (_event, actionName: string, args: unknown) => offlineDb?.outboxEnqueue(actionName, args) ?? null);

ipcMain.handle("archon:outboxList", () => offlineDb?.outboxList() ?? []);

ipcMain.handle("archon:outboxRemove", (_event, id: number) => {
  offlineDb?.outboxRemove(id);
  return true;
});

ipcMain.handle("archon:outboxCount", () => offlineDb?.outboxCount() ?? 0);

// ── App lifecycle ─────────────────────────────────────────────────────────

app.whenReady().then(() => {
  offlineDb = new OfflineDb(path.join(app.getPath("userData"), "offline-cache.db"));

  const configured = getServerUrl();
  if (configured) {
    createWindow(configured);
  } else {
    createSetupWindow();
  }

  // No-ops harmlessly until electron-builder.yml's publish.owner/repo are
  // set — electron-updater just logs "not configured" and returns.
  autoUpdater.checkForUpdatesAndNotify().catch(() => {});

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const url = getServerUrl();
      if (url) createWindow(url);
      else createSetupWindow();
    }
  });
});

app.on("window-all-closed", () => {
  offlineDb?.close();
  if (process.platform !== "darwin") app.quit();
});
