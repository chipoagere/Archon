"use client";

import * as React from "react";
import { toast } from "sonner";
import { WifiOff } from "lucide-react";
import { getDesktopBridge, isDesktopApp } from "@/src/lib/offline/bridge";
import { OUTBOX_ACTIONS, isOutboxAction } from "@/src/lib/offline/outbox-registry";

interface OfflineSyncProviderProps {
  userEmail: string;
  orgSlug: string;
  entitlements: {
    tier: string;
    features: string[];
    expiresAt: string | null;
    expired: boolean;
    inGrace: boolean;
    organizationName: string | null;
  };
  children: React.ReactNode;
}

/**
 * Mounted once in the dashboard layout. In a browser tab this renders an
 * offline banner (from `navigator.onLine`) and nothing else — there is
 * nothing local to sync. Inside the desktop app it additionally keeps the
 * entitlements/session cache warm and replays the outbox on reconnect.
 *
 * See src/lib/offline/outbox-registry.ts for what "replay" is allowed to do.
 */
export function OfflineSyncProvider({ userEmail, orgSlug, entitlements, children }: OfflineSyncProviderProps) {
  const [online, setOnline] = React.useState(true);

  React.useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Keep the desktop shell's local snapshot warm on every load where we're
  // actually online — this is what the offline fallback shell reads later.
  React.useEffect(() => {
    if (!isDesktopApp() || !navigator.onLine) return;
    const bridge = getDesktopBridge();
    bridge?.cacheSession({ userEmail, orgSlug });
    bridge?.cacheEntitlements(entitlements);
  }, [userEmail, orgSlug, entitlements]);

  const replayOutbox = React.useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;

    const items = await bridge.outboxList();
    if (items.length === 0) return;

    let synced = 0;
    let failed = 0;
    for (const item of items) {
      if (!isOutboxAction(item.actionName)) {
        // Nothing in the registry can run this — drop it rather than retry
        // forever, and say so, since a silently-stuck outbox item is worse
        // than a dropped one that surfaces in the toast.
        await bridge.outboxRemove(item.id);
        failed++;
        continue;
      }
      try {
        const action = OUTBOX_ACTIONS[item.actionName];
        const result = await (action as (args: unknown) => Promise<unknown>)(item.args);
        if (result && typeof result === "object" && "error" in result && result.error) {
          failed++;
        } else {
          synced++;
        }
        await bridge.outboxRemove(item.id);
      } catch {
        // Leave it queued — a transient failure (server still warming up)
        // should retry on the next reconnect rather than being dropped.
        failed++;
      }
    }

    if (synced > 0) toast.success(`Synced ${synced} offline change${synced === 1 ? "" : "s"}`);
    if (failed > 0) toast.error(`${failed} offline change${failed === 1 ? "" : "s"} could not be synced`);
  }, []);

  React.useEffect(() => {
    if (!isDesktopApp()) return;
    if (online) replayOutbox();
  }, [online, replayOutbox]);

  return (
    <>
      {!online && (
        <div className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
          <WifiOff className="size-3.5" />
          You&apos;re offline — changes you make now will sync automatically once you&apos;re back online.
        </div>
      )}
      {children}
    </>
  );
}
