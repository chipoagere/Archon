"use server";

import { revalidatePath } from "next/cache";
import {
  createSupplier,
  updateSupplier,
  deleteSupplier,
  getSupplierById,
} from "@/src/lib/db/queries/suppliers";
import { getSession } from "@/src/lib/auth/get-session";
import { AccessError, requireLabWide, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";

export async function createSupplierAction(data: {
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  category?: string;
  notes?: string;
  organizationId: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryWriteAccess(data.orgSlug);
  if (!access.ok) return { error: access.error };
  try {
    requireLabWide(access.ctx);
  } catch (error) {
    return { error: error instanceof AccessError ? error.message : "Forbidden" };
  }

  try {
    const id = crypto.randomUUID();
    const created = await createSupplier({
      id,
      name: data.name,
      contactName: data.contactName,
      email: data.email,
      phone: data.phone,
      website: data.website,
      address: data.address,
      category: data.category,
      notes: data.notes,
      organizationId: access.ctx.organizationId,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "ADD_SUPPLIER",
      resourceType: "SUPPLIER",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${data.orgSlug}/inventory/stockroom`);
    return { success: true, data: created };
  } catch {
    return { error: "Failed to create supplier" };
  }
}

export async function updateSupplierAction(
  id: string,
  data: {
    name?: string;
    contactName?: string;
    email?: string;
    phone?: string;
    website?: string;
    address?: string;
    category?: string;
    notes?: string;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("supplier", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const updated = await updateSupplier(id, {
      name: data.name,
      contactName: data.contactName,
      email: data.email,
      phone: data.phone,
      website: data.website,
      address: data.address,
      category: data.category,
      notes: data.notes,
    });

    await logAuditEvent({
      action: "UPDATE_SUPPLIER",
      resourceType: "SUPPLIER",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${data.orgSlug}/inventory/stockroom`);
    return { success: true, data: updated };
  } catch {
    return { error: "Failed to update supplier" };
  }
}

export async function deleteSupplierAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("supplier", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const supplier = await getSupplierById(id);
    if (supplier && supplier.stockItems && supplier.stockItems.length > 0) {
      return { error: "Cannot delete supplier linked to stock items" };
    }

    await deleteSupplier(id);

    await logAuditEvent({
      action: "DELETE_SUPPLIER",
      resourceType: "SUPPLIER",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/inventory/stockroom`);
    return { success: true };
  } catch {
    return { error: "Failed to delete supplier" };
  }
}

