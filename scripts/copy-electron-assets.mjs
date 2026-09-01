// Copies the static HTML shells (setup screen, offline fallback) into
// electron-dist alongside the tsc output, which only emits .js. Run as part
// of `electron:compile` — see package.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const files = ["setup.html", "offline.html"];
const srcDir = path.join(__dirname, "..", "electron");
const destDir = path.join(__dirname, "..", "electron-dist", "electron");

fs.mkdirSync(destDir, { recursive: true });
for (const file of files) {
  fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
}
