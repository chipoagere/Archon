/**
 * Outbound webhook delivery.
 *
 * SECURITY: this deliberately does NOT live in a `"use server"` module.
 *
 * Every exported function in a `"use server"` file is a callable RPC endpoint —
 * Next.js assigns it an action id that is discoverable in the client bundle, and
 * the app has no middleware gating who may invoke one. `fireWebhookEvent` takes
 * an `organizationId` and an arbitrary payload, and signs what it sends with
 * that organization's own HMAC secret. Exposed as an action it let anybody
 * deliver forged, correctly-signed events into any laboratory's downstream
 * systems, which is precisely the trust that signature is supposed to carry.
 *
 * It is an internal helper invoked by already-authorised actions, so it belongs
 * in a plain module where it cannot be reached from the network at all.
 */

import { db } from "@/src/lib/db";
import { apiWebhook, apiWebhookDelivery } from "@/src/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { createHmac } from "crypto";
import { assertSafeOutboundUrl } from "@/src/lib/security/ssrf";

export type WebhookEvent =
  | "sample.created"
  | "sample.updated"
  | "sample.completed"
  | "sample.rejected"
  | "notebook.created"
  | "notebook.finalized"
  | "protocol.executed"
  | "sop.completed"
  | "inventory.low_stock";

export async function fireWebhookEvent(
  organizationId: string,
  event: WebhookEvent,
  payload: Record<string, unknown>
) {
  try {
    const hooks = await db.query.apiWebhook.findMany({
      where: and(
        eq(apiWebhook.organizationId, organizationId),
        eq(apiWebhook.status, "active")
      ),
    });

    const activeHooks = hooks.filter((h) => (h.events as string[]).includes(event));
    if (!activeHooks.length) return;

    const body = JSON.stringify({ event, ...payload, timestamp: new Date().toISOString() });

    await Promise.allSettled(
      activeHooks.map(async (hook) => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "User-Agent": "Archon-Webhook/1.0",
          "X-Archon-Event": event,
        };

        if (hook.secret) {
          const sig = createHmac("sha256", hook.secret).update(body).digest("hex");
          headers["X-Archon-Signature"] = `sha256=${sig}`;
        }

        let statusCode: number | null = null;
        let responseBody: string | null = null;
        let success = false;

        // Re-validate on every delivery, not only at registration time: DNS for
        // an already-approved hostname can be repointed at an internal address
        // after the fact (DNS rebinding).
        const urlCheck = await assertSafeOutboundUrl(hook.url);
        if (!urlCheck.ok) {
          responseBody = `Blocked by outbound policy: ${urlCheck.reason}`;
        } else {
          try {
            const res = await fetch(hook.url, {
              method: "POST",
              headers,
              body,
              redirect: "manual", // A redirect could otherwise land on an internal host.
              signal: AbortSignal.timeout(10_000),
            });
            statusCode = res.status;
            // Cap the stored response so a hostile endpoint cannot fill the database.
            responseBody = (await res.text().catch(() => null))?.slice(0, 2000) ?? null;
            success = res.ok;
          } catch (err) {
            responseBody = err instanceof Error ? err.message : "Network error";
          }
        }

        await db.insert(apiWebhookDelivery).values({
          id: crypto.randomUUID(),
          webhookId: hook.id,
          event,
          payload,
          statusCode,
          responseBody,
          success,
          attemptedAt: new Date(),
        });

        await db.update(apiWebhook)
          .set({
            lastTriggeredAt: new Date(),
            failureCount: success ? 0 : (hook.failureCount ?? 0) + 1,
            status: success || (hook.failureCount ?? 0) < 5 ? hook.status : "error",
            updatedAt: new Date(),
          })
          .where(eq(apiWebhook.id, hook.id));
      })
    );
  } catch (err) {
    console.error("fireWebhookEvent failed:", err);
  }
}
