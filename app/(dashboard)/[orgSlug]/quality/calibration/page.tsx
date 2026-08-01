import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { equipment } from "@/src/lib/db/schema";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import { CalibrationView } from "@/src/components/quality/calibration-view";

export const metadata: Metadata = { title: "Calibration schedule — Archon" };

export const dynamic = "force-dynamic";

export default async function CalibrationPage({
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

  const instruments = await db
    .select({
      id: equipment.id,
      name: equipment.name,
      model: equipment.model,
      serialNumber: equipment.serialNumber,
      location: equipment.location,
      status: equipment.status,
      requiresCalibration: equipment.requiresCalibration,
      calibrationIntervalMonths: equipment.calibrationIntervalMonths,
      lastCalibrationDate: equipment.lastCalibrationDate,
      nextCalibrationDate: equipment.nextCalibrationDate,
    })
    .from(equipment)
    .where(eq(equipment.organizationId, ctx.organizationId))
    .orderBy(asc(equipment.nextCalibrationDate), asc(equipment.name));

  const now = Date.now();
  const soonMs = 30 * 24 * 60 * 60 * 1000;

  const annotated = instruments.map((i) => {
    const due = i.nextCalibrationDate ? new Date(i.nextCalibrationDate).getTime() : null;
    return {
      ...i,
      calibrationState: !i.requiresCalibration
        ? ("NOT_REQUIRED" as const)
        : due === null
          ? ("UNSCHEDULED" as const)
          : due < now
            ? ("OVERDUE" as const)
            : due - now < soonMs
              ? ("DUE_SOON" as const)
              : ("IN_CALIBRATION" as const),
      daysUntilDue: due === null ? null : Math.ceil((due - now) / (24 * 60 * 60 * 1000)),
    };
  });

  return (
    <CalibrationView
      orgSlug={orgSlug}
      instruments={annotated}
      canManage={ctx.role === "owner" || ctx.role === "admin"}
    />
  );
}
