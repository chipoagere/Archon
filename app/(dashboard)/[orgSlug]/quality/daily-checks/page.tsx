import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { equipment } from "@/src/lib/db/schema";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import {
  getCheckAdherence,
  getCheckBoard,
  toDayString,
} from "@/src/lib/db/queries/instrument-checks";
import { DailyChecksView } from "@/src/components/quality/daily-checks-view";

export const metadata: Metadata = { title: "Daily instrument checks — Archon" };

export const dynamic = "force-dynamic";

export default async function DailyChecksPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.QUALITY);

  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.QUALITY}
        requiredTier="pro"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }

  const canManage = ctx.role === "owner" || ctx.role === "admin";
  const today = toDayString(new Date());

  const [board, adherence, instruments] = await Promise.all([
    // A manager sees retired checks too, so a definition that quietly stopped
    // being recorded is visible rather than simply absent.
    getCheckBoard(ctx.organizationId, today, { includeInactive: canManage }),
    getCheckAdherence(ctx.organizationId, 30),
    db
      .select({
        id: equipment.id,
        name: equipment.name,
        model: equipment.model,
        serialNumber: equipment.serialNumber,
        location: equipment.location,
        status: equipment.status,
      })
      .from(equipment)
      .where(eq(equipment.organizationId, ctx.organizationId))
      .orderBy(asc(equipment.name)),
  ]);

  return (
    <DailyChecksView
      orgSlug={orgSlug}
      today={today}
      board={board}
      adherence={adherence}
      instruments={instruments}
      canManage={canManage}
    />
  );
}
