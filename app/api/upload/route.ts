import { NextRequest, NextResponse } from "next/server";
import path from "path";
import crypto from "crypto";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment, sampleAttachment } from "@/src/lib/db/schema";
import { getMember } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { resolveResourceOrg } from "@/src/lib/auth/access";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { putObject, StorageError } from "@/src/lib/storage";

/**
 * Attachment ingestion.
 *
 * Every upload must be attributable to an organization the caller belongs to.
 * There is no unattributed upload path: a file that cannot be tied to a tenant
 * is rejected rather than written to a shared "misc" directory where the
 * download route could never authorise it.
 */

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB

/**
 * Extensions accepted for laboratory records. Anything the web server or a
 * browser could be tricked into executing is absent by design.
 */
const ALLOWED_EXTENSIONS = new Set([
  // Documents
  ".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".md",
  ".xls", ".xlsx", ".ods", ".ppt", ".pptx",
  // Images
  ".jpg", ".jpeg", ".png", ".gif", ".webp", ".tif", ".tiff", ".bmp",
  // Video
  ".mp4", ".webm", ".mov", ".avi",
  // Data
  ".csv", ".tsv", ".json", ".xml", ".zip", ".gz", ".7z",
  // Common instrument and bioinformatics formats
  ".fastq", ".fq", ".fasta", ".fa", ".sam", ".bam", ".vcf", ".gb", ".ab1",
  ".mzml", ".raw", ".cdf", ".jdx", ".dx", ".sdf", ".mol", ".cif", ".pdb",
]);

/**
 * Extensions never accepted — server-executable or browser-executable content.
 * Checked against every extension in the filename, so "report.php.pdf" is
 * rejected on the strength of ".php".
 */
const BLOCKED_EXTENSIONS = new Set([
  ".php", ".phtml", ".php3", ".php4", ".php5", ".phar",
  ".js", ".mjs", ".cjs", ".jsp", ".asp", ".aspx", ".cgi", ".pl",
  ".sh", ".bash", ".zsh", ".ps1", ".bat", ".cmd", ".com",
  ".exe", ".dll", ".so", ".dylib", ".msi", ".scr",
  ".html", ".htm", ".xhtml", ".svg", ".swf", ".jar", ".class",
]);

function sanitizeFilename(name: string): string {
  const cleaned = name
    // Strip control characters, which can hide the real extension in a UI.
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    // A leading dot would make the file hidden and can defeat extension checks.
    .replace(/^\.+/, "")
    .slice(0, 200);
  return cleaned || "file";
}

function validateExtension(filename: string): { ok: true; ext: string } | { ok: false; error: string } {
  const lower = filename.toLowerCase();
  const parts = lower.split(".").slice(1).map((p) => `.${p}`);

  for (const part of parts) {
    if (BLOCKED_EXTENSIONS.has(part)) {
      return { ok: false, error: `Files containing "${part}" are not accepted.` };
    }
  }

  const ext = path.extname(lower);
  if (!ext) return { ok: false, error: "File must have an extension." };
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: false, error: `"${ext}" files are not accepted.` };
  }

  return { ok: true, ext };
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const limit = await checkRateLimit(`upload:${session.user.id}`, { limit: 60, windowMs: 60_000 });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const notebookId = (formData.get("notebookId") as string | null) || null;
    const sampleStageId = (formData.get("sampleStageId") as string | null) || null;
    const orgSlug = (formData.get("orgSlug") as string | null) || null;

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "File is empty" }, { status: 400 });
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "File too large (max 100 MB)" }, { status: 413 });
    }

    const extCheck = validateExtension(file.name);
    if (!extCheck.ok) {
      return NextResponse.json({ error: extCheck.error }, { status: 415 });
    }

    // ── Resolve and verify the owning organization ────────────────────────────
    // This is mandatory. Previously an unresolvable organization skipped the
    // membership check entirely, which allowed writes against another tenant's
    // notebook.
    let organizationId: string | null = null;
    let subDir: string;

    if (notebookId) {
      organizationId = await resolveResourceOrg("notebook", notebookId);
      if (!organizationId) return NextResponse.json({ error: "Notebook not found" }, { status: 404 });
      subDir = "notebooks";
    } else if (sampleStageId) {
      organizationId = await resolveResourceOrg("sampleStage", sampleStageId);
      if (!organizationId) return NextResponse.json({ error: "Stage not found" }, { status: 404 });
      subDir = "samples";
    } else if (orgSlug) {
      const org = await getOrganizationBySlug(orgSlug);
      if (!org) return NextResponse.json({ error: "Organization not found" }, { status: 404 });
      organizationId = org.id;
      subDir = "documents";
    } else {
      return NextResponse.json(
        { error: "An upload must reference a notebook, a sample stage, or an organization." },
        { status: 400 },
      );
    }

    const membership = await getMember(organizationId, session.user.id);
    if (!membership) {
      // Do not distinguish "exists but forbidden" from "does not exist".
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // ── Store, partitioned by organization ────────────────────────────────────
    // The filename is a UUID, so the storage path is unguessable and cannot be
    // steered by the uploader; `originalName` carries what the file was called
    // and is only ever used as a download name.
    const uniqueName = `${crypto.randomUUID()}${extCheck.ext}`;
    const originalName = sanitizeFilename(file.name);
    const relativeDir = path.posix.join(subDir, organizationId);
    const storagePath = path.posix.join(relativeDir, uniqueName);

    const bytes = Buffer.from(await file.arrayBuffer());
    try {
      await putObject(storagePath, bytes, file.type || "application/octet-stream");
    } catch (error) {
      console.error("Upload storage write failed:", error);
      return NextResponse.json(
        {
          error:
            error instanceof StorageError
              ? "The file store is not writable. Check this deployment's storage configuration."
              : "Upload failed",
        },
        { status: 500 },
      );
    }

    const fileUrl = `/api/files/${storagePath}`;

    // ── Record ────────────────────────────────────────────────────────────────
    if (notebookId) {
      const [record] = await db
        .insert(attachment)
        .values({
          id: crypto.randomUUID(),
          notebookId,
          filename: uniqueName,
          originalName,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          storagePath,
          uploadedBy: session.user.id,
          createdAt: new Date(),
        })
        .returning();

      await logAuditEvent({
        action: "CREATE",
        resourceType: "ATTACHMENT",
        resourceId: record.id,
        organizationId,
        metadata: { filename: originalName, bytes: file.size, notebookId },
      });

      return NextResponse.json({ success: true, url: fileUrl, attachment: record });
    }

    if (sampleStageId) {
      const [record] = await db
        .insert(sampleAttachment)
        .values({
          id: crypto.randomUUID(),
          sampleStageId,
          filename: uniqueName,
          originalName,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          storagePath,
          uploadedBy: session.user.id,
          createdAt: new Date(),
        })
        .returning();

      await logAuditEvent({
        action: "CREATE",
        resourceType: "ATTACHMENT",
        resourceId: record.id,
        organizationId,
        metadata: { filename: originalName, bytes: file.size, sampleStageId },
      });

      return NextResponse.json({ success: true, url: fileUrl, attachment: record });
    }

    // Organization-scoped document (SOP or dataset). The caller stores the
    // returned URL on its own record, which is what later authorises reads.
    return NextResponse.json({
      success: true,
      url: fileUrl,
      storagePath,
      originalName,
      size: file.size,
      mimeType: file.type || "application/octet-stream",
    });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
