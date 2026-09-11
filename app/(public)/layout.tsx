import Link from "next/link";
import { getSession } from "@/src/lib/auth/get-session";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { COMPANY, LEGAL_DOCUMENTS } from "@/src/lib/legal/company";

/**
 * The pages a signed-out visitor is allowed to see.
 *
 * Archon has no marketing site — "/" sends you to your laboratory or to the
 * login page. But pricing and the legal documents have to be reachable without
 * an account: a procurement officer evaluating the product cannot be asked to
 * register first, and a privacy policy behind a login is not a published
 * privacy policy.
 *
 * So this group is small and deliberately plain. It is a document shell, not a
 * landing page.
 */
export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-6">
          <Link href="/" className="text-sm font-semibold tracking-tight">
            {COMPANY.product}
            <span className="ml-2 hidden text-xs font-normal text-muted-foreground sm:inline">
              by {COMPANY.name}
            </span>
          </Link>

          <nav className="flex items-center gap-1 text-sm">
            <Link
              href="/pricing"
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground"
            >
              Pricing
            </Link>
            <Link
              href="/docs"
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground"
            >
              Docs
            </Link>
            <Link
              href="/blog"
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground"
            >
              Blog
            </Link>
            <Link
              href="/legal"
              className="rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground"
            >
              Legal
            </Link>
            <ThemeToggle className="ml-1" />
            <Button asChild size="sm" className="ml-1">
              <Link href={session ? "/" : "/login"}>
                {session ? "Open Archon" : "Sign in"}
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t">
        <div className="mx-auto w-full max-w-6xl px-6 py-10">
          <div className="flex flex-col gap-8 sm:flex-row sm:justify-between">
            <div className="max-w-sm">
              <p className="text-sm font-semibold">{COMPANY.product}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                The data-integrity and accreditation system for laboratories that cannot use the
                cloud. Built and licensed by {COMPANY.name}.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Legal
              </p>
              <ul className="mt-3 grid gap-1.5 sm:grid-cols-2 sm:gap-x-8">
                {LEGAL_DOCUMENTS.map((doc) => (
                  <li key={doc.slug}>
                    <Link
                      href={`/legal/${doc.slug}`}
                      className="text-sm text-muted-foreground hover:text-foreground"
                    >
                      {doc.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="mt-10 border-t pt-6 text-xs text-muted-foreground">
            &copy; {new Date().getFullYear()} {COMPANY.registeredName.value ?? COMPANY.name}. Archon
            is a product of {COMPANY.name}. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
