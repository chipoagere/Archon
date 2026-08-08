/**
 * Outbound notifications to a laboratory's Slack / Teams / generic webhooks.
 *
 * SECURITY: this deliberately does NOT live in a `"use server"` module.
 *
 * The function takes an `organizationId` and a message string. Exported as a
 * server action it was an unauthenticated endpoint for posting arbitrary text
 * into any laboratory's internal channels — a phishing primitive that arrives
 * on the channel the lab already trusts.
 *
 * Two things changed on the way here:
 *   1. It is no longer reachable from the network; callers must already be
 *      authorised for the organization.
 *   2. Destination URLs are validated against the outbound policy before use.
 *      They come from stored integration config, which an administrator can set
 *      to anything — including `http://169.254.169.254/` or an internal admin
 *      port — so an unvalidated fetch here is a server-side request forgery
 *      with the lab's own credentials attached.
 */

import type {
  SlackIntegrationConfig,
  TeamsIntegrationConfig,
  WebhookIntegrationConfig,
} from "@/src/lib/db/schema";
import { assertSafeOutboundUrl } from "@/src/lib/security/ssrf";

/** Send a notification to all active Slack/Teams/webhook integrations for an org. */
export async function sendIntegrationNotification(
  organizationId: string,
  message: string,
  payload?: Record<string, unknown>
) {
  const { getOrgIntegrations } = await import("@/src/lib/db/queries/integrations");
  const integrations = await getOrgIntegrations(organizationId);
  const active = integrations.filter((i) => i.status === "active");

  await Promise.allSettled(
    active.map(async (integration) => {
      const config = integration.config as Record<string, string>;

      const target =
        integration.type === "slack"
          ? (config as unknown as SlackIntegrationConfig).webhookUrl
          : integration.type === "teams"
            ? (config as unknown as TeamsIntegrationConfig).webhookUrl
            : integration.type === "zapier" || integration.type === "webhook"
              ? (config as unknown as WebhookIntegrationConfig).url
              : null;

      if (!target) return;

      // Re-validated on every send rather than only at registration: DNS for an
      // approved hostname can be repointed at an internal address afterwards.
      const urlCheck = await assertSafeOutboundUrl(target);
      if (!urlCheck.ok) return;

      const common = {
        method: "POST" as const,
        redirect: "manual" as const,
        signal: AbortSignal.timeout(10_000),
      };

      try {
        if (integration.type === "slack") {
          await fetch(target, {
            ...common,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: message }),
          });
        } else if (integration.type === "teams") {
          await fetch(target, {
            ...common,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              "@type": "MessageCard",
              "@context": "http://schema.org/extensions",
              summary: message,
              sections: [{ activityTitle: message, ...payload }],
            }),
          });
        } else {
          await fetch(target, {
            ...common,
            headers: {
              "Content-Type": "application/json",
              ...(config.secret ? { "X-Webhook-Secret": config.secret } : {}),
            },
            body: JSON.stringify({ message, ...payload, timestamp: new Date().toISOString() }),
          });
        }
      } catch {
        // Silent — a failed notification must not break the main flow.
      }
    })
  );
}
