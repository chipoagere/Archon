/**
 * Read-only access to entered results and the clinical worklist.
 */

import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labSampleType,
  patient,
  patientVisit,
  sample as sampleTable,
  sampleResult,
  user as userTable,
  type SampleResult,
} from "@/src/lib/db/schema";

export async function getSampleResults(sampleId: string): Promise<SampleResult[]> {
  return db
    .select()
    .from(sampleResult)
    .where(eq(sampleResult.sampleId, sampleId))
    .orderBy(asc(sampleResult.groupName), asc(sampleResult.testName));
}

export type ResultWithEnterer = SampleResult & { entererName: string | null };

export async function getSampleResultsWithEnterer(
  sampleId: string,
): Promise<ResultWithEnterer[]> {
  const rows = await db
    .select({ result: sampleResult, entererName: userTable.name })
    .from(sampleResult)
    .leftJoin(userTable, eq(sampleResult.enteredBy, userTable.id))
    .where(eq(sampleResult.sampleId, sampleId))
    .orderBy(asc(sampleResult.enteredAt));

  return rows.map((r) => ({ ...r.result, entererName: r.entererName }));
}

export type WorklistRow = {
  sampleId: string;
  externalId: string;
  status: string;
  currentStage: string;
  createdAt: Date;
  collectedAt: Date | null;
  sampleTypeId: string | null;
  sampleTypeName: string | null;
  patientId: string | null;
  patientName: string | null;
  hospitalNumber: string | null;
  visitId: string | null;
  referringClinician: string | null;
  resultCount: number;
  abnormalCount: number;
  criticalCount: number;
};

/**
 * The clinical worklist: every specimen registered against a patient, newest
 * first, with just enough per row to triage without opening anything.
 *
 * Restricted to samples that carry a `visitId`, which is what distinguishes a
 * clinical specimen from a research one. The research sample list is a
 * different page with different columns and deliberately stays that way — a
 * bench scientist tracking aliquots and a technologist clearing today's
 * requests are not looking at the same thing.
 */
export async function getClinicalWorklist(
  organizationId: string,
  options: {
    sampleTypeId?: string | null;
    status?: "IN_PROGRESS" | "COMPLETED" | "ON_HOLD" | "REJECTED" | null;
    pendingOnly?: boolean;
    limit?: number;
  } = {},
): Promise<WorklistRow[]> {
  const { sampleTypeId, status, pendingOnly, limit = 200 } = options;

  const filters = [
    eq(patientVisit.organizationId, organizationId),
    isNotNull(sampleTable.visitId),
  ];
  if (sampleTypeId) filters.push(eq(sampleTable.sampleTypeId, sampleTypeId));
  if (status) filters.push(eq(sampleTable.status, status));
  // "Still owes a result" rather than "not finished": a sample on hold is also
  // outstanding work.
  if (pendingOnly) filters.push(ne(sampleTable.status, "COMPLETED"));

  const rows = await db
    .select({
      sampleId: sampleTable.id,
      externalId: sampleTable.externalId,
      status: sampleTable.status,
      currentStage: sampleTable.currentStage,
      createdAt: sampleTable.createdAt,
      collectedAt: sampleTable.collectedAt,
      sampleTypeId: sampleTable.sampleTypeId,
      sampleTypeName: labSampleType.name,
      patientId: patient.id,
      patientName: patient.fullName,
      hospitalNumber: patient.hospitalNumber,
      visitId: patientVisit.id,
      referringClinician: patientVisit.referringClinician,
      resultCount: sql<number>`(
        select count(*)::int from ${sampleResult}
        where ${sampleResult.sampleId} = ${sampleTable.id}
      )`,
      abnormalCount: sql<number>`(
        select count(*)::int from ${sampleResult}
        where ${sampleResult.sampleId} = ${sampleTable.id}
          and ${sampleResult.flag} not in ('NORMAL', 'NOT_EVALUATED')
      )`,
      criticalCount: sql<number>`(
        select count(*)::int from ${sampleResult}
        where ${sampleResult.sampleId} = ${sampleTable.id}
          and ${sampleResult.flag} in ('CRITICAL_LOW', 'CRITICAL_HIGH')
      )`,
    })
    .from(sampleTable)
    .innerJoin(patientVisit, eq(sampleTable.visitId, patientVisit.id))
    .innerJoin(patient, eq(patientVisit.patientId, patient.id))
    .leftJoin(labSampleType, eq(sampleTable.sampleTypeId, labSampleType.id))
    .where(and(...filters))
    .orderBy(desc(sampleTable.createdAt))
    .limit(limit);

  return rows;
}

/** Counts for the worklist header — what is outstanding, what needs a phone call. */
export async function getWorklistSummary(organizationId: string): Promise<{
  total: number;
  pending: number;
  critical: number;
  rejected: number;
}> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where ${sampleTable.status} <> 'COMPLETED' and ${sampleTable.status} <> 'REJECTED')::int`,
      rejected: sql<number>`count(*) filter (where ${sampleTable.status} = 'REJECTED')::int`,
    })
    .from(sampleTable)
    .innerJoin(patientVisit, eq(sampleTable.visitId, patientVisit.id))
    .where(eq(patientVisit.organizationId, organizationId));

  const [crit] = await db
    .select({ critical: sql<number>`count(distinct ${sampleResult.sampleId})::int` })
    .from(sampleResult)
    .where(
      and(
        eq(sampleResult.organizationId, organizationId),
        inArray(sampleResult.flag, ["CRITICAL_LOW", "CRITICAL_HIGH"]),
      ),
    );

  return {
    total: row?.total ?? 0,
    pending: row?.pending ?? 0,
    rejected: row?.rejected ?? 0,
    critical: crit?.critical ?? 0,
  };
}
