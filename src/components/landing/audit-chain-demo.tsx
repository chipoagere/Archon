"use client";

import { useCallback, useEffect, useState } from "react";
import { IconAlertTriangle, IconCheck, IconRotate } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/src/lib/utils";

/**
 * The audit chain, demonstrated rather than described.
 *
 * This is the one claim Archon is actually sold on, so the landing page shows
 * the mechanism instead of asserting it. The hashes on screen are genuine —
 * computed in the visitor's browser with SHA-256 over the rows as displayed,
 * linked exactly the way `src/lib/audit/chain.ts` links them:
 *
 *     entryHash[n] = SHA256( previousHash[n] || canonical(entry[n]) )
 *
 * ## Why the sealed hashes never move
 *
 * The obvious way to build this — rewrite the record, then recompute every hash
 * after it — is subtly the wrong demonstration. A chain recomputed end to end
 * is internally consistent again, which is the opposite of the point.
 *
 * What actually happens is what `verifyChain` does: the stored hashes stay
 * exactly as they were sealed, verification walks the log recomputing as it
 * goes, and the recomputation diverges from the stored value at the altered
 * entry. So the sealed column here is fixed evidence, the recomputed value is
 * what verification derives today, and the disagreement between them is the
 * detection. Everything after the break is chained to the sealed value and can
 * no longer be re-verified.
 *
 * The scenario is chosen deliberately. Editing a result *after* the notebook
 * entry was signed is the exact failure an assessor is looking for, and the one
 * a plain notebook cannot rule out.
 */

interface AuditRow {
  index: number;
  action: string;
  actor: string;
  at: string;
  detail: string;
}

/** The entry the demo lets you rewrite, and what it gets rewritten to. */
const TAMPER_INDEX = 1043;
const ORIGINAL_DETAIL = "Result recorded — 4.82 mg/L";
const TAMPERED_DETAIL = "Result recorded — 5.90 mg/L";

const RECORDS: readonly AuditRow[] = [
  {
    index: 1041,
    action: "sample.created",
    actor: "T. Mudimu",
    at: "08:12",
    detail: "Sample AB-4471 registered",
  },
  {
    index: 1042,
    action: "notebook.created",
    actor: "T. Mudimu",
    at: "09:03",
    detail: "Assay run 12 — plate A",
  },
  {
    index: TAMPER_INDEX,
    action: "notebook.updated",
    actor: "R. Chikafu",
    at: "09:41",
    detail: ORIGINAL_DETAIL,
  },
  {
    index: 1044,
    action: "notebook.finalized",
    actor: "R. Chikafu",
    at: "09:58",
    detail: "Signed — author, e-signature",
  },
  {
    index: 1045,
    action: "sample.completed",
    actor: "T. Mudimu",
    at: "10:15",
    detail: "Sample AB-4471 released",
  },
];

interface Link extends AuditRow {
  previousHash: string | null;
  entryHash: string;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Keys are emitted in sorted order to mirror `canonicalize()` on the server,
 * where deterministic serialization is what makes two logically identical
 * records hash identically.
 */
function canonical(record: AuditRow): string {
  return JSON.stringify({
    action: record.action,
    actor: record.actor,
    at: record.at,
    detail: record.detail,
    index: record.index,
  });
}

/** "GENESIS" stands in for the null predecessor, exactly as computeEntryHash does. */
function entryInput(previousHash: string | null, record: AuditRow): string {
  return (previousHash ?? "GENESIS") + canonical(record);
}

async function sealChain(records: readonly AuditRow[]): Promise<Link[]> {
  const chain: Link[] = [];
  let previousHash: string | null = null;

  for (const record of records) {
    const entryHash = await sha256Hex(entryInput(previousHash, record));
    chain.push({ ...record, previousHash, entryHash });
    previousHash = entryHash;
  }

  return chain;
}

/** First 10 and last 6 hex characters — enough to compare by eye, not by scroll. */
function abbreviate(hash: string | null): string {
  if (!hash) return "genesis";
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

export function AuditChainDemo() {
  /** The chain as it was written. These values never change — that is the point. */
  const [sealed, setSealed] = useState<Link[] | null>(null);
  /** What verification derives for the altered entry today. Null while intact. */
  const [recomputed, setRecomputed] = useState<string | null>(null);
  /** crypto.subtle is unavailable outside a secure context; say so rather than fake it. */
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (typeof crypto === "undefined" || !crypto.subtle) {
      setUnavailable(true);
      return;
    }

    let live = true;
    sealChain(RECORDS)
      .then((chain) => live && setSealed(chain))
      .catch(() => live && setUnavailable(true));

    return () => {
      live = false;
    };
  }, []);

  const tampered = recomputed !== null;

