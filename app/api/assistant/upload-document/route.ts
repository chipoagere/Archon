import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/src/lib/auth/get-session";
import { extractTextFromFile } from "@/src/lib/ai/document-parser";
import fs from "fs/promises";
import path from "path";
import os from "os";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let tempPath: string | null = null;

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Unsupported file type. Please upload a PDF, DOCX, or TXT file." },
        { status: 415 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File too large. Maximum size is 10 MB." },
        { status: 413 }
      );
    }

    // Save to temp directory
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const ext = path.extname(file.name) || deriveExt(file.type);
    const tempName = `archon-upload-${crypto.randomUUID()}${ext}`;
    tempPath = path.join(os.tmpdir(), tempName);

    await fs.writeFile(tempPath, buffer);

    // Extract text
    const text = await extractTextFromFile(tempPath, file.type);

    return NextResponse.json({
      success: true,
      text,
      fileName: file.name,
      charCount: text.length,
    });
  } catch (err) {
    console.error("Document upload error:", err);
    return NextResponse.json(
      { error: "Failed to process document. Please try again." },
      { status: 500 }
    );
  } finally {
    // Clean up temp file
    if (tempPath) {
      fs.unlink(tempPath).catch(() => {});
    }
  }
}

function deriveExt(mimeType: string): string {
  switch (mimeType) {
    case "application/pdf":
      return ".pdf";
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return ".docx";
    case "text/plain":
      return ".txt";
    default:
      return "";
  }
}
