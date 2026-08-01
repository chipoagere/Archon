import type { Metadata } from "next";
import Link from "next/link";
import { Archivo, IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { getSession } from "@/src/lib/auth/get-session";
import { CookieNotice } from "@/src/components/marketing/cookie-notice";
import "./marketing.css";

/**
 * Typefaces are self-hosted by next/font, which matters here: the Content
 * Security Policy sets `font-src 'self'`, so a CDN-linked webfont would simply
 * fail to load. The build inlines them instead.
 *
 * Archivo carries the display voice — a grotesque with enough weight to feel
 * like signage on an instrument. IBM Plex Sans and Mono do the reading and the
 * data; Plex comes out of an engineering house and looks it, which is the
 * register this audience works in.
 */
const display = Archivo({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const body = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Archon — prove your laboratory records have not been altered",
  description:
    "Self-hosted electronic lab notebook and accreditation system for laboratories working to ISO/IEC 17025, GLP and 21 CFR Part 11. Tamper-evident records, one-click assessor evidence packs, and no data leaving your building.",
  openGraph: {
    title: "Archon — the accreditation system for laboratories that cannot use the cloud",
    description:
      "Tamper-evident audit trails, continuous accreditation readiness, and assessor evidence packs. Self-hosted, so nothing leaves your building.",
    type: "website",
  },
};

export default async function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  return (
    <div className={`${display.variable} ${body.variable} ${mono.variable} mk-root`}>
      <header className="mk-nav">
        <div className="mk-container mk-nav-inner">
          <Link href="/" className="mk-wordmark" aria-label="Archon home">
            Archon
          </Link>

          <nav className="mk-nav-links" aria-label="Main">
            <Link href="/#integrity">Integrity</Link>
            <Link href="/#evidence">Evidence</Link>
            <Link href="/#frameworks">Frameworks</Link>
            <Link href="/pricing">Pricing</Link>
          </nav>

          <div className="mk-nav-actions">
            {session ? (
              <Link href="/onboarding" className="mk-btn mk-btn-primary">
                Open Archon
              </Link>
            ) : (
              <>
                <Link href="/login" className="mk-btn mk-btn-ghost">
                  Sign in
                </Link>
                <Link href="/signup" className="mk-btn mk-btn-primary">
                  Start free
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main">{children}</main>

      <footer className="mk-footer">
        <div className="mk-container mk-footer-grid">
          <div>
            <div className="mk-wordmark mk-footer-mark">Archon</div>
            <p className="mk-footer-blurb">
              Electronic lab notebook and accreditation system. Self-hosted, so your records stay
              where your policy requires them.
            </p>
          </div>

          <nav aria-label="Product">
            <h2 className="mk-footer-heading">Product</h2>
            <Link href="/#integrity">Record integrity</Link>
            <Link href="/#evidence">Evidence packs</Link>
            <Link href="/#frameworks">Frameworks assessed</Link>
            <Link href="/#sovereignty">Data sovereignty</Link>
            <Link href="/pricing">Pricing</Link>
          </nav>

          <nav aria-label="Legal">
            <h2 className="mk-footer-heading">Legal</h2>
            <Link href="/legal/terms">Terms of service</Link>
            <Link href="/legal/privacy">Privacy policy</Link>
            <Link href="/legal/cookies">Cookies</Link>
            <Link href="/legal/dpa">Data processing</Link>
          </nav>

          <nav aria-label="Account">
            <h2 className="mk-footer-heading">Account</h2>
            <Link href="/login">Sign in</Link>
            <Link href="/signup">Create an account</Link>
          </nav>
        </div>

        <div className="mk-container mk-footer-base">
          <span>&copy; {new Date().getFullYear()} Archon</span>
          <span className="mk-mono">
            Clause references are to ISO/IEC 17025:2017 and 21 CFR Part 11
          </span>
        </div>
      </footer>

      <CookieNotice />
    </div>
  );
}
