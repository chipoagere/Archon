// Uploads the installer electron-builder just produced to Vercel Blob under
// a fixed, version-less pathname, so the site's download buttons never need
// to know the current version number. Run from CI after `npm run
// electron:build:<platform>` — see .github/workflows/desktop-release.yml.
//
// electron-builder's GitHub publish step (also wired in that workflow)
// keeps the versioned, timestamped copies on GitHub Releases; this is only
// about giving the site itself something stable to link to.
//
// Uses DESKTOP_BLOB_TOKEN, not the app's BLOB_READ_WRITE_TOKEN — that store
// holds laboratory attachments and is deliberately private-only, so a public
// upload into it is correctly rejected. Installers are public software, so
// they get their own Blob store that allows public access.
import { readdirSync } from "node:fs";
import path from "node:path";
import { put } from "@vercel/blob";

const PLATFORMS = {
  win: { extension: ".exe", blobName: "Archon-Setup-latest.exe" },
  mac: { extension: ".dmg", blobName: "Archon-latest.dmg" },
  linux: { extension: ".AppImage", blobName: "Archon-latest.AppImage" },
};

const platform = process.argv[2];
const config = PLATFORMS[platform];
if (!config) {
  console.error(`Usage: node upload-desktop-release.mjs <${Object.keys(PLATFORMS).join("|")}>`);
  process.exit(1);
}

const token = process.env.DESKTOP_BLOB_TOKEN;
if (!token) {
  console.log(`DESKTOP_BLOB_TOKEN is not set — skipping site upload for ${platform}. ` +
    "The GitHub Release asset from this build is unaffected.");
  process.exit(0);
}

const releaseDir = path.join(process.cwd(), "release");
const match = readdirSync(releaseDir).find((file) =>
  file.toLowerCase().endsWith(config.extension.toLowerCase()),
);

if (!match) {
  console.error(`No ${config.extension} file found in ${releaseDir}`);
  process.exit(1);
}

const { readFile } = await import("node:fs/promises");
const bytes = await readFile(path.join(releaseDir, match));

await put(`desktop/${config.blobName}`, bytes, {
  access: "public",
  addRandomSuffix: false,
  allowOverwrite: true,
  token,
});

console.log(`Uploaded ${match} -> desktop/${config.blobName} (${bytes.byteLength} bytes)`);
