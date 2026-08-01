import { createHash } from "crypto";
import { getApiKeyByHash, updateApiKeyLastUsed } from "@/src/lib/db/queries/api-framework";
import { NextRequest } from "next/server";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getEntitlements } from "@/src/lib/licence/entitlements";
import { FEATURES } from "@/src/lib/licence/types";
import { checkRateLimit, LIMITS } from "@/src/lib/security/rate-limit";

export async function authenticateApiRequest(req: NextRequest, requiredScope: string) {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) {
    return { error: "Missing Bearer token", status: 401, org: null, key: null };
  }

  const token = auth.slice(7);
  const hash = createHash("sha256").update(token).digest("hex");
  const key = await getApiKeyByHash(hash);

  if (!key || key.status !== "active") {
    return { error: "Invalid or revoked API key", status: 401, org: null, key: null };
  }

  if (key.expiresAt && key.expiresAt < new Date()) {
    return { error: "API key expired", status: 401, org: null, key: null };
  }

  if (!(key.scopes as string[]).includes(requiredScope)) {
    return { error: `Scope '${requiredScope}' required`, status: 403, org: null, key: null };
  }

  const orgSlug = req.nextUrl.searchParams.get("orgSlug");
  if (!orgSlug) {
    return { error: "orgSlug query param required", status: 400, org: null, key: null };
  }

  const org = await getOrganizationBySlug(orgSlug);
  if (!org || org.id !== key.organizationId) {
    return { error: "Organization not found or key mismatch", status: 403, org: null, key: null };
  }

  // The REST API is a licensed capability. Checked here rather than per-route
  // so a new endpoint cannot accidentally ship ungated.
  const entitlements = await getEntitlements(org.id);
  if (!entitlements.features.includes(FEATURES.API)) {
    return {
      error:
        "The Archon REST API requires a Professional licence. " +
        "See your organization's billing settings.",
      status: 402,
      org: null,
      key: null,
    };
  }

  // Per-key rate limiting. Without it a single integration can saturate the
  // database for every other user of the deployment.
  const limit = await checkRateLimit(`api:${key.id}`, LIMITS.API);
  if (!limit.allowed) {
    return {
      error: `Rate limit exceeded. Retry in ${limit.retryAfterSeconds} seconds.`,
      status: 429,
      org: null,
      key: null,
    };
  }

  await updateApiKeyLastUsed(key.id);
  return { error: null, status: 200, org, key };
}
