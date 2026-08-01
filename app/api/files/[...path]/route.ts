import { NextRequest, NextResponse } from "next/server";
import { readFile, stat } from "fs/promises";
import path from "path";
import { eq } from "drizzle-orm";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment, sampleAttachment, sop, dataSet } from "@/src/lib/db/schema";
import { getMember } from "@/src/lib/db/queries/members";
import { resolveResourceOrg } from "@/src/lib/auth/access";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { env } from "@/src/lib/env";

/**
 * Authenticated, authorised file delivery.
 *
 * Two rules govern this route:
 *
 *   1. A file is only served if it is referenced by a record whose owning
 *      organization the caller belongs to. An unreferenced file on disk is a
 *      404 — possessing the storage path is not authorisation.
 *   2. Anything that a browser might execute in our origin is forced to
 *      download. An SVG served inline is a stored XSS vector against a session
 *      that holds a lab's entire record set.
 */

const MIME_MAP: Record<string, string> = {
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
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".fastq": "application/octet-stream",
  ".fasta": "application/octet-stream",
  ".ab1": "application/octet-stream",
};

/** Rendered in the browser tab. Everything else downloads. */
const INLINE_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "text/plain",
  "text/csv",
]);

interface Owner {
  organizationId: string;
  resourceType: "ATTACHMENT" | "SAMPLE_ATTACHMENT" | "SOP" | "DATASET";
  resourceId: string;
  displayName: string;
}

/**
 * Find the record that references this stored file and resolve its owner.
 * Returns null when no record references the path.
 */
async function resolveOwner(storagePath: string): Promise<Owner | null> {
  const publicUrl = `/api/files/${storagePath}`;

  const [notebookAtt] = await db
    .select({ id: attachment.id, notebookId: attachment.notebookId, name: attachment.originalName })
    .from(attachment)
    .where(eq(attachment.storagePath, storagePath))
    .limit(1);

  if (notebookAtt) {
    const organizationId = await resolveResourceOrg("notebook", notebookAtt.notebookId);
    if (organizationId) {
      return {
        organizationId,
        resourceType: "ATTACHMENT",
        resourceId: notebookAtt.id,
        displayName: notebookAtt.name,
      };
    }
  }

  const [stageAtt] = await db
    .select({
      id: sampleAttachment.id,
      stageId: sampleAttachment.sampleStageId,
      name: sampleAttachment.originalName,
    })
    .from(sampleAttachment)
    .where(eq(sampleAttachment.storagePath, storagePath))
    .limit(1);

  if (stageAtt) {
    const organizationId = await resolveResourceOrg("sampleStage", stageAtt.stageId);
    if (organizationId) {
      return {
        organizationId,
        resourceType: "SAMPLE_ATTACHMENT",
        resourceId: stageAtt.id,
        displayName: stageAtt.name,
      };
    }
  }

  // SOPs and datasets store the public URL rather than the raw path.
  const [sopRow] = await db
    .select({ id: sop.id, organizationId: sop.organizationId, name: sop.fileName, title: sop.title })
    .from(sop)
    .where(eq(sop.fileUrl, publicUrl))
    .limit(1);

  if (sopRow) {
    return {
      organizationId: sopRow.organizationId,
      resourceType: "SOP",
      resourceId: sopRow.id,
      displayName: sopRow.name ?? sopRow.title,
    };
  }

  const [datasetRow] = await db
    .select({ id: dataSet.id, organizationId: dataSet.organizationId, name: dataSet.originalName })
    .from(dataSet)
    .where(eq(dataSet.storagePath, storagePath))
    .limit(1);

  if (datasetRow) {
    return {
      organizationId: datasetRow.organizationId,
      resourceType: "DATASET",
      resourceId: datasetRow.id,
      displayName: datasetRow.name,
    };
  }

  return null;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { path: segments } = await params;
  if (!segments?.length) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const storagePath = segments.join("/");

  // Containment check. Rather than stripping traversal sequences — which is
  // defeatable by nesting, e.g. "....//" collapsing to "../" — resolve the
  // absolute path and require it to sit inside the upload root.
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  const filePath = path.resolve(uploadRoot, storagePath);

  if (filePath !== uploadRoot && !filePath.startsWith(uploadRoot + path.sep)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Authorisation: the file must be referenced by a record in an organization
  // this user belongs to.
  const owner = await resolveOwner(storagePath);
  if (!owner) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const membership = await getMember(owner.organizationId, session.user.id);
  if (!membership) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let buffer: Buffer;
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return NextResponse.json({ error: "Not found" }, { status: 404 });
    buffer = await readFile(filePath);
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_MAP[ext] ?? "application/octet-stream";
  const downloadName = owner.displayName || path.basename(filePath);

  const disposition = INLINE_TYPES.has(contentType)
    ? `inline; filename="${encodeURIComponent(downloadName)}"`
    : `attachment; filename="${encodeURIComponent(downloadName)}"`;

  // Downloads of laboratory records are themselves auditable events —
  // ISO/IEC 17025 §7.11 and Part 11 §11.10(e) both expect record access to be
  // traceable. Views of inline previews are not logged, to keep the trail
  // readable; explicit downloads are.
  if (!INLINE_TYPES.has(contentType)) {
    await logAuditEvent({
      action: "DOWNLOAD",
      resourceType: owner.resourceType === "SAMPLE_ATTACHMENT" ? "ATTACHMENT" : owner.resourceType,
      resourceId: owner.resourceId,
      organizationId: owner.organizationId,
      metadata: { filename: downloadName, contentType, bytes: buffer.byteLength },
    });
  }

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(buffer.byteLength),
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
      // Defence in depth: stop the browser re-interpreting the declared type,
      // and neutralise any active content inside the response.
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox; style-src 'unsafe-inline'",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
