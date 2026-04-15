import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getSession } from "@/src/lib/auth/get-session";

const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "./uploads";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { path: segments } = await params;
  // Prevent path traversal
  const safe = segments.map((s) => s.replace(/\.\./g, "")).join("/");
  const filePath = path.join(process.cwd(), UPLOAD_DIR, safe);

  try {
    const buffer = await readFile(filePath);

    // Infer content type from extension
    const ext = path.extname(filePath).toLowerCase();
    const mimeMap: Record<string, string> = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".gif": "image/gif",
      ".webp": "image/webp",
      ".svg": "image/svg+xml",
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mov": "video/quicktime",
      ".pdf": "application/pdf",
      ".csv": "text/csv",
      ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ".txt": "text/plain",
      ".zip": "application/zip",
    };
    const contentType = mimeMap[ext] ?? "application/octet-stream";

    // For viewable types, serve inline so the browser can render them
    const inlineTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "text/plain", "text/csv"]);
    const disposition = inlineTypes.has(contentType) ? "inline" : `attachment; filename="${path.basename(filePath)}"`;

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": disposition,
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
