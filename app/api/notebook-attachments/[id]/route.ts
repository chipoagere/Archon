import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { unlink } from "fs/promises";
import path from "path";

const UPLOAD_DIR = process.env.UPLOAD_DIR ?? "./uploads";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const [att] = await db.select().from(attachment).where(eq(attachment.id, id)).limit(1);
  if (!att) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (att.uploadedBy !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Remove file from disk
  try {
    await unlink(path.join(process.cwd(), UPLOAD_DIR, att.storagePath));
  } catch {
    // File already gone — continue anyway
  }

  await db.delete(attachment).where(eq(attachment.id, id));

  return NextResponse.json({ success: true });
}
