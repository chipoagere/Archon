"use server";

import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { sample, specimenLocation, storageUnit } from "@/src/lib/db/schema";
import { tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";

/**
 * Finding a specimen.
 *
 * A freezer is a tree — building, room, freezer, rack, box, position — and the
 * only question anyone actually asks of it is "where is this vial". Answering
 * that with a unit name alone is useless: you need the whole path, because the
 * person is standing in a corridor deciding which door to open.
 */

export interface StoragePathSegment {
  id: string;
  name: string;
  type: string;
}

export interface SpecimenHit {
  locationId: string;
  sampleId: string;
  externalId: string;
  position: string | null;
  storedAt: string;
  storedByName: string | null;
  /** Root-first, so it reads the way you would walk it. */
  path: StoragePathSegment[];
  unitId: string;
  unitName: string;
  temperature: string | null;
}

/**
 * Walk up the parent chain.
 *
 * Depth is capped: `parentId` is a self-reference with no database constraint
 * preventing a cycle, and a mis-edited hierarchy would otherwise hang the
 * request rather than return a slightly wrong path.
 */
async function buildPath(
  unitId: string,
  unitsById: Map<string, { id: string; name: string; type: string; parentId: string | null }>,
): Promise<StoragePathSegment[]> {
  const path: StoragePathSegment[] = [];
  let current: string | null = unitId;
  let guard = 0;

  while (current && guard++ < 20) {
    const unit = unitsById.get(current);
    if (!unit) break;
    path.unshift({ id: unit.id, name: unit.name, type: unit.type });
    current = unit.parentId;
  }

  return path;
}

/**
 * Search for stored specimens by sample identifier or position.
 *
 * Returns the full storage path for each hit, so the answer is directional
 * rather than a name to go and look up separately.
 */
export async function findSpecimenAction(orgSlug: string, query: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const term = query.trim();
  if (term.length < 1) return { success: true as const, data: [] as SpecimenHit[] };

  const units = await db.query.storageUnit.findMany({
    where: eq(storageUnit.organizationId, access.ctx.organizationId),
    columns: { id: true, name: true, type: true, parentId: true, temperature: true },
  });

  const unitsById = new Map(units.map((u) => [u.id, u]));
  const unitIds = new Set(units.map((u) => u.id));
  if (unitIds.size === 0) return { success: true as const, data: [] as SpecimenHit[] };

  const rows = await db.query.specimenLocation.findMany({
    where: isNull(specimenLocation.removedAt),
    with: {
      sample: { columns: { id: true, externalId: true } },
      storer: { columns: { name: true } },
    },
    limit: 500,
  });

  const lower = term.toLowerCase();

  const hits: SpecimenHit[] = [];
  for (const row of rows) {
    // Scoped in application code because the location table has no
    // organizationId of its own; the unit set above is the tenant boundary.
    if (!unitIds.has(row.storageUnitId)) continue;

    const externalId = row.sample?.externalId ?? "";
    const matches =
      externalId.toLowerCase().includes(lower) ||
      (row.position ?? "").toLowerCase().includes(lower);
    if (!matches) continue;

    const unit = unitsById.get(row.storageUnitId);
    hits.push({
      locationId: row.id,
      sampleId: row.sampleId,
      externalId,
      position: row.position,
      storedAt: new Date(row.storedAt).toISOString(),
      storedByName: row.storer?.name ?? null,
      path: await buildPath(row.storageUnitId, unitsById),
      unitId: row.storageUnitId,
      unitName: unit?.name ?? "Unknown",
      temperature: unit?.temperature ?? null,
    });

    if (hits.length >= 50) break;
  }

  return { success: true as const, data: hits };
}

export interface BoxMap {
  unitId: string;
  unitName: string;
  unitType: string;
  temperature: string | null;
  rows: number;
  columns: number;
  path: StoragePathSegment[];
  occupied: {
    position: string;
    sampleId: string;
    externalId: string;
    locationId: string;
    storedAt: string;
  }[];
  /** Specimens stored in this unit without a position recorded. */
  unpositioned: {
    locationId: string;
    sampleId: string;
    externalId: string;
    storedAt: string;
  }[];
}

/**
 * The contents of one unit, laid out as a grid.
 *
 * Falls back to a 9×9 box when no layout is recorded — the most common
 * cryovial box — so the map is drawable before anyone has configured anything.
 */
export async function getBoxMapAction(orgSlug: string, unitId: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const unit = await db.query.storageUnit.findFirst({
    where: and(
      eq(storageUnit.id, unitId),
      eq(storageUnit.organizationId, access.ctx.organizationId),
    ),
  });
  if (!unit) return { error: "Storage unit not found" };

  const allUnits = await db.query.storageUnit.findMany({
    where: eq(storageUnit.organizationId, access.ctx.organizationId),
    columns: { id: true, name: true, type: true, parentId: true },
  });
  const unitsById = new Map(allUnits.map((u) => [u.id, u]));

  const locations = await db.query.specimenLocation.findMany({
    where: and(
      eq(specimenLocation.storageUnitId, unitId),
      isNull(specimenLocation.removedAt),
    ),
    with: { sample: { columns: { id: true, externalId: true } } },
  });

  const occupied: BoxMap["occupied"] = [];
  const unpositioned: BoxMap["unpositioned"] = [];

  for (const l of locations) {
    const entry = {
      locationId: l.id,
      sampleId: l.sampleId,
      externalId: l.sample?.externalId ?? "—",
      storedAt: new Date(l.storedAt).toISOString(),
    };
    if (l.position?.trim()) {
      occupied.push({ ...entry, position: l.position.trim().toUpperCase() });
    } else {
      unpositioned.push(entry);
    }
  }

  const map: BoxMap = {
    unitId: unit.id,
    unitName: unit.name,
    unitType: unit.type,
    temperature: unit.temperature,
    rows: unit.gridRows ?? 9,
    columns: unit.gridColumns ?? 9,
    path: await buildPath(unit.id, unitsById),
    occupied,
    unpositioned,
  };

  return { success: true as const, data: map };
}

/** Set the physical layout so the unit can be drawn as its real grid. */
export async function setBoxLayoutAction(
  orgSlug: string,
  unitId: string,
  rows: number,
  columns: number,
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const clampedRows = Math.min(Math.max(Math.round(rows), 1), 26);
  const clampedCols = Math.min(Math.max(Math.round(columns), 1), 26);

  const unit = await db.query.storageUnit.findFirst({
    where: and(
      eq(storageUnit.id, unitId),
      eq(storageUnit.organizationId, access.ctx.organizationId),
    ),
  });
  if (!unit) return { error: "Storage unit not found" };

  await db
    .update(storageUnit)
    .set({
      gridRows: clampedRows,
      gridColumns: clampedCols,
      capacity: clampedRows * clampedCols,
      updatedAt: new Date(),
    })
    .where(eq(storageUnit.id, unitId));

  return { success: true as const, data: { rows: clampedRows, columns: clampedCols } };
}

/** Samples not currently stored anywhere, for the "put this away" picker. */
export async function listUnstoredSamplesAction(orgSlug: string, search: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const stored = await db.query.specimenLocation.findMany({
    where: isNull(specimenLocation.removedAt),
    columns: { sampleId: true },
  });
  const storedIds = new Set(stored.map((s) => s.sampleId));

  const term = search.trim();

  const samples = await db.query.sample.findMany({
    where: term ? ilike(sample.externalId, `%${term}%`) : undefined,
    with: { project: { columns: { name: true, organizationId: true } } },
    limit: 200,
  });

  return {
    success: true as const,
    data: samples
      .filter(
        (s) =>
          s.project?.organizationId === access.ctx.organizationId && !storedIds.has(s.id),
      )
      .slice(0, 50)
      .map((s) => ({
        id: s.id,
        externalId: s.externalId,
        projectName: s.project?.name ?? "—",
      })),
  };
}
