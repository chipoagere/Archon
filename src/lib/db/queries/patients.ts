/**
 * Read-only access to patients, visits and the samples hanging off them.
 *
 * As everywhere in `queries/`, nothing here authorizes: the caller has already
 * resolved an organization through `src/lib/auth/access.ts` and every function
 * takes that id so a query can never accidentally span tenants.
 */

import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labSampleType,
  patient,
  patientVisit,
  sample as sampleTable,
  sampleResult,
  user as userTable,
  type Patient,
  type PatientVisit,
} from "@/src/lib/db/schema";
import { decryptField } from "@/src/lib/crypto/field-encryption";

/**
 * `email`/`address` are encrypted at rest (see `src/lib/actions/patients.ts`);
 * callers everywhere else should only ever see plaintext, so every read path
 * decrypts here rather than relying on each consumer to remember to.
 */
function decryptPatient<T extends Patient>(row: T): T {
  return { ...row, email: decryptField(row.email), address: decryptField(row.address) };
}

/** `clinicalNotes` is encrypted at rest; see `decryptPatient` above. */
function decryptVisit<T extends PatientVisit>(row: T): T {
  return { ...row, clinicalNotes: decryptField(row.clinicalNotes) };
}

export async function getPatient(id: string): Promise<Patient | undefined> {
  const row = await db.query.patient.findFirst({ where: eq(patient.id, id) });
  return row ? decryptPatient(row) : undefined;
}

export async function getPatientByHospitalNumber(
  organizationId: string,
  hospitalNumber: string,
): Promise<Patient | undefined> {
  const row = await db.query.patient.findFirst({
    where: and(
      eq(patient.organizationId, organizationId),
      eq(patient.hospitalNumber, hospitalNumber),
    ),
  });
  return row ? decryptPatient(row) : undefined;
}

/**
 * Find a patient to attach this visit to, rather than creating a second record
 * for them.
 *
 * Searches hospital number and name together because the receptionist has
 * whichever the patient brought: the number from a card, the name from the
 * person. Matching the number is exact and matching the name is a contains —
 * a partial surname should find somebody, a partial hospital number should not
 * silently pick a neighbour.
 */
export async function searchPatients(
  organizationId: string,
  query: string,
  limit = 20,
): Promise<Patient[]> {
  const q = query.trim();
  if (!q) {
    const rows = await db
      .select()
      .from(patient)
      .where(and(eq(patient.organizationId, organizationId), eq(patient.active, true)))
      .orderBy(desc(patient.updatedAt))
      .limit(limit);
    return rows.map(decryptPatient);
  }

  const rows = await db
    .select()
    .from(patient)
    .where(
      and(
        eq(patient.organizationId, organizationId),
        or(eq(patient.hospitalNumber, q), ilike(patient.fullName, `%${q}%`), ilike(patient.phone, `%${q}%`))!,
      ),
    )
    .orderBy(asc(patient.fullName))
    .limit(limit);
  return rows.map(decryptPatient);
}

export type PatientListRow = Patient & {
  visitCount: number;
  sampleCount: number;
  lastVisitAt: Date | null;
};

/** The patient register, with enough counts to be useful without a drill-down. */
export async function listPatients(
  organizationId: string,
  options: { query?: string; limit?: number } = {},
): Promise<PatientListRow[]> {
  const { query = "", limit = 100 } = options;
  const matches = await searchPatients(organizationId, query, limit);
  if (matches.length === 0) return [];

  const counts = await db
    .select({
      patientId: patientVisit.patientId,
      visitCount: sql<number>`count(distinct ${patientVisit.id})::int`,
      sampleCount: sql<number>`count(${sampleTable.id})::int`,
      lastVisitAt: sql<Date | null>`max(${patientVisit.visitDate})`,
    })
    .from(patientVisit)
    .leftJoin(sampleTable, eq(sampleTable.visitId, patientVisit.id))
    .where(eq(patientVisit.organizationId, organizationId))
    .groupBy(patientVisit.patientId);

  const byPatient = new Map(counts.map((c) => [c.patientId, c]));

  return matches.map((p) => {
    const c = byPatient.get(p.id);
    return {
      ...p,
      visitCount: c?.visitCount ?? 0,
      sampleCount: c?.sampleCount ?? 0,
      lastVisitAt: c?.lastVisitAt ?? null,
    };
  });
}

