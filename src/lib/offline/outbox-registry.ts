/**
 * Actions that may be queued while offline and replayed once reconnected.
 *
 * Deliberately a short, explicit allowlist rather than "any server action":
 * every entry here must be safe to re-run later with no user watching, which
 * rules out anything that finalizes a record, captures an e-signature, or
 * otherwise touches the audit chain in a way that should happen at the
 * moment a human actually did it. Draft creation is safe — it is exactly
 * what `createNotebookAction` already does online, replayed through the same
 * authenticated Server Action, so it is audited normally at sync time.
 *
 * To make another write offline-capable: add it here, and at the call site
 * check `shouldQueueOffline()` (src/lib/offline/bridge.ts) before calling it
 * directly. See src/components/eln/eln-client.tsx for the reference wiring.
 */

import { createNotebookAction } from "@/src/lib/actions/notebooks";

export const OUTBOX_ACTIONS = {
  createNotebookAction,
} as const;

export type OutboxActionName = keyof typeof OUTBOX_ACTIONS;

export function isOutboxAction(name: string): name is OutboxActionName {
  return name in OUTBOX_ACTIONS;
}
