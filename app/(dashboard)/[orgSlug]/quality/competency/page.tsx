import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { competency, competencyRecord, member, user as userTable } from "@/src/lib/db/schema";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import { CompetencyView } from "@/src/components/quality/competency-view";

export const metadata: Metadata = { title: "Competency matrix — Archon" };

export const dynamic = "force-dynamic";

export default async function CompetencyPage({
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

  const [competencies, members, records] = await Promise.all([
    db
      .select()
      .from(competency)
      .where(eq(competency.organizationId, ctx.organizationId))
      .orderBy(asc(competency.name)),

    db
      .select({
        userId: member.userId,
        role: member.role,
        name: userTable.name,
        email: userTable.email,
      })
      .from(member)
      .innerJoin(userTable, eq(member.userId, userTable.id))
      .where(eq(member.organizationId, ctx.organizationId))
      .orderBy(asc(userTable.name)),

    db
      .select({
        competencyId: competencyRecord.competencyId,
        userId: competencyRecord.userId,
        status: competencyRecord.status,
        assessedAt: competencyRecord.assessedAt,
        assessmentNotes: competencyRecord.assessmentNotes,
        validUntil: competencyRecord.validUntil,
        trainingCompletedAt: competencyRecord.trainingCompletedAt,
      })
      .from(competencyRecord)
      .where(eq(competencyRecord.organizationId, ctx.organizationId)),
  ]);

  // A stored status of COMPETENT past its revalidation date is, in fact,
  // expired. Resolving that here means an authorisation cannot silently persist
  // beyond its validity just because no one ran a job.
  const now = Date.now();
  const resolved = records.map((r) => ({
    ...r,
    effectiveStatus:
      r.status === "COMPETENT" && r.validUntil && new Date(r.validUntil).getTime() < now
        ? "EXPIRED"
        : r.status,
    expiringSoon:
      r.status === "COMPETENT" &&
      !!r.validUntil &&
      new Date(r.validUntil).getTime() >= now &&
      new Date(r.validUntil).getTime() - now < 60 * 24 * 60 * 60 * 1000,
  }));

  return (
    <CompetencyView
      orgSlug={orgSlug}
      competencies={competencies}
      members={members}
      records={resolved}
      canManage={ctx.role === "owner" || ctx.role === "admin"}
      currentUserId={ctx.userId}
    />
  );
}
