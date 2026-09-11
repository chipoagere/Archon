import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { COMPANY } from "@/src/lib/legal/company";

/**
 * The landing page's own chrome.
 *
 * Deliberately not the `(public)` document header. That one is a plain shell
 * for pricing and the legal documents; this one carries the section navigation
 * and the two entry points a visitor is actually choosing between. Both read
 * the company from `src/lib/legal/company.ts`, so the naming cannot drift.
 */
export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-6">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="text-base font-semibold tracking-tight">{COMPANY.product}</span>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            by {COMPANY.name}
          </span>
        </Link>

        {/* Five section links plus two buttons do not fit beside the wordmark
            until about 1024px — below that the links wrap onto two lines. */}
        <nav className="ml-auto hidden items-center gap-1 whitespace-nowrap text-sm lg:flex">
          <HeaderLink href="#integrity">Integrity</HeaderLink>
          <HeaderLink href="#accreditation">Accreditation</HeaderLink>
          <HeaderLink href="#sovereignty">Self-hosting</HeaderLink>
          <HeaderLink href="/pricing">Pricing</HeaderLink>
          <HeaderLink href="/docs">Docs</HeaderLink>
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm">
            <Link href="/login">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/signup">Create a laboratory</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

function HeaderLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground"
    >
      {children}
    </Link>
  );
}
