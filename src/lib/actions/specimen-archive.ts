"use server";

import { revalidatePath } from "next/cache";
import {
  createStorageUnit,
  updateStorageUnit,
  deleteStorageUnit,
  storeSpecimen,
  removeSpecimen,
  getStorageUnit,
} from "@/src/lib/db/queries/specimen-archive";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";

export async function createStorageUnitAction(
  orgSlug: string,
  data: {
    name: string;
    type: "BUILDING" | "ROOM" | "CABINET" | "FRIDGE" | "FREEZER" | "SHELF" | "RACK" | "BOX";
    parentId?: string | null;
    location?: string | null;
    description?: string | null;
    capacity?: number | null;
    temperature?: string | null;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  try {
    const id = crypto.randomUUID();
    const created = await createStorageUnit({
      id,
      organizationId: org.id,
      name: data.name,
      type: data.type,
      parentId: data.parentId ?? null,
      location: data.location ?? null,
      description: data.description ?? null,
      capacity: data.capacity ?? null,
      temperature: data.temperature ?? null,
      createdBy: session.user.id,
    });

    await logAuditEvent({
      action: "CREATE_STORAGE_UNIT",
      resourceType: "STORAGE_UNIT",
      resourceId: id,
      metadata: { name: data.name, type: data.type },
    });

    revalidatePath(`/${orgSlug}/inventory/specimen-archive`);
    return { success: true, data: created };
  } catch {
    return { error: "Failed to create storage unit" };
  }
}

export async function updateStorageUnitAction(
  id: string,
  orgSlug: string,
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
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const updated = await updateStorageUnit(id, data);

    await logAuditEvent({
      action: "UPDATE_STORAGE_UNIT",
      resourceType: "STORAGE_UNIT",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${orgSlug}/inventory/specimen-archive`);
    return { success: true, data: updated };
  } catch {
    return { error: "Failed to update storage unit" };
  }
}

export async function deleteStorageUnitAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  try {
    await deleteStorageUnit(id, org.id);

    await logAuditEvent({
      action: "DELETE_STORAGE_UNIT",
      resourceType: "STORAGE_UNIT",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/inventory/specimen-archive`);
    return { success: true };
  } catch {
    return { error: "Failed to delete storage unit" };
  }
}

export async function storeSpecimenAction(
  orgSlug: string,
  sampleId: string,
  storageUnitId: string,
  position?: string | null,
  notes?: string | null,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const id = crypto.randomUUID();
    const created = await storeSpecimen({
      id,
      sampleId,
      storageUnitId,
      position: position ?? null,
      notes: notes ?? null,
      storedBy: session.user.id,
    });

    await logAuditEvent({
      action: "STORE_SPECIMEN",
      resourceType: "SPECIMEN_LOCATION",
      resourceId: id,
      metadata: { sampleId, storageUnitId, position },
    });

    revalidatePath(`/${orgSlug}/inventory/specimen-archive`);
    return { success: true, data: created };
  } catch {
    return { error: "Failed to store specimen" };
  }
}

export async function removeSpecimenAction(locationId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const updated = await removeSpecimen(locationId, session.user.id);

    await logAuditEvent({
      action: "REMOVE_SPECIMEN",
      resourceType: "SPECIMEN_LOCATION",
      resourceId: locationId,
    });

    revalidatePath(`/${orgSlug}/inventory/specimen-archive`);
    return { success: true, data: updated };
  } catch {
    return { error: "Failed to remove specimen" };
  }
}
