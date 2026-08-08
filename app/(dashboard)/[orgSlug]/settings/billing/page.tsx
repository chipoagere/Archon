import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { revalidateLicence } from "@/src/lib/licence/entitlements";
import { db } from "@/src/lib/db";
import { licence } from "@/src/lib/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import { BillingView } from "@/src/components/billing/billing-view";

export const metadata: Metadata = { title: "Licence & billing — Archon" };

export const dynamic = "force-dynamic";

export default async function BillingPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await guardLabWide(orgSlug);

  // Billing state is administrative — members do not need to see it.
  if (ctx.role !== "owner" && ctx.role !== "admin") notFound();

  // Re-verify the stored token against the signing key on every visit, so a row
  // edited directly in the database is corrected rather than trusted.
  const revalidated = await revalidateLicence(ctx.organizationId);

  const [current] = await db
    .select()
    .from(licence)
    .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)))
    .orderBy(desc(licence.expiresAt))
    .limit(1);

  return (
    <BillingView
      orgSlug={orgSlug}
      organizationId={ctx.organizationId}
      organizationName={ctx.organizationName}
      entitlements={revalidated.ok ? revalidated.entitlements : ctx.entitlements}
      verificationError={revalidated.ok ? null : revalidated.reason}
      licence={
        current
          ? {
              tier: current.tier,
              issuedAt: current.issuedAt,
              expiresAt: current.expiresAt,
              reference: current.reference,
              note: current.note,
              source: current.source,
            }
          : null
      }
      isOwner={ctx.role === "owner"}
      isAdmin
    />
  );
}
