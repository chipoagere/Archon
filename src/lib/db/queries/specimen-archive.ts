import { db } from "..";
import { storageUnit, specimenLocation, sample } from "../schema";
import { eq, and, isNull, desc } from "drizzle-orm";

export async function getStorageUnits(orgId: string) {
  return await db.query.storageUnit.findMany({
    where: eq(storageUnit.organizationId, orgId),
    with: {
      parent: true,
      children: true,
      creator: true,
      specimenLocations: {
        where: isNull(specimenLocation.removedAt),
      },
    },
    orderBy: storageUnit.name,
  });
}

export async function getStorageUnitTree(orgId: string) {
  const units = await db.query.storageUnit.findMany({
    where: eq(storageUnit.organizationId, orgId),
    with: {
      specimenLocations: {
        where: isNull(specimenLocation.removedAt),
      },
    },
    orderBy: storageUnit.name,
  });

  type UnitWithChildren = (typeof units)[0] & { childUnits: UnitWithChildren[] };
  const map = new Map<string, UnitWithChildren>();
  units.forEach((u) => map.set(u.id, { ...u, childUnits: [] }));

  const roots: UnitWithChildren[] = [];
  map.forEach((u) => {
    if (u.parentId && map.has(u.parentId)) {
      map.get(u.parentId)!.childUnits.push(u);
    } else {
      roots.push(u);
    }
  });

  return roots;
}

export async function getStorageUnit(id: string) {
  return await db.query.storageUnit.findFirst({
    where: eq(storageUnit.id, id),
    with: {
      parent: true,
      children: {
        with: {
          specimenLocations: {
            where: isNull(specimenLocation.removedAt),
          },
        },
      },
      creator: true,
      specimenLocations: {
        where: isNull(specimenLocation.removedAt),
        with: {
          sample: {
            with: { workflow: true },
          },
          storer: true,
        },
      },
    },
  });
}

export async function createStorageUnit(data: {
  id: string;
  organizationId: string;
  name: string;
  type: "BUILDING" | "ROOM" | "CABINET" | "FRIDGE" | "FREEZER" | "SHELF" | "RACK" | "BOX";
  parentId?: string | null;
  location?: string | null;
  description?: string | null;
  capacity?: number | null;
  temperature?: string | null;
  createdBy?: string | null;
}) {
  const [created] = await db.insert(storageUnit).values(data).returning();
  return created;
}

export async function updateStorageUnit(
  id: string,
  data: Partial<{
    name: string;
    type: "BUILDING" | "ROOM" | "CABINET" | "FRIDGE" | "FREEZER" | "SHELF" | "RACK" | "BOX";
    parentId: string | null;
    location: string | null;
    description: string | null;
    capacity: number | null;
    temperature: string | null;
  }>,
) {
  const [updated] = await db
    .update(storageUnit)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(storageUnit.id, id))
    .returning();
  return updated;
}

export async function deleteStorageUnit(id: string, orgId: string) {
  return await db
    .delete(storageUnit)
    .where(and(eq(storageUnit.id, id), eq(storageUnit.organizationId, orgId)));
}

export async function getSpecimenLocations(storageUnitId: string) {
  return await db.query.specimenLocation.findMany({
    where: and(
      eq(specimenLocation.storageUnitId, storageUnitId),
      isNull(specimenLocation.removedAt),
    ),
    with: {
      sample: {
        with: { workflow: true },
      },
      storer: true,
    },
    orderBy: desc(specimenLocation.storedAt),
  });
}

export async function getSpecimenLocationBySample(sampleId: string) {
  return await db.query.specimenLocation.findFirst({
    where: and(
      eq(specimenLocation.sampleId, sampleId),
      isNull(specimenLocation.removedAt),
    ),
    with: {
      storageUnit: {
        with: { parent: true },
      },
      storer: true,
    },
    orderBy: desc(specimenLocation.storedAt),
  });
}

export async function storeSpecimen(data: {
  id: string;
  sampleId: string;
  storageUnitId: string;
  position?: string | null;
  notes?: string | null;
  storedBy?: string | null;
}) {
  const [created] = await db.insert(specimenLocation).values(data).returning();
  return created;
}

export async function removeSpecimen(id: string, removedBy?: string) {
  const [updated] = await db
    .update(specimenLocation)
    .set({ removedAt: new Date(), removedBy: removedBy ?? null, updatedAt: new Date() })
    .where(eq(specimenLocation.id, id))
    .returning();
  return updated;
}
