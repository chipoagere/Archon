import { db } from "..";
import { timeEntry } from "../schema";
import { eq, and, desc, gte, lte, isNull, type SQL } from "drizzle-orm";
import type { NewTimeEntry } from "@/src/types";

/** The caller's currently open shift, if any. Null means they are clocked out. */
export async function getOpenTimeEntry(organizationId: string, userId: string) {
  return await db.query.timeEntry.findFirst({
    where: and(
      eq(timeEntry.organizationId, organizationId),
      eq(timeEntry.userId, userId),
      isNull(timeEntry.clockOutAt),
    ),
  });
}

/** Everyone currently on the clock, for the "who's in" admin view. */
export async function getOpenTimeEntriesForOrg(organizationId: string) {
  return await db.query.timeEntry.findMany({
    where: and(eq(timeEntry.organizationId, organizationId), isNull(timeEntry.clockOutAt)),
    with: { user: true },
    orderBy: desc(timeEntry.clockInAt),
  });
}

export interface TimeEntryFilters {
  userId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
}

export async function getTimeEntriesForUser(
  organizationId: string,
  userId: string,
  filters: TimeEntryFilters = {},
) {
  const conditions: SQL[] = [
    eq(timeEntry.organizationId, organizationId),
    eq(timeEntry.userId, userId),
  ];
  if (filters.from) conditions.push(gte(timeEntry.clockInAt, filters.from));
  if (filters.to) conditions.push(lte(timeEntry.clockInAt, filters.to));

  return await db.query.timeEntry.findMany({
    where: and(...conditions),
    orderBy: desc(timeEntry.clockInAt),
    limit: Math.min(filters.limit ?? 100, 1000),
  });
}

/** Every entry across the laboratory, for the admin team-attendance view. */
export async function getTimeEntriesForOrg(organizationId: string, filters: TimeEntryFilters = {}) {
  const conditions: SQL[] = [eq(timeEntry.organizationId, organizationId)];
  if (filters.userId) conditions.push(eq(timeEntry.userId, filters.userId));
  if (filters.from) conditions.push(gte(timeEntry.clockInAt, filters.from));
  if (filters.to) conditions.push(lte(timeEntry.clockInAt, filters.to));

  return await db.query.timeEntry.findMany({
    where: and(...conditions),
    with: { user: true },
    orderBy: desc(timeEntry.clockInAt),
    limit: Math.min(filters.limit ?? 500, 5000),
  });
}

/** Scoped by organization so an id from another tenant can never be read back. */
export async function getTimeEntryById(id: string, organizationId: string) {
  return await db.query.timeEntry.findFirst({
    where: and(eq(timeEntry.id, id), eq(timeEntry.organizationId, organizationId)),
  });
}

export async function createTimeEntry(data: NewTimeEntry) {
  const [created] = await db.insert(timeEntry).values(data).returning();
  return created;
}

/** Every write is scoped to `organizationId` — see the note on `updateMemberRole`. */
export async function updateTimeEntry(
  id: string,
  organizationId: string,
  data: Partial<NewTimeEntry>,
) {
  const [updated] = await db
    .update(timeEntry)
    .set({ ...data, updatedAt: new Date() })
    .where(and(eq(timeEntry.id, id), eq(timeEntry.organizationId, organizationId)))
    .returning();
  return updated;
}

export async function deleteTimeEntry(id: string, organizationId: string) {
  const [deleted] = await db
    .delete(timeEntry)
    .where(and(eq(timeEntry.id, id), eq(timeEntry.organizationId, organizationId)))
    .returning();
  return deleted;
}
