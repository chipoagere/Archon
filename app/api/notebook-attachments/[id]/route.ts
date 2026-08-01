import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment, notebook } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { unlink } from "fs/promises";
import path from "path";
import { getMember } from "@/src/lib/db/queries/members";
import { resolveResourceOrg } from "@/src/lib/auth/access";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { env } from "@/src/lib/env";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const [att] = await db.select().from(attachment).where(eq(attachment.id, id)).limit(1);
  if (!att) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Tenant check first: without it, knowing an attachment id revealed whether
  // it existed in another organization.
  const organizationId = await resolveResourceOrg("attachment", id);
  if (!organizationId) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const membership = await getMember(organizationId, session.user.id);
  if (!membership) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // The uploader may remove their own attachment; admins may remove any.
  const isAdmin = membership.role === "owner" || membership.role === "admin";
  if (att.uploadedBy !== session.user.id && !isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Attachments on a finalized notebook are part of a closed record.
  const [parent] = await db
    .select({ status: notebook.status, isArchived: notebook.isArchived })
    .from(notebook)
    .where(eq(notebook.id, att.notebookId))
    .limit(1);

  if (parent && (parent.status === "FINALIZED" || parent.isArchived) && !isAdmin) {
    return NextResponse.json(
      { error: "This notebook is finalized. Only an administrator may remove its attachments." },
      { status: 409 },
    );
  }

  // Remove the row first — an orphaned file on disk is unreachable through the
  // download route, whereas an orphaned row would 404 confusingly in the UI.
  await db.delete(attachment).where(eq(attachment.id, id));

  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  const filePath = path.resolve(uploadRoot, att.storagePath);
  if (filePath.startsWith(uploadRoot + path.sep)) {
    try {
      await unlink(filePath);
    } catch {
      // Already gone — the record is what matters.
    }
  }

  await logAuditEvent({
    action: "DELETE",
    resourceType: "ATTACHMENT",
    resourceId: id,
    organizationId,
    metadata: {
      filename: att.originalName,
      notebookId: att.notebookId,
      adminOverride: att.uploadedBy !== session.user.id,
    },
  });

  return NextResponse.json({ success: true });
}
