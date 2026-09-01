import type { Metadata } from "next";
import { DocsPage, CodeBlock } from "../docs-shell";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export const metadata: Metadata = {
  title: "Webhooks",
  description: "Outbound, HMAC-signed event notifications from Archon — event list, payload shape and signature verification.",
};

export default function WebhooksPage() {
  return (
    <DocsPage
      title="Webhooks"
      lede="Archon can notify another system the moment something happens — a sample completes a stage, a notebook entry is finalized — instead of that system having to poll the API."
    >
      <h2 id="set-up">Setting one up</h2>
      <p>
        An owner or admin creates a webhook at{" "}
        <strong>Settings &rarr; Integrations &rarr; Webhooks</strong>: a destination URL, an optional
        signing secret, and which events it should fire on. A <strong>Send test</strong> button
        delivers a <code>ping</code> event immediately, so you can confirm the receiving end before
        anything real depends on it.
      </p>

      <h2 id="events">Events</h2>
      <table>
        <thead><tr><th>Event</th><th>Fires when</th></tr></thead>
        <tbody>
          <tr><td><code>sample.created</code></td><td>A new sample is logged.</td></tr>
          <tr><td><code>sample.updated</code></td><td>A sample&rsquo;s data or stage changes.</td></tr>
          <tr><td><code>sample.completed</code></td><td>A sample finishes its workflow.</td></tr>
          <tr><td><code>notebook.created</code></td><td>A new notebook entry or folder is created.</td></tr>
          <tr><td><code>notebook.finalized</code></td><td>An entry is finalized and signed.</td></tr>
          <tr><td><code>protocol.executed</code></td><td>A protocol run against a sample completes.</td></tr>
          <tr><td><code>sop.completed</code></td><td>An SOP acknowledgement or execution completes.</td></tr>
          <tr><td><code>inventory.low_stock</code></td><td>A stock item crosses its reorder threshold.</td></tr>
        </tbody>
      </table>

      <h2 id="payload">Payload</h2>
      <p>Every delivery is a JSON <code>POST</code> with the event name and timestamp folded into the body:</p>
      <CodeBlock label="Headers">
        {`Content-Type: application/json
User-Agent: Archon-Webhook/1.0
X-Archon-Event: notebook.finalized
X-Archon-Signature: sha256=<hmac hex digest>`}
      </CodeBlock>
      <CodeBlock label="Body">
        {`{
  "event": "notebook.finalized",
  "timestamp": "2026-09-01T14:32:07.000Z",
  "notebookId": "b3d1...",
  "title": "Run 14 — extraction QC"
}`}
      </CodeBlock>

      <h2 id="verify">Verifying the signature</h2>
      <p>
        If you set a signing secret when creating the webhook, every delivery is signed with
        HMAC-SHA256 over the raw request body. Verify it before trusting the payload:
      </p>
      <CodeBlock label="Node.js">
        {`import { createHmac, timingSafeEqual } from "crypto";

function isValidSignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = header.slice(7);
  return (
    expected.length === given.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(given))
  );
}`}
      </CodeBlock>
      <p className="text-sm">
        Compare against the <em>raw</em> request body, before any JSON parsing — re-serializing the
        parsed object is not guaranteed to produce byte-identical output, which would make a valid
        signature look wrong.
      </p>

      <h2 id="delivery">Delivery behaviour</h2>
      <ul>
        <li>
          <strong>10-second timeout.</strong> A slow endpoint counts as a failed delivery rather than
          holding the request open.
        </li>
        <li>
          <strong>No redirects followed.</strong> A <code>3xx</code> response is treated as a failure
          — an attacker-controlled redirect could otherwise be used to reach an internal address.
        </li>
        <li>
          <strong>Auto-pause after 5 consecutive failures.</strong> The webhook is marked{" "}
          <code>error</code> in the dashboard rather than retrying forever against a dead endpoint;
          re-enable it once the destination is fixed.
        </li>
        <li>
          <strong>Delivery history is kept</strong> — status code and response body (capped at 2&nbsp;KB)
          for each attempt, visible from the webhook&rsquo;s row in Settings.
        </li>
        <li>Deliveries for the same event fire in parallel to all active webhooks subscribed to it, not sequentially.</li>
      </ul>

      <LegalCallout>
        <p>
          <strong>Outbound targets are re-validated on every single delivery</strong>, not just when
          the webhook is created — the destination&rsquo;s hostname is resolved and checked against
          loopback, link-local, private and cloud-metadata address ranges each time, which defends
          against a hostname being re-pointed at an internal address after the webhook was approved
          (DNS rebinding). If your deployment restricts webhook destinations to an allowlist
          (<code>WEBHOOK_ALLOWED_HOSTS</code>), your endpoint&rsquo;s host needs to be on it.
        </p>
      </LegalCallout>
    </DocsPage>
  );
}
