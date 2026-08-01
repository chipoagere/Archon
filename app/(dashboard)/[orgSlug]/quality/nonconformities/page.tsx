import type { Metadata } from "next";
import { desc, eq, asc } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { capaAction, member, nonconformity, user as userTable } from "@/src/lib/db/schema";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import { NonconformityView } from "@/src/components/quality/nonconformity-view";

export const metadata: Metadata = { title: "Nonconformities & CAPA — Archon" };

export const dynamic = "force-dynamic";

export default async function NonconformitiesPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.QUALITY);

  // Not entitled: render the locked state and load no data. The underlying
  // actions are separately gated server-side.
  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.QUALITY}
        requiredTier="professional"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }

  const [rows, members] = await Promise.all([
    db.query.nonconformity.findMany({
      where: eq(nonconformity.organizationId, ctx.organizationId),
      with: {
        actions: { orderBy: asc(capaAction.createdAt) },
        reporter: true,
        assignee: true,
        verifier: true,
      },
      orderBy: desc(nonconformity.detectedAt),
    }),

    db
      .select({
        userId: member.userId,
        name: userTable.name,
        email: userTable.email,
      })
      .from(member)
      .innerJoin(userTable, eq(member.userId, userTable.id))
      .where(eq(member.organizationId, ctx.organizationId))
      .orderBy(asc(userTable.name)),
  ]);

  return (
    <NonconformityView
      orgSlug={orgSlug}
      nonconformities={rows}
      members={members}
      canVerify={ctx.role === "owner" || ctx.role === "admin"}
    />
  );
}
