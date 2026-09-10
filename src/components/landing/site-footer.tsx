import Link from "next/link";
import { COMPANY, LEGAL_DOCUMENTS } from "@/src/lib/legal/company";

/**
 * Landing footer.
 *
 * Legal links come from `LEGAL_DOCUMENTS` rather than being listed here, so a
 * document added or renamed in one place appears correctly in both footers.
 */
export function LandingFooter() {
  const sales = COMPANY.email.sales.value;

  return (
    <footer className="border-t">
      <div className="mx-auto w-full max-w-6xl px-6 py-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <p className="text-sm font-semibold">{COMPANY.product}</p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
              The data-integrity and accreditation system for laboratories that cannot use the
              cloud. Built and licensed by {COMPANY.name}.
            </p>
            {sales && (
              <p className="mt-4 text-sm">
                <a
                  href={`mailto:${sales}`}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {sales}
                </a>
              </p>
            )}
          </div>

          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Product
            </p>
            <ul className="mt-3 space-y-2">
              <FooterLink href="/pricing">Pricing</FooterLink>
              <FooterLink href="#integrity">Audit integrity</FooterLink>
              <FooterLink href="#accreditation">Accreditation readiness</FooterLink>
              <FooterLink href="/docs">Documentation</FooterLink>
              <FooterLink href="/signup">Create a laboratory</FooterLink>
              <FooterLink href="/login">Sign in</FooterLink>
            </ul>
          </div>

          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Legal
            </p>
            <ul className="mt-3 space-y-2">
              {LEGAL_DOCUMENTS.map((doc) => (
                <FooterLink key={doc.slug} href={`/legal/${doc.slug}`}>
                  {doc.title}
                </FooterLink>
              ))}
            </ul>
          </div>
        </div>

        <p className="mt-12 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
          &copy; {new Date().getFullYear()} {COMPANY.registeredName.value ?? COMPANY.name}. Archon
          is a product of {COMPANY.name}. Archon helps a laboratory demonstrate compliance; it does
          not confer accreditation, and accreditation decisions rest with your accreditation body.
        </p>
      </div>
    </footer>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        {children}
      </Link>
    </li>
  );
}
