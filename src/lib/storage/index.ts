/**
 * Where Archon's files actually live.
 *
 * Everything that stores a file — dataset exports, notebook attachments, sample
 * attachments, SOP documents — goes through here, and every one of them
 * identifies its file by the same `storagePath` string that is written into the
 * database. That string is the file's identity regardless of which backend is
 * holding the bytes, which is what lets a laboratory move between the two
 * without rewriting its records.
 *
 * There are two backends, and the choice is not a preference:
 *
 *   filesystem — the self-hosted path. Files sit under `UPLOAD_DIR` on the
 *                machine running Archon, which is the whole proposition for a
 *                laboratory that bought this to keep its data on its own
 *                hardware. See docs/DATA-SOVEREIGNTY.md.
 *
 *   blob       — the managed path. Vercel's filesystem is read-only outside
 *                /tmp and is wiped between invocations, so `writeFile` there
 *                does not fail loudly at deploy time — it fails at the moment a
 *                scientist tries to save their work, which is the worst
 *                possible time to discover it.
 *
 * Blobs are stored **private**. A public blob URL would be a way to read a
 * laboratory's records without passing the authorisation check in
 * `/api/files/[...path]` and without leaving the audit entry that route writes,
 * which would quietly undo the property this product is sold on. Reads are
 * proxied through that route instead; the extra hop is the point.
 */

import { mkdir, writeFile, readFile, unlink, stat } from "fs/promises";
import path from "path";
import { env } from "@/src/lib/env";

export type StorageBackend = "filesystem" | "blob" | "postgres";

/**
 * Which backend is live.
 *
 * Resolved in order of preference, and each step asks about the thing that
 * actually determines whether writes can succeed:
 *
 *   blob       — a token is present, so the managed store is reachable.
 *                Deriving this from `VERCEL=1` instead would let a deployment
 *                believe it had object storage while holding no credential.
 *
 *   postgres   — no token, and the disk is not writable. This is the fallback
 *                that stops a serverless deployment failing at save time; see
 *                `storedObject` in the schema for why it is a fallback and not
 *                a destination.
 *
 *   filesystem — a real writable disk. The self-hosted path, and the whole
 *                proposition for a laboratory that deployed Archon to keep its
 *                data on its own hardware.
 *
 * `STORAGE_BACKEND` overrides the lot, for a deployment that knows better than
 * this heuristic — a container with a mounted volume, say.
 */
export function storageBackend(): StorageBackend {
  const forced = process.env.STORAGE_BACKEND;
  if (forced === "blob" || forced === "postgres" || forced === "filesystem") {
    return forced;
  }

  if (env.BLOB_READ_WRITE_TOKEN) return "blob";

  // Vercel's filesystem is read-only outside /tmp, and /tmp does not survive
  // between invocations — so there is no disk here worth writing a record to.
  if (process.env.VERCEL) return "postgres";

  return "filesystem";
}

/**
 * Resolve a storage path to an absolute one inside the upload root.
 *
 * Returns null when the result escapes the root. Containment is checked by
 * resolving and comparing rather than by stripping "../", which is defeatable
 * by nesting — "....//" collapses to "../" after one pass.
 */
function resolveLocal(storagePath: string): string | null {
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  const full = path.resolve(uploadRoot, storagePath);
  if (full !== uploadRoot && !full.startsWith(uploadRoot + path.sep)) return null;
  return full;
}

export class StorageError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = "StorageError";
  }
}

/**
 * Write bytes at `storagePath`, overwriting anything already there.
 *
 * Callers generate a UUID filename, so in practice nothing is ever overwritten
 * — but the contract is stated because the blob backend behaves that way and a
 * caller that quietly depended on collision failure would break on one backend
 * and not the other.
 */