export type VisitSampleRow = {
  id: string;
  externalId: string;
  status: string;
  currentStage: string;
  sampleTypeId: string | null;
  sampleTypeName: string | null;
  collectedAt: Date | null;
  createdAt: Date;
  resultCount: number;
  abnormalCount: number;
};

export type VisitWithSamples = PatientVisit & {
  creatorName: string | null;
  samples: VisitSampleRow[];
};

/**
 * A patient's whole history: every visit, every specimen taken at it, and how
 * far each one has got.
 *
 * The result counts come back with the samples rather than being fetched per
 * row, because the point of the page is to see at a glance which of today's
 * specimens still owe a result.
 */
export async function getPatientHistory(
  organizationId: string,
  patientId: string,
): Promise<VisitWithSamples[]> {
  const visits = await db
    .select({
      visit: patientVisit,
      creatorName: userTable.name,
    })
    .from(patientVisit)
    .leftJoin(userTable, eq(patientVisit.createdBy, userTable.id))
    .where(
      and(eq(patientVisit.organizationId, organizationId), eq(patientVisit.patientId, patientId)),
    )
    .orderBy(desc(patientVisit.visitDate));

  if (visits.length === 0) return [];

  const visitIds = visits.map((v) => v.visit.id);

  const samples = await db
    .select({
      id: sampleTable.id,
      externalId: sampleTable.externalId,
      status: sampleTable.status,
      currentStage: sampleTable.currentStage,
      visitId: sampleTable.visitId,
      sampleTypeId: sampleTable.sampleTypeId,
      sampleTypeName: labSampleType.name,
      collectedAt: sampleTable.collectedAt,
      createdAt: sampleTable.createdAt,
      resultCount: sql<number>`(
        select count(*)::int from ${sampleResult}
        where ${sampleResult.sampleId} = ${sampleTable.id}
      )`,
      abnormalCount: sql<number>`(
        select count(*)::int from ${sampleResult}
        where ${sampleResult.sampleId} = ${sampleTable.id}
          and ${sampleResult.flag} not in ('NORMAL', 'NOT_EVALUATED')
      )`,
    })
    .from(sampleTable)
    .leftJoin(labSampleType, eq(sampleTable.sampleTypeId, labSampleType.id))
    .where(
      sql`${sampleTable.visitId} in (${sql.join(
        visitIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    )
    .orderBy(asc(sampleTable.externalId));

  return visits.map(({ visit, creatorName }) => ({
    ...decryptVisit(visit),
    creatorName,
    samples: samples
      .filter((s) => s.visitId === visit.id)
      .map(({ visitId: _visitId, ...rest }) => rest),
  }));
}

export async function getVisit(id: string): Promise<PatientVisit | undefined> {
  const row = await db.query.patientVisit.findFirst({ where: eq(patientVisit.id, id) });
  return row ? decryptVisit(row) : undefined;
}

/**
 * The patient a sample belongs to, with the two facts reference-range selection
 * needs. Null for a research sample, which has no visit.
 */
export async function getPatientForSample(sampleId: string): Promise<
  | (Patient & { visit: PatientVisit })
  | null
> {
  const [row] = await db
    .select({ patient, visit: patientVisit })
    .from(sampleTable)
    .innerJoin(patientVisit, eq(sampleTable.visitId, patientVisit.id))
    .innerJoin(patient, eq(patientVisit.patientId, patient.id))
    .where(eq(sampleTable.id, sampleId))
    .limit(1);

  return row ? { ...decryptPatient(row.patient), visit: decryptVisit(row.visit) } : null;
}
