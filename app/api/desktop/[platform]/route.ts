/**
 * Same-site download entry point for the desktop app installers.
 *
 * CI (.github/workflows/desktop-release.yml, scripts/upload-desktop-release.mjs)
 * uploads each build to Vercel Blob at a fixed, version-less pathname after
 * every release, alongside the versioned copy it also publishes to GitHub
 * Releases. This route resolves that fixed pathname to Blob's current URL
 * and redirects — so /docs/desktop can link to our own domain instead of
 * sending visitors to GitHub, while the bytes are still served from Blob's
 * CDN rather than proxied through a Vercel function (which would be slow
 * and, for a 100MB+ installer, liable to hit a function timeout).
 */

import { NextRequest, NextResponse } from "next/server";
import { head } from "@vercel/blob";
import { env } from "@/src/lib/env";

const BLOB_NAMES: Record<string, string> = {
  win: "desktop/Archon-Setup-latest.exe",
  mac: "desktop/Archon-latest.dmg",
  linux: "desktop/Archon-latest.AppImage",
};

export async function GET(_request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const pathname = BLOB_NAMES[platform];

  if (!pathname) {
    return NextResponse.json(
      { error: `Unknown platform "${platform}". Expected one of: ${Object.keys(BLOB_NAMES).join(", ")}.` },
      { status: 400 },
    );
  }

  if (!env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: "Desktop downloads are not configured on this deployment yet." },
      { status: 503 },
    );
  }

  try {
    const blob = await head(pathname, { token: env.BLOB_READ_WRITE_TOKEN });
    return NextResponse.redirect(blob.downloadUrl, { status: 302 });
  } catch {
    return NextResponse.json(
      { error: "No build has been published for this platform yet — check back after the next release." },
      { status: 404 },
    );
  }
}
