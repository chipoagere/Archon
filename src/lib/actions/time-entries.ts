"use server";

import { revalidatePath } from "next/cache";
import { checkRecording, getOrgContext, isResearchScoped, type OrgContext } from "@/src/lib/auth/access";
import {
  getOpenTimeEntry,
  getTimeEntriesForOrg,
  getTimeEntryById,
  createTimeEntry,
  updateTimeEntry,
  deleteTimeEntry,
  type TimeEntryFilters,
} from "@/src/lib/db/queries/time-entries";
import { logAuditEvent } from "./audit";
import { toCsv } from "@/src/lib/csv";

/**
 * Clocking in writes to the laboratory's record like anything else, so it needs
 * a licence. Exporting the register does not — the attendance already recorded
 * stays readable and exportable on a lapsed licence, same as every other
 * record in the building.
 */
function requireLicence(ctx: OrgContext): string | null {
  const licensed = checkRecording(ctx);
  return licensed.ok ? null : licensed.error;
}

function requireAdmin(ctx: { role: string }): string | null {
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return "Only owners and admins may do this.";
  }
  return null;
}

/** Clock the caller in. Refuses a second open shift rather than silently reopening one. */
export async function clockInAction(orgSlug: string, note?: string) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };
  if (isResearchScoped(ctx)) {
    return { error: "Attendance is part of the laboratory's own record." };
  }

  const unlicensed = requireLicence(ctx);
  if (unlicensed) return { error: unlicensed };

  const existing = await getOpenTimeEntry(ctx.organizationId, ctx.userId);
  if (existing) return { error: "You are already clocked in." };

  const id = crypto.randomUUID();
  const now = new Date();
  const created = await createTimeEntry({
    id,
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    clockInAt: now,
    clockInNote: note?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  await logAuditEvent({
    action: "CLOCK_IN",
    resourceType: "TIME_ENTRY",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { at: now.toISOString() },
  });

  revalidatePath(`/${orgSlug}/attendance`);
  return { success: true as const, data: created };
}

/** Clock the caller out of their open shift and freeze its duration. */
export async function clockOutAction(orgSlug: string, note?: string) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };

  const unlicensed = requireLicence(ctx);
  if (unlicensed) return { error: unlicensed };

  const open = await getOpenTimeEntry(ctx.organizationId, ctx.userId);
  if (!open) return { error: "You are not clocked in." };

  const now = new Date();
  const durationMinutes = Math.max(
    0,
    Math.round((now.getTime() - open.clockInAt.getTime()) / 60_000),
  );

  const updated = await updateTimeEntry(open.id, ctx.organizationId, {
    clockOutAt: now,
    clockOutNote: note?.trim() || null,
    durationMinutes,
  });

  await logAuditEvent({
    action: "CLOCK_OUT",
    resourceType: "TIME_ENTRY",
    resourceId: open.id,
    organizationId: ctx.organizationId,
    metadata: { durationMinutes },
  });

  revalidatePath(`/${orgSlug}/attendance`);
  return { success: true as const, data: updated };
}

/**
 * An owner or admin backfilling an entry someone forgot to log — the other
 * normal way a shift ends up in the record besides clocking in live.
 */
export async function createTimeEntryForUserAction(
  orgSlug: string,
  data: { userId: string; clockInAt: string; clockOutAt?: string | null; note?: string },
) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };
  const denied = requireAdmin(ctx) ?? requireLicence(ctx);
  if (denied) return { error: denied };

  const clockInAt = new Date(data.clockInAt);
  const clockOutAt = data.clockOutAt ? new Date(data.clockOutAt) : null;
  if (Number.isNaN(clockInAt.getTime())) return { error: "Invalid clock-in time." };
  if (clockOutAt && (Number.isNaN(clockOutAt.getTime()) || clockOutAt <= clockInAt)) {
    return { error: "Clock-out must be after clock-in." };
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const created = await createTimeEntry({
    id,
    organizationId: ctx.organizationId,
    userId: data.userId,
    clockInAt,
    clockOutAt,
    durationMinutes: clockOutAt
      ? Math.round((clockOutAt.getTime() - clockInAt.getTime()) / 60_000)
      : null,
    clockInNote: data.note?.trim() || null,
    editedBy: ctx.userId,
    createdAt: now,
    updatedAt: now,
  });

  await logAuditEvent({
    action: "CREATE_TIME_ENTRY",
    resourceType: "TIME_ENTRY",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { forUserId: data.userId },
  });

  revalidatePath(`/${orgSlug}/attendance`);
  return { success: true as const, data: created };
}

