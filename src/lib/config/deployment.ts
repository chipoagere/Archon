/**
 * Deployment mode — whether this running instance is a vendor-hosted
 * deployment or a customer's own self-hosted install.
 *
 * Archon is sold both ways: a hosted tier (Quorin runs the infrastructure)
 * and a self-hosted tier (the laboratory runs it on its own infrastructure
 * or Dokploy instance). Confidentiality/data-sovereignty language in the
 * app and in the compliance evidence pack must not unconditionally claim
 * "self-hosted" — that is only true for the self-hosted tier. This module
 * is the single source of truth for which phrasing applies.
 *
 * Set via the `DEPLOYMENT_MODE` env var. Defaults to `"hosted"` — the safer
 * default, since claiming self-hosting when the instance is actually
 * vendor-hosted would be the kind of overstatement this product is sold
 * against making.
 */

export type DeploymentMode = "hosted" | "self-hosted";

export function getDeploymentMode(): DeploymentMode {
  const raw = (process.env.DEPLOYMENT_MODE ?? "hosted").trim().toLowerCase();
  return raw === "self-hosted" ? "self-hosted" : "hosted";
}

/** "this deployment" vs "this self-hosted deployment" — drop-in for the literal phrase this replaces. */
export function deploymentPhrase(): string {
  return getDeploymentMode() === "self-hosted" ? "this self-hosted deployment" : "this deployment";
}
