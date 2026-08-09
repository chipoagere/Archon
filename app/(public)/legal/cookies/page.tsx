import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Cookie Notice",
  description: `The cookies ${COMPANY.product} sets. There are no trackers.`,
};

export default function CookiesPage() {
  return (
    <LegalPage
      title="Cookie Notice"
      lede="Archon sets three cookies. All of them are strictly necessary, none of them track you, and there is no third party involved in any of them."
    >
      <h2 id="summary">1. The short version</h2>
      <LegalCallout>
        <p>
          <strong>
            There are no advertising cookies, no analytics cookies, and no third-party cookies.
          </strong>{" "}
          Archon loads no scripts from anyone else&rsquo;s servers — the Content Security Policy the
          application ships with actively forbids it. That is why you are not being asked to accept
          anything: under the laws that require a consent banner, strictly necessary cookies do not
          need consent, and we set nothing else.
        </p>
      </LegalCallout>

      <h2 id="what-we-set">2. What Archon sets</h2>
      <table>
        <thead>
          <tr>
            <th>Cookie</th>
            <th>Purpose</th>
            <th>Lifetime</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Session token</td>
            <td>
              Keeps you signed in and attributes every action to you. Without it there is no
              authentication, and therefore no attribution — which is the foundation of the audit
              trail. Set <code>HttpOnly</code>, <code>SameSite=Lax</code>, and <code>Secure</code>{" "}
              over HTTPS.
            </td>
            <td>Until sign-out or expiry</td>
          </tr>
          <tr>
            <td>CSRF token</td>
            <td>
              Protects sign-in and other state-changing requests against cross-site request forgery.
            </td>
            <td>Session</td>
          </tr>
          <tr>
            <td>
              <code>sidebar_state</code>
            </td>
            <td>Remembers whether you collapsed the navigation sidebar. Cosmetic.</td>
            <td>7 days</td>
          </tr>
        </tbody>
      </table>
      <p>
        Your theme preference (light or dark) is kept in your browser&rsquo;s local storage rather than in
        a cookie, so it is never transmitted to the server at all.
      </p>

      <h2 id="not-set">3. What Archon does not set</h2>
      <ul>
        <li>No Google Analytics, or any other analytics product.</li>
        <li>No advertising or retargeting pixels.</li>
        <li>No session recording or heatmap tools.</li>
        <li>No social media embeds or share widgets.</li>
        <li>No cross-site tracking of any kind.</li>
      </ul>
      <p>
        A self-hosted deployment that quietly reported to a third party would defeat the reason
        laboratories choose one. The prohibition is enforced in code, not just in policy: the
        application&rsquo;s <code>connect-src</code> policy permits requests to its own origin only.
      </p>

      <h2 id="payments">4. Payment pages</h2>
      <p>
        If you pay for a licence by card or mobile money, the checkout is completed on the payment
        provider&rsquo;s own pages. Those pages are the provider&rsquo;s, and the provider sets its own cookies
        under its own policy — typically including fraud-prevention cookies, which are necessary for
        a payment to be processed at all. We do not control them and they are not set by Archon.
      </p>
      <p>
        Paying by invoice or purchase order involves no payment provider and no such cookies.
      </p>

      <h2 id="control">5. Controlling cookies</h2>
      <p>
        You can delete or block cookies in your browser settings. Blocking the session and CSRF
        cookies will prevent you from signing in to Archon, because there is no other way to
        maintain an authenticated session. Blocking <code>sidebar_state</code> costs you nothing but
        a sidebar that forgets its width.
      </p>

      <h2 id="contact">6. Contact</h2>
      <p>
        Questions: <LegalEmail fact={COMPANY.email.privacy} />. See also our{" "}
        <Link href="/legal/privacy">Privacy Policy</Link>.
      </p>
    </LegalPage>
  );
}
