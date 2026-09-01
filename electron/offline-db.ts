/**
 * Local file-backed cache + outbox for offline mode.
 *
 * Two jobs, kept deliberately separate:
 *
 *  - `cache` mirrors the last data fetched while online, for read-only
 *    viewing when the configured server is unreachable.
 *  - `outbox` holds actions taken while offline. Each entry is a Server
 *    Action name plus its plain-JSON arguments — never a computed result,
 *    never anything that touches the audit chain. Replaying an entry later
 *    means calling the real, already-authenticated action
 *    (src/lib/actions/*.ts) from the renderer, exactly as if the user had
 *    clicked the button with a live connection. That is what keeps every
 *    synced write going through `appendAuditEntry` normally instead of
 *    fabricating audit history for time the app spent offline.
 *
 * Plain JSON on disk rather than an embedded database on purpose: this data
 * is small (a working set of recent records plus a short-lived queue of
 * offline drafts, single writer, no concurrent access), and a JSON file
 * needs no native module — nothing to compile per platform, nothing that can
 * fail to load because a customer's machine lacks a C++ toolchain. Writes
 * are atomic (write to a temp file, then rename) so a crash mid-write cannot
 * corrupt the file.
 */

import fs from "node:fs";
import path from "node:path";

export interface OutboxItem {
  id: number;
  actionName: string;
  args: unknown;
  createdAt: number;
}

interface DiskShape {
  nextOutboxId: number;
  cache: Record<string, Record<string, { value: unknown; cachedAt: number }>>;
  outbox: OutboxItem[];
}

const EMPTY: DiskShape = { nextOutboxId: 1, cache: {}, outbox: [] };

export class OfflineDb {
  private filePath: string;
  private data: DiskShape;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.data = this.load();
  }

  private load(): DiskShape {
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      return { ...EMPTY, ...JSON.parse(raw) };
    } catch {
      return structuredClone(EMPTY);
    }
  }

  private save() {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data), "utf8");
    fs.renameSync(tmpPath, this.filePath);
  }

  cacheSet(resourceType: string, key: string, value: unknown) {
    this.data.cache[resourceType] ??= {};
    this.data.cache[resourceType][key] = { value, cachedAt: Date.now() };
    this.save();
  }

  cacheGet(resourceType: string, key: string): unknown | null {
    return this.data.cache[resourceType]?.[key]?.value ?? null;
  }

  cacheList(resourceType: string): Array<{ key: string; value: unknown; cachedAt: number }> {
    const bucket = this.data.cache[resourceType] ?? {};
    return Object.entries(bucket)
      .map(([key, entry]) => ({ key, value: entry.value, cachedAt: entry.cachedAt }))
      .sort((a, b) => b.cachedAt - a.cachedAt);
  }

  outboxEnqueue(actionName: string, args: unknown): number {
    const id = this.data.nextOutboxId++;
    this.data.outbox.push({ id, actionName, args, createdAt: Date.now() });
    this.save();
    return id;
  }

  outboxList(): OutboxItem[] {
    return [...this.data.outbox].sort((a, b) => a.createdAt - b.createdAt);
  }

  outboxRemove(id: number) {
    this.data.outbox = this.data.outbox.filter((item) => item.id !== id);
    this.save();
  }

  outboxCount(): number {
    return this.data.outbox.length;
  }

  close() {
    // Nothing to release — every mutation already flushed to disk.
  }
}
