import type { Metadata } from "next";
import Link from "next/link";
import { DocsPage } from "../docs-shell";
import { LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Deployment",
  description:
    "How a laboratory actually gets a running Archon instance, what your infrastructure needs to provide, and how to self-deploy instead.",
};

export default function DeploymentPage() {
  return (
    <DocsPage
      title="Deployment"
      lede="How a laboratory goes from nothing to a running Archon instance, what your infrastructure needs to provide, and what to do if your IT team wants to run the deployment itself."
    >
      <h2 id="how-it-works">How deployment works today</h2>
      <p>
        Archon isn&rsquo;t a hosted product &mdash; there is no shared Archon cloud to sign up for.
        Every laboratory gets its own instance, running on infrastructure your organization controls:
        a server you already have, a VPS you provision, or hardware physically on-site.{" "}
        {COMPANY.name} deploys and configures that instance for you, at no cost. What you pay for, if
        anything, is the software licence tier itself &mdash; see <Link href="/pricing">Pricing</Link>.
      </p>
      <LegalCallout>
        <p>
          Because every deployment is separate, there is no central Archon login &mdash; your
          laboratory gets its own URL and its own accounts, entirely independent of any other
          laboratory running Archon. See{" "}
          <Link href="/docs#self-hosted">this is a self-hosted deployment</Link> and{" "}
          <Link href="/docs/faq">the FAQ</Link> for what that means for where your data lives.
        </p>
      </LegalCallout>

      <h2 id="requirements">What your infrastructure needs to provide</h2>
      <p>These are pulled directly from what Archon actually requires to run, not rules of thumb:</p>
      <table>
        <thead>
          <tr>
            <th>Requirement</th>
            <th>What Archon needs</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Server</td>
            <td>
              Somewhere Node.js 20+ and PostgreSQL can run &mdash; Linux (the usual choice for a VPS)
              or Windows (for an on-premises install directly on lab hardware). Archon is a standard
              Node.js application; it has no platform-specific dependency.
            </td>
          </tr>
          <tr>
            <td>Database</td>
            <td>
              PostgreSQL 17. Archon is one Node.js process talking to one PostgreSQL database &mdash;
              no Redis, no message broker, nothing else to run alongside it.
            </td>
          </tr>
          <tr>
            <td>Storage</td>
            <td>
              Persistent disk for the PostgreSQL data directory and for uploaded attachments. Both
              need to survive a restart or redeploy &mdash; an ephemeral container filesystem will
              silently lose attachments while the database rows still point at them.
            </td>
          </tr>
          <tr>
            <td>Inbound network</td>
            <td>One HTTP(S) port reachable by your lab&rsquo;s staff. Nothing else needs to be reachable from outside the server.</td>
          </tr>
          <tr>
            <td>Outbound network</td>
            <td>
              None, by default &mdash; Archon makes no outbound call unless you turn one on: SMTP for
              invitation and password-reset emails, or the optional AI assistant, which is off by
              default and stays off unless you explicitly enable it.
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        There&rsquo;s no published minimum CPU or RAM. A single Node process and a single Postgres
        database is a modest footprint, and the right size depends on how much data you store and how
        many people work in it at once &mdash; we size this with you as part of the deployment
        conversation below, rather than publishing one number that&rsquo;s wrong for most labs.
      </p>

      <h2 id="process">From request to running instance</h2>
      <ol>
        <li>
          <strong>Get in touch.</strong> Email <LegalEmail fact={COMPANY.email.sales} /> with a short
          description of your situation &mdash; a VPS you already have, hardware you want it running
          on, or &ldquo;we don&rsquo;t have anything yet, what do you recommend.&rdquo;
        </li>
        <li>
          <strong>We confirm the details.</strong> Server access (or hosting details, if we&rsquo;re
          provisioning it), the domain or address your staff will use, and the email address for the
          first owner account.
        </li>
        <li>
          <strong>We deploy and configure it.</strong> The database, environment configuration and
          initial admin account are set up on the agreed infrastructure.
        </li>
        <li>
          <strong>You get a URL and sign in.</strong> Your laboratory&rsquo;s Archon instance is live
          at its own address, with an owner account ready to invite the rest of your team &mdash; see{" "}
          <Link href="/docs#first-steps">first steps in a new organization</Link>.
        </li>
        <li>
          <strong>A licence key is applied, if you&rsquo;re on a paid tier.</strong> A signed licence
          key is installed once, from Settings &rarr; Billing.
        </li>
      </ol>
      <p>
        How long this takes mostly depends on how quickly infrastructure details come together on
        your side &mdash; the deployment step itself is fast once that&rsquo;s settled. Ask when you
        get in touch if you need a firm date to plan around.
      </p>

      <h2 id="self-deploy">Want your own team to deploy it?</h2>
      <p>
        If your laboratory&rsquo;s IT team wants to run the deployment themselves rather than have{" "}
        {COMPANY.shortName} do it, that&rsquo;s supported. Request access to the Archon repository at{" "}
        <LegalEmail fact={COMPANY.email.sales} /> and mention you want to self-deploy. You get the
        same application every {COMPANY.shortName}-managed instance runs.
      </p>

      <h2 id="self-install">Self-install instructions</h2>
      <p>
        <strong>Coming soon.</strong> The Archon repository is currently private, so step-by-step
        self-install instructions &mdash; prerequisites, environment configuration, running database
        migrations, first-run admin setup, applying a licence key, and backups &mdash; aren&rsquo;t
        published here yet. They&rsquo;ll appear on this page once the repository is public.
      </p>
      <p>
        Until then, an IT team with repository access (see above) gets the equivalent instructions
        directly rather than waiting on this page.
      </p>
    </DocsPage>
  );
}