/**
 * A correction to an existing entry. Restricted to owners/admins — a person
 * editing their own clock times would make the record worthless, which is the
 * one thing an attendance log cannot be.
 */
export async function updateTimeEntryAction(
  id: string,
  orgSlug: string,
  data: { clockInAt?: string; clockOutAt?: string | null; note?: string; clockOutNote?: string },
) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };
  const denied = requireAdmin(ctx) ?? requireLicence(ctx);
  if (denied) return { error: denied };

  const existing = await getTimeEntryById(id, ctx.organizationId);
  if (!existing) return { error: "Entry not found" };

  const clockInAt = data.clockInAt ? new Date(data.clockInAt) : existing.clockInAt;
  const clockOutAt =
    data.clockOutAt === undefined
      ? existing.clockOutAt
      : data.clockOutAt === null
        ? null
        : new Date(data.clockOutAt);

  if (Number.isNaN(clockInAt.getTime())) return { error: "Invalid clock-in time." };
  if (clockOutAt && (Number.isNaN(clockOutAt.getTime()) || clockOutAt <= clockInAt)) {
    return { error: "Clock-out must be after clock-in." };
  }

  const updated = await updateTimeEntry(id, ctx.organizationId, {
    clockInAt,
    clockOutAt,
    durationMinutes: clockOutAt
      ? Math.round((clockOutAt.getTime() - clockInAt.getTime()) / 60_000)
      : null,
    clockInNote: data.note !== undefined ? data.note.trim() || null : undefined,
    clockOutNote: data.clockOutNote !== undefined ? data.clockOutNote.trim() || null : undefined,
    editedBy: ctx.userId,
  });

  await logAuditEvent({
    action: "UPDATE_TIME_ENTRY",
    resourceType: "TIME_ENTRY",
    resourceId: id,
    organizationId: ctx.organizationId,
  });

  revalidatePath(`/${orgSlug}/attendance`);
  return { success: true as const, data: updated };
}

export async function deleteTimeEntryAction(id: string, orgSlug: string) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };
  const denied = requireAdmin(ctx) ?? requireLicence(ctx);
  if (denied) return { error: denied };

  const deleted = await deleteTimeEntry(id, ctx.organizationId);
  if (!deleted) return { error: "Entry not found" };

  await logAuditEvent({
    action: "DELETE_TIME_ENTRY",
    resourceType: "TIME_ENTRY",
    resourceId: id,
    organizationId: ctx.organizationId,
  });

  revalidatePath(`/${orgSlug}/attendance`);
  return { success: true as const };
}

export async function exportTimeEntriesAction(orgSlug: string, filters: TimeEntryFilters = {}) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };
  // No licence check: this reads out records that already exist.
  const denied = requireAdmin(ctx);
  if (denied) return { error: denied };

  const entries = await getTimeEntriesForOrg(ctx.organizationId, { ...filters, limit: 5000 });

  const csvContent = toCsv(
    ["Employee", "Email", "Clock In (UTC)", "Clock Out (UTC)", "Minutes Worked", "Clock-in Note", "Clock-out Note"],
    entries.map((e) => [
      e.user.name,
      e.user.email,
      e.clockInAt.toISOString(),
      e.clockOutAt ? e.clockOutAt.toISOString() : "",
      e.durationMinutes ?? "",
      e.clockInNote,
      e.clockOutNote,
    ]),
  );

  await logAuditEvent({
    action: "DOWNLOAD",
    resourceType: "TIME_ENTRY",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { type: "TIME_ENTRIES_CSV", entries: entries.length },
  });

  return { success: true as const, data: csvContent };
}
