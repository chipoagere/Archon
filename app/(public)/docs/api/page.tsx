import type { Metadata } from "next";
import Link from "next/link";
import { DocsPage, CodeBlock } from "../docs-shell";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export const metadata: Metadata = {
  title: "API reference",
  description: "Archon's REST API v1 — authentication, endpoints, rate limits and error codes for connecting other systems.",
};

export default function ApiReferencePage() {
  return (
    <DocsPage
      title="API reference"
      lede="A versioned REST API for pulling lab data into other systems, and pushing it in from instruments and scripts. Requires a Professional licence or higher."
    >
      <h2 id="auth">Authentication</h2>
      <p>
        Every request carries a scoped API key as a Bearer token, plus the target organization&rsquo;s
        slug as a query parameter. An owner or admin creates keys at{" "}
        <strong>Settings &rarr; Integrations &rarr; API Keys</strong> — the plaintext key is shown
        exactly once at creation and only its hash is stored, so if it&rsquo;s lost, revoke it and
        issue a new one rather than trying to recover it.
      </p>
      <CodeBlock label="Every request">
        {`GET /api/v1/samples?orgSlug=my-lab HTTP/1.1
Authorization: Bearer ak_3f9c...`}
      </CodeBlock>
      <p>
        Keys are scoped at creation to exactly the resources they need —{" "}
        <code>samples:read</code>, <code>samples:write</code>, <code>notebooks:read</code>,{" "}
        <code>protocols:read</code>. A request whose key lacks the scope an endpoint requires gets{" "}
        <code>403</code>, not a partial response.
      </p>

      <h2 id="base-url">Base URL</h2>
      <CodeBlock>{`https://<your-archon-deployment>/api/v1`}</CodeBlock>
      <p>
        There is no shared Archon API host — every laboratory&rsquo;s API lives at its own
        self-hosted deployment&rsquo;s origin, same as the rest of the application.
      </p>

      <h2 id="endpoints">Endpoints</h2>

      <h3>Samples</h3>
      <table>
        <thead>
          <tr><th>Method</th><th>Path</th><th>Scope</th><th>Description</th></tr>
        </thead>
        <tbody>
          <tr><td><code>GET</code></td><td><code>/api/v1/samples</code></td><td><code>samples:read</code></td><td>List samples in the organization.</td></tr>
          <tr><td><code>POST</code></td><td><code>/api/v1/samples</code></td><td><code>samples:write</code></td><td>Create a sample.</td></tr>
        </tbody>
      </table>

      <h3>Notebooks</h3>
      <table>
        <thead>
          <tr><th>Method</th><th>Path</th><th>Scope</th><th>Description</th></tr>
        </thead>
        <tbody>
          <tr><td><code>GET</code></td><td><code>/api/v1/notebooks</code></td><td><code>notebooks:read</code></td><td>List non-archived notebook entries.</td></tr>
        </tbody>
      </table>
      <p className="text-sm">
        Notebook entries can only be created and finalized through the application itself, never the
        API — finalization captures an electronic signature from an authenticated person, which an
        API key cannot stand in for.
      </p>

      <h3>Protocols</h3>
      <table>
        <thead>
          <tr><th>Method</th><th>Path</th><th>Scope</th><th>Description</th></tr>
        </thead>
        <tbody>
          <tr><td><code>GET</code></td><td><code>/api/v1/protocols</code></td><td><code>protocols:read</code></td><td>List protocol templates, org-specific and global.</td></tr>
        </tbody>
      </table>

      <p>Every list endpoint returns the same envelope:</p>
      <CodeBlock label="Response shape">
        {`{
  "data": [ /* array of records */ ],
  "meta": {
    "count": 42,
    "orgSlug": "my-lab"
  }
}`}
      </CodeBlock>

      <CodeBlock label="Example — list samples">
        {`curl "https://archon.yourlab.org/api/v1/samples?orgSlug=my-lab" \\
  -H "Authorization: Bearer ak_3f9c..."`}
      </CodeBlock>

      <h2 id="rate-limits">Rate limits</h2>
      <p>
        <strong>300 requests per minute, per key</strong> — the same limit for reads and writes,
        tracked per key rather than per organization. Over the limit, a request gets{" "}
        <code>429</code> with the number of seconds to wait named in the JSON error message.
      </p>

      <h2 id="errors">Error codes</h2>
      <table>
        <thead><tr><th>Status</th><th>Meaning</th></tr></thead>
        <tbody>
          <tr><td><code>400</code></td><td>Missing or invalid parameters (e.g. no <code>orgSlug</code>).</td></tr>
          <tr><td><code>401</code></td><td>Missing, invalid, revoked or expired Bearer token.</td></tr>
          <tr><td><code>402</code></td><td>This organization&rsquo;s licence doesn&rsquo;t include API access — needs Professional or higher.</td></tr>
          <tr><td><code>403</code></td><td>Key lacks the required scope, or the key belongs to a different organization than <code>orgSlug</code>.</td></tr>
          <tr><td><code>404</code></td><td>Resource not found.</td></tr>
          <tr><td><code>429</code></td><td>Rate limit exceeded.</td></tr>
          <tr><td><code>500</code></td><td>Internal server error.</td></tr>
        </tbody>
      </table>

      <h2 id="sensors">Sensor / device endpoints</h2>
      <p>
        Environmental monitoring devices (temperature, humidity probes, etc.) use a separate,
        simpler authentication scheme — a per-device token, not an org API key — because a sensor in
        the field can&rsquo;t manage a scoped key the way an integration does.
      </p>
      <table>
        <thead>
          <tr><th>Method</th><th>Path</th><th>Auth</th><th>Description</th></tr>
        </thead>
        <tbody>
          <tr><td><code>GET</code></td><td><code>/api/v1/monitor/config</code></td><td>Device token</td><td>Device polls for its sampling interval and alert thresholds.</td></tr>
          <tr><td><code>POST</code></td><td><code>/api/v1/monitor/ingest</code></td><td>Device token</td><td>Submit readings — <code>{`{ readings: [{ parameter, value }], firmwareVersion?, signalStrength?, batteryPercent? }`}</code>. Rate-limited to 120/min per device.</td></tr>
        </tbody>
      </table>
      <p className="text-sm">
        A device token looks like <code>ark_dev_...</code> and is issued per sensor from{" "}
        Compliance &rarr; Environmental Monitoring — it is not the same credential as an API key and
        isn&rsquo;t interchangeable with one.
      </p>

      <LegalCallout>
        <p>
          Pulling data <em>from</em> another system (a LIMS, an SSO server) for compliance checking is
          a different, read-only mechanism — see{" "}
          <Link href="/docs/guide#compliance">Connected Systems</Link> in the lab workflow guide. The
          API described on this page is for pushing data into Archon or pulling it out
          programmatically; connected systems is Archon reaching out to interrogate something else.
        </p>
      </LegalCallout>

      <h2 id="webhooks-see-also">Need events pushed to you instead?</h2>
      <p>
        Polling an endpoint isn&rsquo;t the only option — see <Link href="/docs/webhooks">Webhooks</Link>{" "}
        for outbound, HMAC-signed notifications the moment something happens in Archon.
      </p>
    </DocsPage>
  );
}
