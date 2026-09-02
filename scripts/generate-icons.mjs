// Regenerates every app icon format (Windows .ico, macOS .icns, Linux/web
// .png) from the single source mark at scripts/brand-source/logo-mark.png.
// Run again whenever the logo changes: `node scripts/generate-icons.mjs`.
//
// The source is a transparent PNG of a light-colored mark, meant to sit on
// a dark surface — this composites it onto the app's own dark background
// color (oklch(0.145 0 0) in app/globals.css, ≈ #0a0a0a) so the icon reads
// correctly regardless of OS taskbar/dock theme, rather than shipping a
// half-invisible icon on a transparent or light background.
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import generateIcon from "icon-gen";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const SOURCE = path.join(root, "scripts/brand-source/logo-mark.png");
const BUILD_DIR = path.join(root, "build");
const MASTER = path.join(BUILD_DIR, "icon-master.png");

const CANVAS_SIZE = 1024;
const BACKGROUND = "#0a0a0a";
// Fraction of the canvas the mark itself occupies — the rest is padding, so
// macOS's automatic rounded-square treatment and Windows' taskbar scaling
// don't crop it.
const MARK_SCALE = 0.62;

async function composite() {
  const markSize = Math.round(CANVAS_SIZE * MARK_SCALE);

  // Trim transparent padding already baked into the source export, so the
  // mark is sized consistently regardless of how much whitespace the
  // original file happened to have around it.
  const trimmed = await sharp(SOURCE).trim().resize(markSize, markSize, { fit: "inside" }).toBuffer();
  const trimmedMeta = await sharp(trimmed).metadata();

  await sharp({
    create: {
      width: CANVAS_SIZE,
      height: CANVAS_SIZE,
      channels: 4,
      background: BACKGROUND,
    },
  })
    .composite([
      {
        input: trimmed,
        left: Math.round((CANVAS_SIZE - (trimmedMeta.width ?? markSize)) / 2),
        top: Math.round((CANVAS_SIZE - (trimmedMeta.height ?? markSize)) / 2),
      },
    ])
    .png()
    .toFile(MASTER);

  console.log(`Composited ${MASTER}`);
}

async function generate() {
  await generateIcon(MASTER, BUILD_DIR, {
    report: true,
    ico: { name: "icon", sizes: [16, 24, 32, 48, 64, 128, 256] },
    icns: { name: "icon", sizes: [16, 32, 64, 128, 256, 512, 1024] },
    favicon: { name: "icon", pngSizes: [512], icoSizes: [16, 24, 32, 48] },
  });
}

async function main() {
  await composite();
  await generate();

  // Linux target wants a plain square PNG, not the favicon-prefixed one
  // icon-gen produces — copy the 512 straight to build/icon.png.
  await sharp(MASTER).resize(512, 512).toFile(path.join(BUILD_DIR, "icon.png"));

  console.log("Done. Generated in build/: icon.ico, icon.icns, icon.png");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