  const rewrite = useCallback(async () => {
    if (!sealed) return;

    const target = sealed.find((row) => row.index === TAMPER_INDEX);
    if (!target) return;

    // Only this entry's hash is recomputed. Every later entry keeps the hash it
    // was sealed with, because nothing rewrote them — which is precisely why
    // the chain stops verifying here.
    setRecomputed(
      await sha256Hex(entryInput(target.previousHash, { ...target, detail: TAMPERED_DETAIL })),
    );
  }, [sealed]);

  if (unavailable) {
    return (
      <div className="rounded-xl border bg-muted/20 p-6 text-sm leading-relaxed text-muted-foreground">
        This demonstration computes SHA-256 in the browser and needs a secure connection to run.
        The mechanism it shows is described in full in the security statement.
      </div>
    );
  }

  return (
    <figure className="overflow-hidden rounded-xl border bg-card">
      <figcaption className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            audit_log
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold">Chain verification</p>
        </div>

        <span
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
            tampered
              ? "border-red-500/30 bg-red-500/10 text-red-700"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700",
          )}
        >
          {tampered ? (
            <>
              <IconAlertTriangle className="size-3.5" aria-hidden />
              Failed at {TAMPER_INDEX}
            </>
          ) : (
            <>
              <IconCheck className="size-3.5" aria-hidden />
              Verified
            </>
          )}
        </span>
      </figcaption>

      <ol className="divide-y">
        {(sealed ?? RECORDS.map((r) => ({ ...r, previousHash: null, entryHash: "" }))).map((row) => {
          const rewritten = tampered && row.index === TAMPER_INDEX;
          const unverifiable = tampered && row.index > TAMPER_INDEX;
          const pending = !row.entryHash;

          return (
            <li
              key={row.index}
              className={cn(
                "border-l-2 px-4 py-3 transition-colors",
                rewritten && "border-l-red-500 bg-red-500/[0.05]",
                unverifiable && "border-l-red-500/40 bg-red-500/[0.02]",
                !rewritten && !unverifiable && "border-l-transparent",
              )}
            >
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {row.index}
                </span>
                <span className="font-mono text-xs font-medium">{row.action}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">{row.at}</span>
              </div>

              <p
                className={cn(
                  "mt-1 text-sm",
                  rewritten ? "font-medium text-red-700" : "text-muted-foreground",
                )}
              >
                {rewritten ? TAMPERED_DETAIL : row.detail}
                <span className="text-muted-foreground"> · {row.actor}</span>
              </p>

              <dl
                className={cn(
                  "mt-2 space-y-0.5 font-mono text-[11px] leading-relaxed",
                  unverifiable && "opacity-55",
                )}
              >
                <HashLine label="prev" value={pending ? null : abbreviate(row.previousHash)} />
                <HashLine
                  label={rewritten ? "sealed" : "hash"}
                  value={pending ? null : abbreviate(row.entryHash)}
                  struck={rewritten}
                />
                {rewritten && (
                  <HashLine label="now" value={abbreviate(recomputed)} tone="broken" />
                )}
              </dl>

              {rewritten && (
                <p className="mt-2 text-xs font-medium leading-relaxed text-red-700">
                  Recomputed hash does not match the value sealed at the time of writing.
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="border-t bg-muted/30 px-4 py-4">
        <Button
          type="button"
          variant={tampered ? "default" : "outline"}
          size="sm"
          className="w-full"
          disabled={!sealed}
          onClick={() => (tampered ? setRecomputed(null) : void rewrite())}
        >
          {tampered ? (
            <>
              <IconRotate className="size-4" aria-hidden />
              Restore the original result
            </>
          ) : (
            <>Rewrite the result on entry {TAMPER_INDEX}</>
          )}
        </Button>

        <p aria-live="polite" className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {tampered ? (
            <>
              Editing the row changed what it hashes to, but not the hash sealed when it was
              written. Entries {TAMPER_INDEX + 1} and after are chained to the sealed value, so they
              can no longer be re-verified either. Restoring the chain means restoring the record.
            </>
          ) : (
            <>
              Real SHA-256, computed in your browser over the rows above. Archon links every audit
              entry to its predecessor the same way, so an altered record cannot be made to fit back
              in.
            </>
          )}
        </p>
      </div>
    </figure>
  );
}

function HashLine({
  label,
  value,
  tone,
  struck,
}: {
  label: string;
  value: string | null;
  tone?: "broken";
  struck?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <dt className="w-12 shrink-0 text-muted-foreground/70">{label}</dt>
      <dd
        className={cn(
          "truncate",
          tone === "broken" ? "text-red-600" : "text-muted-foreground",
          struck && "line-through decoration-muted-foreground/40",
        )}
      >
        {value ?? "computing…"}
      </dd>
    </div>
  );
}
