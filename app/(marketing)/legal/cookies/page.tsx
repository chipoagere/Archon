import type { Metadata } from "next";
import Link from "next/link";
import { LegalPlaceholderNotice, LegalMeta } from "@/src/components/marketing/legal-notice";

export const metadata: Metadata = {
  title: "Cookie policy — Archon",
  description: "Archon sets one cookie, to keep you signed in. There is no tracking of any kind.",
};

export default function CookiePolicyPage() {
  return (
    <div className="mk-container mk-legal">
      <LegalMeta updated="1 August 2026" />
      <h1>Cookies</h1>
      <p className="mk-lede">
        Archon sets one cookie. It keeps you signed in. There is no analytics, advertising or
        third-party tracking anywhere in the product or on this site.
      </p>

      <LegalPlaceholderNotice />

      <h2>1. What is set</h2>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Purpose</th>
            <th>Type</th>
            <th>Expires</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>better-auth.session_token</code>
            </td>
            <td>
              Keeps you signed in and identifies your session to the server. Without it you cannot
              stay logged in.
            </td>
            <td>Strictly necessary · first-party</td>
            <td>7 days, refreshed while in use</td>
          </tr>
        </tbody>
      </table>
      <p>
        The cookie is marked <code>HttpOnly</code> (unreadable by scripts), <code>SameSite=Lax</code>{" "}
        (not sent from other sites), and <code>Secure</code> in production (sent only over HTTPS). It
        contains a signed session identifier, not your personal details.
      </p>

      <h2>2. Why we do not ask for consent</h2>
      <p>
        Under the ePrivacy Directive and equivalent rules, cookies that are strictly necessary to
        deliver a service the user has requested do not require consent. A session cookie for a
        system you have deliberately signed in to is the textbook example.
      </p>
      <p>
        We show a notice rather than a consent banner because offering you a &ldquo;reject&rdquo;
        button here would be dishonest: rejecting this cookie means you cannot sign in. If we ever
        add a cookie that is not strictly necessary, we will ask first and it will be off until you
        agree.
      </p>

      <h2>3. What we do not use</h2>
      <ul>
        <li>No analytics cookies — no Google Analytics, Plausible, Matomo or anything similar.</li>
        <li>No advertising or retargeting cookies.</li>
        <li>No session recording or heatmaps.</li>
        <li>No social media pixels or embedded trackers.</li>
        <li>No third-party fonts, scripts or CDNs — the content security policy blocks them.</li>
      </ul>

      <h2>4. Local storage</h2>
      <p>
        This site stores one value in your browser&rsquo;s local storage to remember that you have
        seen the cookie notice, so it does not reappear on every page. It is not a cookie, it is
        never sent to the server, and it holds only a timestamp.
      </p>
      <p>
        Inside the application, local storage is also used to remember interface preferences such as
        whether the sidebar is collapsed. These stay in your browser.
      </p>

      <h2>5. Managing cookies</h2>
      <p>
        You can clear or block cookies in your browser settings. Blocking the session cookie will
        prevent you signing in to Archon, which is the only effect it will have.
      </p>

      <h2>6. Your own deployment</h2>
      <p>
        If you self-host Archon, the session cookie is set by <em>your</em> server on{" "}
        <em>your</em> domain. We never see it. Your own institution&rsquo;s cookie notice applies to
        your users, and you are welcome to reuse this page as a starting point.
      </p>

      <p>
        See also the <Link href="/legal/privacy">privacy policy</Link> and{" "}
        <Link href="/legal/terms">terms of service</Link>.
      </p>
    </div>
  );
}
