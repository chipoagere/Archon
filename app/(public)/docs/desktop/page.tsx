import type { Metadata } from "next";
import { DocsPage, CodeBlock } from "../docs-shell";
import { LegalCallout } from "@/src/components/legal/legal-shell";
import { Button } from "@/components/ui/button";

const DOWNLOADS = [
  { platform: "win", label: "Download for Windows", sub: ".exe installer" },
  { platform: "mac", label: "Download for macOS", sub: ".dmg — Intel & Apple Silicon" },
  { platform: "linux", label: "Download for Linux", sub: ".AppImage" },
] as const;

const RELEASES_URL = "https://github.com/chipoagere/Archon/releases/latest";

export const metadata: Metadata = {
  title: "Desktop app & offline mode",
  description: "Installing Archon as a native app on Windows, macOS or Linux, and what offline mode does and doesn't do.",
};

export default function DesktopPage() {
  return (
    <DocsPage
      title="Desktop app & offline mode"
      lede="Archon in a browser tab works exactly as before — the desktop app is an additional, optional way to run it: a native window, and the ability to keep working with no connection."
    >
      <h2 id="what-it-is">What the desktop app is</h2>
      <p>
        The desktop app is the same Archon your lab already runs, in a native window instead of a
        browser tab. It doesn&rsquo;t replace your self-hosted deployment or talk to any Archon
        server of ours — on first launch it asks for your lab&rsquo;s Archon URL (the same one you use
        in a browser) and connects to that.
      </p>

      <h2 id="install">Downloads</h2>
      <p>
        Straight from this site — each button below redirects to the current build.
      </p>
      <div className="not-prose grid gap-3 sm:grid-cols-3">
        {DOWNLOADS.map((d) => (
          <Button key={d.platform} asChild variant="outline" className="h-auto flex-col items-start gap-0.5 py-3">
            <a href={`/api/desktop/${d.platform}`}>
              <span className="text-sm font-medium">{d.label}</span>
              <span className="text-xs font-normal text-muted-foreground">{d.sub}</span>
            </a>
          </Button>
        ))}
      </div>
      <p className="text-sm">
        Prefer to see release history and checksums first?{" "}
        <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
          View all releases on GitHub
        </a>{" "}
        — every build published here is the same file GitHub Actions attaches there.
      </p>
      <p className="text-sm">
        These builds aren&rsquo;t code-signed yet, so Windows SmartScreen and macOS Gatekeeper will
        warn on first launch — that&rsquo;s expected until a signing certificate is added, not a sign
        anything is wrong.
      </p>
      <p>
        On first launch, enter your lab&rsquo;s Archon URL once. After that the app opens straight to
        it — sign in exactly as you would in a browser.
      </p>

      <h3>For administrators: publishing a new build</h3>
      <p>
        A release is triggered by pushing a version tag — GitHub Actions
        (<code>.github/workflows/desktop-release.yml</code>) then builds all three installers in
        parallel, attaches them to the matching GitHub Release, and uploads a version-less copy of
        each to Vercel Blob — which is what the buttons above actually redirect to.
      </p>
      <CodeBlock>{`git tag v0.1.0\ngit push origin v0.1.0`}</CodeBlock>
      <p className="text-sm">
        The same-site download buttons need a <code>DESKTOP_BLOB_TOKEN</code> repo secret in GitHub
        Actions (Settings &rarr; Secrets and variables &rarr; Actions), from a Vercel Blob store
        created specifically for this — <strong>not</strong> the deployment&rsquo;s existing
        <code>BLOB_READ_WRITE_TOKEN</code>, which is scoped to private laboratory attachments and
        will correctly refuse a public upload. Create a second Blob store in the Vercel
        dashboard&rsquo;s Storage tab that allows public access, and use its token here. Without it,
        the GitHub Release still gets published; only the on-site buttons stay dark until it&rsquo;s
        added.
      </p>

      <h2 id="offline">Offline mode</h2>
      <p>
        If your connection drops — a field site with no signal, a laptop between networks — the
        desktop app doesn&rsquo;t just show an error. Three things keep working:
      </p>
      <ul>
        <li>
          <strong>Your licence stays recognized.</strong> Archon licence keys are verified with
          offline cryptography (Ed25519) with no server call at all, online or off — the desktop app
          simply keeps that recognition available with no connection.
        </li>
        <li>
          <strong>Your last-known session and lab context stay visible</strong> in the offline
          fallback screen, so the app doesn&rsquo;t look broken — it tells you it&rsquo;s offline and
          what will happen next.
        </li>
        <li>
          <strong>New draft records queue locally</strong> and sync automatically the moment the app
          can reach your server again — the same authenticated action runs as if you&rsquo;d had a
          connection the whole time, so it&rsquo;s recorded in the audit trail normally, at the moment
          it actually syncs.
        </li>
      </ul>

      <LegalCallout>
        <p>
          <strong>What offline mode deliberately does not do:</strong> finalize a notebook entry,
          capture an electronic signature, or write to the audit trail directly. Archon&rsquo;s
          tamper-evident hash chain is appended to in one place, on the server, inside a database
          lock that guarantees entries can never fork or race — that guarantee is the whole point of
          the product, and it isn&rsquo;t something a laptop with no connection can safely reproduce.
          Anything that touches it needs a live connection, by design, in the browser and the desktop
          app alike.
        </p>
      </LegalCallout>

      <h2 id="licence-keys">Offline licence keys</h2>
      <p>
        Archon licences were built to work with no internet access from day one — a laboratory
        deployment might sit behind a firewall with no outbound connection at all. A licence key is a
        signed token your administrator installs once (Settings &rarr; Billing &rarr; Install a
        licence key); verifying it is pure cryptography against a public key that ships with Archon,
        never a phone-home call. The same key, and the same verification, works identically whether
        you&rsquo;re in a browser or the desktop app, connected or not.
      </p>

      <CodeBlock label="What a licence key looks like">
        {`eyJ2IjoxLCJvcmciOiI4YjZm...  .  MEUCIQDx7z...\n(base64url payload)          (base64url Ed25519 signature)`}
      </CodeBlock>

      <h2 id="not-yet">Not yet built</h2>
      <p>
        Offline mode currently covers new draft records created in the Electronic Lab Notebook. Full
        offline read access to samples and protocols, and offline queuing for those modules, follow
        the same mechanism and are on the roadmap — ask your administrator if your lab needs a
        specific workflow prioritized.
      </p>
    </DocsPage>
  );
}
