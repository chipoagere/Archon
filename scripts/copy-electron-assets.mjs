// Copies static assets tsc doesn't handle into electron-dist alongside its
// output: the HTML shells (setup screen, offline fallback) and the app icon
// (for the runtime BrowserWindow icon — see electron/main.ts; the packaged
// app's own icon comes from build/icon.* via electron-builder.yml instead).
// Run as part of `electron:compile` — see package.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const destDir = path.join(root, "electron-dist", "electron");

fs.mkdirSync(destDir, { recursive: true });

for (const file of ["setup.html", "offline.html"]) {
  fs.copyFileSync(path.join(root, "electron", file), path.join(destDir, file));
}

fs.copyFileSync(path.join(root, "build", "icon.png"), path.join(destDir, "icon.png"));
