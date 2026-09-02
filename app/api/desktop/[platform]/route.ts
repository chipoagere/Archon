/**
 * Same-site download entry point for the desktop app installers.
 *
 * The repo (github.com/chipoagere/Archon) is private, and GitHub Releases —
 * where CI already publishes every build (.github/workflows/desktop-release.yml)
 * — inherits that visibility, so a plain link to a release asset only works
 * for someone already signed into GitHub with access. This route resolves
 * the asset server-side instead, using a token, and redirects the browser to
 * the short-lived direct-download URL GitHub hands back — so anyone can
 * click "Download" on the site itself with no GitHub account involved.
 *
 * Two GitHub API calls, no large bytes ever pass through this route: the
 * final redirect target is GitHub's own object storage, not us.
 */

import { NextRequest, NextResponse } from "next/server";
import { env } from "@/src/lib/env";

const REPO = "chipoagere/Archon";

const EXTENSIONS: Record<string, string> = {
  win: ".exe",
  mac: ".dmg",
  // Linux is temporarily out of the release matrix (see
  // .github/workflows/desktop-release.yml) — add back as
  // `linux: ".AppImage"` once that build is fixed.
};

interface ReleaseAsset {
  name: string;
  url: string; // the API asset URL — this is what resolves to a real download
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ platform: string }> }) {
  const { platform } = await params;
  const extension = EXTENSIONS[platform];

  if (!extension) {
    return NextResponse.json(
      { error: `Unknown platform "${platform}". Expected one of: ${Object.keys(EXTENSIONS).join(", ")}.` },
      { status: 400 },
    );
  }

  if (!env.GITHUB_RELEASES_TOKEN) {
    return NextResponse.json(
      { error: "Desktop downloads are not configured on this deployment yet." },
      { status: 503 },
    );
  }

  const apiHeaders = {
    Authorization: `Bearer ${env.GITHUB_RELEASES_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  let releaseRes: Response;
  try {
    releaseRes = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: apiHeaders,
      // The site should always offer the current build, not a cached stale one.
      cache: "no-store",
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Network error reaching GitHub: ${err instanceof Error ? err.message : String(err)}` },
      { status: 502 },
    );
  }

  if (!releaseRes.ok) {
    const body = await releaseRes.text().catch(() => "");
    return NextResponse.json(
      {
        error:
          releaseRes.status === 404
            ? "GitHub reports no published release. Either none has been tagged yet, or the latest one is still a draft — drafts are invisible to this endpoint until published in the GitHub UI."
            : `GitHub API returned ${releaseRes.status} looking up the latest release.`,
        githubStatus: releaseRes.status,
        githubBody: body.slice(0, 500),
      },
      { status: 502 },
    );
  }

  const release = (await releaseRes.json()) as { assets?: ReleaseAsset[] };
  const asset = release.assets?.find((a) => a.name.toLowerCase().endsWith(extension.toLowerCase()));

  if (!asset) {
    return NextResponse.json(
      { error: "No build has been published for this platform yet — check back after the next release." },
      { status: 404 },
    );
  }

  // Asking the asset API for octet-stream, rather than JSON metadata, gets
  // back a 302 to a short-lived signed URL instead of the file itself —
  // `redirect: "manual"` stops fetch from following it and downloading a
  // 100MB+ installer into this function just to discard it.
  const assetRes = await fetch(asset.url, {
    headers: { ...apiHeaders, Accept: "application/octet-stream" },
    redirect: "manual",
  });

  const location = assetRes.headers.get("location");
  if (!location) {
    return NextResponse.json(
      {
        error: "GitHub did not return a download link for this asset.",
        githubStatus: assetRes.status,
      },
      { status: 502 },
    );
  }

  return NextResponse.redirect(location, { status: 302 });
}
