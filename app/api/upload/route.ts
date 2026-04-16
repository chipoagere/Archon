import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment, sampleAttachment, notebook, sampleStage } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { getMember } from "@/src/lib/db/queries/members";
import crypto from "crypto";

const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "./uploads";
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 200);
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const notebookId = formData.get("notebookId") as string | null;
    const sampleStageId = formData.get("sampleStageId") as string | null;

    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) return NextResponse.json({ error: "File too large (max 50 MB)" }, { status: 413 });

    // Verify ownership before saving
    if (notebookId) {
      const nb = await db.query.notebook.findFirst({ where: eq(notebook.id, notebookId), with: { project: true } });
      if (!nb) return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
      const orgId = (nb as any).project?.organizationId;
      if (orgId) {
        const member = await getMember(orgId, session.user.id);
        if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (sampleStageId) {
      const stage = await db.query.sampleStage.findFirst({ where: eq(sampleStage.id, sampleStageId), with: { sample: { with: { project: true } } } });
      if (!stage) return NextResponse.json({ error: "Stage not found" }, { status: 404 });
      const orgId = (stage as any).sample?.project?.organizationId;
      if (orgId) {
        const member = await getMember(orgId, session.user.id);
        if (!member) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const ext = path.extname(file.name);
    const uniqueName = `${crypto.randomUUID()}${ext}`;
    const originalName = sanitizeFilename(file.name);

    let subDir = "misc";
    if (notebookId) subDir = "notebooks";
    else if (sampleStageId) subDir = "samples";

    const destDir = path.join(process.cwd(), UPLOAD_DIR, subDir);
    await mkdir(destDir, { recursive: true });

    const destPath = path.join(destDir, uniqueName);
    const bytes = await file.arrayBuffer();
    await writeFile(destPath, Buffer.from(bytes));

    const storagePath = `${subDir}/${uniqueName}`;
    const fileUrl = `/api/files/${storagePath}`;

    if (notebookId) {
      const [record] = await db.insert(attachment).values({
        id: crypto.randomUUID(),
        notebookId,
        filename: uniqueName,
        originalName,
        mimeType: file.type,
        size: file.size,
        storagePath,
        uploadedBy: session.user.id,
        createdAt: new Date(),
      }).returning();
      return NextResponse.json({ success: true, url: fileUrl, attachment: record });
    }

    if (sampleStageId) {
      const [record] = await db.insert(sampleAttachment).values({
        id: crypto.randomUUID(),
        sampleStageId,
        filename: uniqueName,
        originalName,
        mimeType: file.type,
        size: file.size,
        storagePath,
        uploadedBy: session.user.id,
        createdAt: new Date(),
      }).returning();
      return NextResponse.json({ success: true, url: fileUrl, attachment: record });
    }

    return NextResponse.json({ success: true, url: fileUrl, storagePath });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