export async function putObject(
  storagePath: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  if (storageBackend() === "postgres") {
    const { db } = await import("@/src/lib/db");
    const { storedObject } = await import("@/src/lib/db/schema");
    try {
      await db
        .insert(storedObject)
        .values({ storagePath, bytes: body, contentType, size: body.byteLength })
        // Same overwrite contract as the other two backends. Callers generate a
        // UUID filename so this never fires in practice, but a backend that
        // threw on collision where the others silently replaced would make the
        // choice of backend observable to callers.
        .onConflictDoUpdate({
          target: storedObject.storagePath,
          set: { bytes: body, contentType, size: body.byteLength },
        });
    } catch (error) {
      throw new StorageError("Database object write failed", error);
    }
    return;
  }

  if (storageBackend() === "blob") {
    const { put } = await import("@vercel/blob");
    try {
      await put(storagePath, body, {
        access: "private",
        contentType,
        // The pathname is the record's `storagePath` and is how the file is
        // found again. Letting the SDK append a random suffix would make the
        // stored path and the real one disagree on every single upload.
        addRandomSuffix: false,
        allowOverwrite: true,
        token: env.BLOB_READ_WRITE_TOKEN,
      });
    } catch (error) {
      throw new StorageError("Blob write failed", error);
    }
    return;
  }

  const full = resolveLocal(storagePath);
  if (!full) throw new StorageError("Invalid storage destination");

  try {
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
  } catch (error) {
    throw new StorageError("Filesystem write failed", error);
  }
}

/** Read the bytes at `storagePath`, or null when nothing is there. */
export async function getObject(storagePath: string): Promise<Buffer | null> {
  if (storageBackend() === "postgres") {
    const { db } = await import("@/src/lib/db");
    const { storedObject } = await import("@/src/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    try {
      const [row] = await db
        .select({ bytes: storedObject.bytes })
        .from(storedObject)
        .where(eq(storedObject.storagePath, storagePath))
        .limit(1);
      return row?.bytes ?? null;
    } catch {
      return null;
    }
  }

  if (storageBackend() === "blob") {
    const { get } = await import("@vercel/blob");
    try {
      const result = await get(storagePath, {
        access: "private",
        token: env.BLOB_READ_WRITE_TOKEN,
      });
      if (!result) return null;
      const chunks: Uint8Array[] = [];
      // @ts-expect-error — a web ReadableStream is async-iterable at runtime in
      // Node 18+, which is ahead of the DOM lib types bundled with TypeScript.
      for await (const chunk of result.stream) chunks.push(chunk);
      return Buffer.concat(chunks);
    } catch {
      // A missing blob and an unreachable store are the same thing to the
      // caller: there is nothing to serve. The route above turns this into 404.
      return null;
    }
  }

  const full = resolveLocal(storagePath);
  if (!full) return null;

  try {
    const info = await stat(full);
    if (!info.isFile()) return null;
    return await readFile(full);
  } catch {
    return null;
  }
}

/**
 * Remove the bytes at `storagePath`.
 *
 * Never throws. Callers delete the database row first, which is what actually
 * makes a file unreachable — `/api/files` serves nothing that no record points
 * at. A file left behind is litter; a failed delete that rolls back the row
 * would be a record the laboratory believes it deleted and has not.
 */
export async function deleteObject(storagePath: string): Promise<void> {
  if (storageBackend() === "postgres") {
    const { db } = await import("@/src/lib/db");
    const { storedObject } = await import("@/src/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    try {
      await db.delete(storedObject).where(eq(storedObject.storagePath, storagePath));
    } catch {
      // Already gone, or unreachable. The record is what matters.
    }
    return;
  }

  if (storageBackend() === "blob") {
    const { del } = await import("@vercel/blob");
    try {
      await del(storagePath, { token: env.BLOB_READ_WRITE_TOKEN });
    } catch {
      // Already gone, or the store is unreachable. The record is what matters.
    }
    return;
  }

  const full = resolveLocal(storagePath);
  if (!full) return;

  try {
    await unlink(full);
  } catch {
    // Already gone.
  }
}
