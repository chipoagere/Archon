/**
 * Accreditation readiness engine.
 *
 * A compliance checklist that a human ticks proves nothing — an assessor
 * discounts it immediately. This module instead *derives* the state of each
 * requirement from the laboratory's live data: does an audit trail actually
 * exist and verify, are instruments actually in calibration, is there actually
 * a competency record for each analyst.
 *
 * Each requirement resolves to one of:
 *
 *   SATISFIED     — evidence found in the system, no action needed
 *   PARTIAL       — evidence exists but is incomplete or partly overdue
 *   NOT_SATISFIED — no evidence found; this is a finding waiting to happen
 *   MANUAL        — cannot be determined from data; needs a documented answer
 *
 * A MANUAL requirement is not a failure. Some clauses (impartiality, management
 * review) are organisational commitments, not system state. Those are surfaced
 * for a human to attest, and the attestation is itself recorded and signed.
 */

import { and, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  apiWebhook,
  auditLog,
  calibrationRecord,
  instrumentCheck,
  competency,
  competencyRecord,
  complianceCheck,
  complianceItemStatus,
  connectorEndpoint,
  dataSet,
  electronicSignature,
  equipment,
  externalConnector,
  member,
  nonconformity,
  notebook,
  organizationFramework,
  project,
  protocolTemplate,
  sample,
  sampleResult,
  sampleStage,
  sop,
  labTest,
  workflow,
  controlMaterial,
  iqcAnalyteLimit,
  iqcRun,
  capaAction,
  organization,
  eqaScheme,
  eqaRound,
  eqaResult,
  managementReview,
  managementReviewAction,
  type StageDefinition,
} from "@/src/lib/db/schema";
import { getCheckAdherence, FREQUENCY_WINDOW_DAYS, type CheckFrequency } from "@/src/lib/db/queries/instrument-checks";
import { BUILT_IN_FRAMEWORKS } from "./built-in-frameworks";
import { verifyAuditChain } from "@/src/lib/audit/chain";
import { applyEstateFindings, loadEstateFindings } from "./estate";
import { env } from "@/src/lib/env";
import { deploymentPhrase } from "@/src/lib/config/deployment";

export type RequirementState = "SATISFIED" | "PARTIAL" | "NOT_SATISFIED" | "MANUAL";

export interface RequirementAssessment {
  key: string;
  title: string;
  section: string;
  /** The standard's own numbered clause, when confidently known. See `FrameworkRequirement.clause`. */
  clause?: string;
  description: string;
  state: RequirementState;
  /** What the system found, phrased for an assessor to read. */
  evidence: string;
  /** What to do about it when the state is not SATISFIED. */
  remediation?: string;
  /** Deep link into the app where the gap can be closed. */
  actionPath?: string;
  /** True when a human has recorded a manual determination for this key. */
  manuallyAttested?: boolean;
  attestationNote?: string;
  /**
   * Overrides the default per-state label ("Satisfied", "Partial", …) shown
   * on the badge. Set when the state, while technically SATISFIED or PARTIAL
   * for scoring purposes, rests on something a system setting cannot actually
   * attest to by itself — impartiality, measurement accuracy, consistency of
   * practice — so calling it flatly "Satisfied" would overstate what the
   * software observed. See `qualifyBadgeLabel`.
   */
  badgeLabel?: string;
}

/**
 * Requirements that are, by their nature, not something a system setting can
 * fully satisfy — they describe an organisational commitment or a judgement
 * about the quality of work, not a configuration the software can check.
 * `probe` is set here still contributes real, partial evidence (e.g.
 * confidentiality controls); `badgeLabel` says so instead of claiming the
 * requirement is simply "Satisfied".
 */
const SYSTEM_CANNOT_FULLY_SATISFY: Record<string, string> = {
  // The system evidences confidentiality; it cannot evidence impartiality —
  // conflicts of interest and undue pressure are facts about people, not data.
  iso15189_7: "Supported by system controls",
  // ALCOA+ "Attributable" is deliberately NOT listed here: `probeAttributable`
  // now sets its own `badgeLabel` per branch (unset exactly when instrument
  // coverage is complete), and this map's generic "any SATISFIED result for
  // this key gets qualified" fallback would otherwise override that and
  // qualify the 100%-coverage case too.
  // ALCOA+ "Original": immutability preserves the first recording; it cannot
  // confirm a value was transcribed correctly from its source.
  alcoa_o: "Supported by system controls",
  // ALCOA+ "Accurate": the system can show a value was never altered after
  // the fact, which is not the same claim as "the value was factually
  // correct when recorded" — that is an analytical judgement, not a log entry.
  alcoa_ac: "Supported by system controls",
  // ALCOA+ "Consistent": timestamp sequencing supports this but does not by
  // itself confirm the laboratory's procedures were followed in order.
  alcoa_cn: "Supported by system controls",
  // ALCOA+ "Legible": structured, consistently rendered storage is evidenced;
  // whether it stays readable past this deployment's lifetime depends on the
  // laboratory actually running periodic exports — its own practice, not a
  // system state.
  alcoa_l: "Supported by system controls",
  // ALCOA+ "Enduring": durable, encrypted, versioned storage is evidenced;
  // how long a given record must be kept is a regulatory/policy decision the
  // laboratory makes, which the system cannot verify was followed.
  alcoa_en: "Supported by system controls",
};

/** The label a MANUAL requirement earns once a human has attested it compliant. */
const ATTESTED_MANUAL_LABEL = "Requires laboratory procedure";

/** The default label a bare state renders as, before any `badgeLabel` override. */
export const STATE_LABEL: Record<RequirementState, string> = {
  SATISFIED: "Satisfied",
  PARTIAL: "Partial",
  NOT_SATISFIED: "Not satisfied",
  MANUAL: "Laboratory attestation",
};

/**
 * Credit the label a requirement's badge actually renders earns toward a
 * framework's evidenced score — not the credit its bare underlying state
 * would earn. The whole point of a qualifying label like "Supported by
 * system controls" is that part of the requirement's claim is not
 * system-evidenced; scoring straight off the underlying SATISFIED state let
 * a card that visibly tells the reader "this isn't fully proven" earn full
 * credit anyway, which is the exact mismatch between the printed tally and
 * the printed percentage this table exists to close. A label not named here
 * (a probe's own bespoke override text not yet added below) falls back to
 * its state's `STATE_WEIGHT`, so a new override can never silently score 0.
 */
const LABEL_CREDIT: Record<string, number> = {
  Satisfied: 1,
  Partial: 0.5,
  "Not satisfied": 0,
  "Laboratory attestation": 0,
  "Supported by system controls": 0.5,
  [ATTESTED_MANUAL_LABEL]: 1,
  // Nothing has fallen due yet to evaluate — distinct from "Not satisfied"
  // (which the label itself still is, underneath: NOT_SATISFIED), but kept
  // at the same zero credit as every other state in this engine that
  // cannot yet point to a real pass. "Never a clean result" applies to N/A
  // exactly as it does to an unattested MANUAL item.
  "N/A — nothing to evaluate": 0,
};

/** The label a requirement's badge actually renders: `badgeLabel` when set, else the state's default word. */
export function requirementLabel(req: Pick<RequirementAssessment, "state" | "badgeLabel">): string {
  return req.badgeLabel ?? STATE_LABEL[req.state];
}

/** Credit that rendered label earns — see `LABEL_CREDIT`'s doc comment. */
export function requirementCredit(req: Pick<RequirementAssessment, "state" | "badgeLabel">): number {
  const label = requirementLabel(req);
  return label in LABEL_CREDIT ? LABEL_CREDIT[label] : STATE_WEIGHT[req.state];
}

export interface FrameworkReadiness {
  code: string;
  name: string;
  category: string;
  version: string;
  /**
   * 0–100. MANUAL items are excluded from the denominator until attested —
   * the running-health-check number: "of what the software can assess, how
   * much is in order". Shown on the live accreditation dashboard.
   */
  score: number;
  /**
   * 0–100. An item still awaiting laboratory attestation counts as zero,
   * included in the denominator — never excused from scoring. This is the
   * harder number an assessor's own reading of the evidence pack would
   * produce, so it is what the pack shows; the dashboard shows it too (see
   * `evidencedScore`'s doc comment), so the two never disagree.
   */
  evidencedScore: number;
  satisfied: number;
  partial: number;
  notSatisfied: number;
  manual: number;
  total: number;
  requirements: RequirementAssessment[];
}

export interface OrgReadiness {
  organizationId: string;
  generatedAt: Date;
  /** Weighted mean across frameworks, MANUAL-excluded. See `FrameworkReadiness.score`. */
  overallScore: number;
  /**
   * The evidenced score of the single weakest adopted framework — not a
   * mean. Identical rule to the evidence pack's headline (see
   * `generateEvidencePack`), so the number on this dashboard and the number
   * on the exported pack are always the same figure. See `lowestFramework`
   * for which framework that is, to label the headline honestly rather than
   * leaving a bare percentage to imply it is a blend of everything adopted.
   */
  evidencedOverallScore: number;
  /** Which framework `evidencedOverallScore` belongs to. Null when nothing is scorable yet. */
  lowestFramework: { code: string; name: string; score: number } | null;
  frameworks: FrameworkReadiness[];
  /** Cross-cutting facts collected once and reused by every probe. */
  facts: LabFacts;
  /** What the last sweep found in the connected systems, if any. */
  estate: {
    connectedSystemCount: number;
    unreachableSystemCount: number;
    systemNames: string[];
    /** Requirements downgraded because of a finding outside Archon. */
    affectedRequirementKeys: string[];
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Fact collection — one pass over the database, shared by all probes.
// ──────────────────────────────────────────────────────────────────────────────

export interface LabFacts {
  memberCount: number;
  adminCount: number;
  projectCount: number;
  notebookCount: number;
  finalizedNotebookCount: number;
  signedNotebookCount: number;
  sampleCount: number;
  sopCount: number;
  protocolCount: number;
  datasetCount: number;
  datasetsWithMetadata: number;

  auditEntryCount: number;
  auditChainValid: boolean;
  auditChainBreaks: number;
  auditOldestEntry: Date | null;
  auditDistinctActors: number;

  signatureCount: number;

  equipmentCount: number;
  equipmentRequiringCalibration: number;
  equipmentInCalibration: number;
  equipmentOverdue: number;
  calibrationRecordCount: number;
  calibrationsWithTraceability: number;

  // Intermediate (daily) instrument checks — ISO/IEC 17025 6.4.10.
  instrumentCheckCount: number;
  instrumentCheckExpected: number;
  instrumentCheckPerformed: number;
  /** Null when nothing was expected in the window — not yet applicable, not 100%. */
  instrumentCheckAdherence: number | null;

  competencyCount: number;
  competencyRecordCount: number;
  competentRecordCount: number;
  expiredCompetencyCount: number;
  membersWithAnyCompetency: number;

  nonconformityCount: number;
  openNonconformityCount: number;
  overdueNonconformityCount: number;
  verifiedEffectivenessCount: number;

  encryptionEnabled: boolean;
  aiSovereign: boolean;

  /**
   * Whether anything is actually configured to send data out of this
   * deployment automatically — the facts `probeNoExternalTransmission`
   * checks, rather than inferring "sovereign" from the AI mode alone.
   */
  activeWebhookCount: number;
  /** An external connector with at least one enabled outbound/bidirectional endpoint. */
  outboundConnectorCount: number;

  /** Electronic signatures that release a result for reporting — ISO 15189 §7.4.1.2. */
  resultReleaseSignatureCount: number;

  /**
   * How many of this organisation's workflows define an accept/reject
   * quality gate at all (`StageDefinition.allowReject`) — ISO 15189 §7.2.6.
   * A sample imported under a workflow with none can never be "received and
   * checked" no matter how many samples exist.
   */
  sampleGateDefinedCount: number;
  /** Samples that actually reached a gate stage's decision (pass or reject), all time. */
  sampleGateCheckedCount: number;
  /** Of those, how many were rejected. */
  sampleGateRejectedCount: number;

  /**
   * ALCOA+ "Attributable" (instrument half) — coverage, not a count alone.
   * `instrumentRequiredResultCount` is the denominator: results against a
   * test marked `requiresInstrument`. `instrumentAttributedResultCount` is
   * how many of those actually carry an instrument. Zero/zero (no test
   * configured to require one) is distinct from some/some — see
   * `probeAttributable`.
   */
  instrumentRequiredResultCount: number;
  instrumentAttributedResultCount: number;

  /**
   * Internal quality control — ISO 15189 §7.3.7.2. `scheduledCount` is
   * analyte/instrument/level/lot combinations with an expected frequency
   * configured and already in effect — "nothing has fallen due yet" when
   * this is 0 even though control material exists. `dueNowCount`/
   * `doneNowCount` are of those, how many currently have a non-excluded run
   * inside their frequency window — the same due-vs-done shape the daily
   * instrument checks board already uses.
   */
  iqcControlMaterialCount: number;
  iqcScheduledCount: number;
  iqcDueNowCount: number;
  iqcDoneNowCount: number;
  iqcRejectedRunCount: number;
  iqcRejectedRunsWithoutActionCount: number;
  iqcSopLinked: boolean;
  /** Rejections tallied by the Westgard rule that fired, e.g. {"1-3s": 2}. */
  iqcRejectionsByRule: Record<string, number>;

  /** External quality assessment / proficiency testing — ISO 15189 §7.3.7.3. */
  eqaEnrolledCount: number;
  eqaTotalRoundCount: number;
  eqaDueRoundCount: number;
  eqaOverdueRoundCount: number;
  eqaRoundsWithReportCount: number;
  eqaUnacceptableCount: number;
  eqaUnacceptableWithoutActionCount: number;
  eqaSopLinked: boolean;

  /** Management review — ISO 15189 §8.9. */
  managementReviewCount: number;
  /** Null when no review has ever been held. */
  latestManagementReviewOverdue: boolean | null;
  latestManagementReviewSigned: boolean;
  latestManagementReviewOverdueActionCount: number;
  /** True when there is no previous review (nothing to have left open), or its actions are all closed. */
  previousManagementReviewActionsClosed: boolean;
  /** Whether a management-review procedure SOP is linked from the controlled document register — see `organization.managementReviewSopId`. */
  managementReviewSopLinked: boolean;
}

async function collectFacts(organizationId: string): Promise<LabFacts> {
  const [
    memberRows,
    projectRows,
    notebookRows,
    sampleRows,
    sopRows,
    protocolRows,
    datasetRows,
    signatureRows,
    equipmentRows,
    calibrationRows,
    competencyRows,
    competencyRecordRows,
    nonconformityRows,
    auditRows,
    instrumentCheckRows,
    checkAdherence,
    activeWebhookRows,
    outboundConnectorRows,
    resultReleaseRows,
    orgWorkflows,
    gateStageRows,
    instrumentAttributionRows,
  ] = await Promise.all([
    db
      .select({
        total: count(),
        admins: sql<number>`COUNT(*) FILTER (WHERE ${member.role} IN ('owner','admin'))::int`,
      })
      .from(member)
      .where(eq(member.organizationId, organizationId)),

    db.select({ total: count() }).from(project).where(eq(project.organizationId, organizationId)),

    db
      .select({
        total: count(),
        finalized: sql<number>`COUNT(*) FILTER (WHERE ${notebook.status} = 'FINALIZED')::int`,
      })
      .from(notebook)
      .innerJoin(project, eq(notebook.projectId, project.id))
      .where(eq(project.organizationId, organizationId)),

    db
      .select({ total: count() })
      .from(sample)
      .innerJoin(project, eq(sample.projectId, project.id))
      .where(eq(project.organizationId, organizationId)),

    db.select({ total: count() }).from(sop).where(eq(sop.organizationId, organizationId)),

    db
      .select({ total: count() })
      .from(protocolTemplate)
      .where(eq(protocolTemplate.organizationId, organizationId)),

    db
      .select({
        total: count(),
        withMetadata: sql<number>`COUNT(*) FILTER (WHERE ${dataSet.description} IS NOT NULL AND ${dataSet.description} <> '')::int`,
      })
      .from(dataSet)
      .where(eq(dataSet.organizationId, organizationId)),

    db
      .select({
        total: count(),
        distinctResources: sql<number>`COUNT(DISTINCT ${electronicSignature.resourceId})::int`,
      })
      .from(electronicSignature)
      .where(
        and(
          eq(electronicSignature.organizationId, organizationId),
          sql`${electronicSignature.invalidatedAt} IS NULL`,
        ),
      ),

    db
      .select({
        total: count(),
        requiring: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration})::int`,
        inCal: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND ${equipment.nextCalibrationDate} IS NOT NULL AND ${equipment.nextCalibrationDate} >= NOW())::int`,
        overdue: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND (${equipment.nextCalibrationDate} IS NULL OR ${equipment.nextCalibrationDate} < NOW()))::int`,
      })
      .from(equipment)
      .where(eq(equipment.organizationId, organizationId)),

    db
      .select({
        total: count(),
        traceable: sql<number>`COUNT(*) FILTER (WHERE ${calibrationRecord.traceableTo} IS NOT NULL AND ${calibrationRecord.traceableTo} <> '')::int`,
      })
      .from(calibrationRecord)
      .where(eq(calibrationRecord.organizationId, organizationId)),

    db
      .select({ total: count() })
      .from(competency)
      .where(eq(competency.organizationId, organizationId)),

    db
      .select({
        total: count(),
        competent: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'COMPETENT')::int`,
        expired: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'EXPIRED' OR (${competencyRecord.validUntil} IS NOT NULL AND ${competencyRecord.validUntil} < NOW()))::int`,
        distinctUsers: sql<number>`COUNT(DISTINCT ${competencyRecord.userId}) FILTER (WHERE ${competencyRecord.status} = 'COMPETENT')::int`,
      })
      .from(competencyRecord)
      .where(eq(competencyRecord.organizationId, organizationId)),

    db
      .select({
        total: count(),
        open: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED'))::int`,
        overdue: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED') AND ${nonconformity.dueAt} IS NOT NULL AND ${nonconformity.dueAt} < NOW())::int`,
        verified: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.effectivenessVerified})::int`,
      })
      .from(nonconformity)
      .where(eq(nonconformity.organizationId, organizationId)),

    db
      .select({
        total: count(),
        // node-postgres returns aggregate timestamps as strings, not Dates —
        // the driver only maps declared timestamp *columns*. Typed as string
        // here and converted below, because claiming `Date` compiles fine and
        // then throws on the first `.toISOString()`.
        oldest: sql<string | null>`MIN(${auditLog.timestamp})`,
        actors: sql<number>`COUNT(DISTINCT ${auditLog.userId})::int`,
      })
      .from(auditLog)
      .where(eq(auditLog.organizationId, organizationId)),

    db
      .select({ total: count() })
      .from(instrumentCheck)
      .where(
        and(eq(instrumentCheck.organizationId, organizationId), eq(instrumentCheck.active, true)),
      ),

    getCheckAdherence(organizationId, 30),

    db
      .select({ total: count() })
      .from(apiWebhook)
      .where(and(eq(apiWebhook.organizationId, organizationId), eq(apiWebhook.status, "active"))),

    // A connector only transmits laboratory data outward if it is both active
    // itself and has at least one enabled endpoint actually pointed outward —
    // an inbound-only connector (pulling a worklist in) sends nothing out.
    db
      .select({ total: sql<number>`COUNT(DISTINCT ${externalConnector.id})::int` })
      .from(externalConnector)
      .innerJoin(connectorEndpoint, eq(connectorEndpoint.connectorId, externalConnector.id))
      .where(
        and(
          eq(externalConnector.organizationId, organizationId),
          eq(externalConnector.status, "active"),
          eq(connectorEndpoint.enabled, true),
          sql`${connectorEndpoint.direction} IN ('outbound', 'bidirectional')`,
        ),
      ),

    db
      .select({ total: sql<number>`COUNT(DISTINCT ${electronicSignature.resourceId})::int` })
      .from(electronicSignature)
      .where(
        and(
          eq(electronicSignature.organizationId, organizationId),
          eq(electronicSignature.meaning, "VERIFICATION"),
          sql`${electronicSignature.invalidatedAt} IS NULL`,
        ),
      ),

    db
      .select({ id: workflow.id, stages: workflow.stages })
      .from(workflow)
      .where(eq(workflow.organizationId, organizationId)),

    db
      .select({
        sampleId: sample.id,
        workflowId: sample.workflowId,
        stageKey: sampleStage.stageKey,
        status: sampleStage.status,
      })
      .from(sampleStage)
      .innerJoin(sample, eq(sampleStage.sampleId, sample.id))
      .innerJoin(project, eq(sample.projectId, project.id))
      .where(
        and(
          eq(project.organizationId, organizationId),
          sql`${sampleStage.status} IN ('COMPLETED', 'REJECTED')`,
        ),
      ),

    // ALCOA+ "Attributable" (instrument half) — coverage over results against
    // instrument-required tests, org-wide, all time.
    db
      .select({
        required: sql<number>`COUNT(*)::int`,
        attributed: sql<number>`COUNT(*) FILTER (WHERE ${sampleResult.instrumentId} IS NOT NULL)::int`,
      })
      .from(sampleResult)
      .innerJoin(labTest, eq(sampleResult.testId, labTest.id))
      .where(and(eq(sampleResult.organizationId, organizationId), eq(labTest.requiresInstrument, true))),
  ]);

  // Chain verification is the expensive one; run it only when there is a trail.
  const auditEntryCount = auditRows[0]?.total ?? 0;
  const chain =
    auditEntryCount > 0
      ? await verifyAuditChain(organizationId)
      : { valid: true, breaks: [] as unknown[] };

  // Count notebooks that carry at least one valid signature.
  const [signedNotebooks] = await db
    .select({ total: sql<number>`COUNT(DISTINCT ${electronicSignature.resourceId})::int` })
    .from(electronicSignature)
    .where(
      and(
        eq(electronicSignature.organizationId, organizationId),
        eq(electronicSignature.resourceType, "NOTEBOOK"),
        sql`${electronicSignature.invalidatedAt} IS NULL`,
      ),
    );

  // Which (workflowId, stageKey) pairs are an actual accept/reject quality
  // gate — see the matching comment in evidence-pack.ts's own copy of this
  // computation (the pack needs it per-period; this one is an all-time count
  // for the live readiness snapshot, so the two cannot share one query).
  const gateStageKeysByWorkflow = new Map<string, Set<string>>(
    orgWorkflows.map((w) => [
      w.id,
      new Set((w.stages as StageDefinition[]).filter((s) => s.allowReject).map((s) => s.key)),
    ]),
  );
  const gateCheckedSampleIds = new Set(
    gateStageRows
      .filter((r) => r.workflowId != null && gateStageKeysByWorkflow.get(r.workflowId)?.has(r.stageKey))
      .map((r) => r.sampleId),
  );
  const gateRejectedSampleIds = new Set(
    gateStageRows
      .filter(
        (r) =>
          r.status === "REJECTED" &&
          r.workflowId != null &&
          gateStageKeysByWorkflow.get(r.workflowId)?.has(r.stageKey),
      )
      .map((r) => r.sampleId),
  );
  const sampleGateDefinedCount = [...gateStageKeysByWorkflow.values()].filter((s) => s.size > 0).length;

  return {
    memberCount: memberRows[0]?.total ?? 0,
    adminCount: memberRows[0]?.admins ?? 0,
    projectCount: projectRows[0]?.total ?? 0,
    notebookCount: notebookRows[0]?.total ?? 0,
    finalizedNotebookCount: notebookRows[0]?.finalized ?? 0,
    signedNotebookCount: signedNotebooks?.total ?? 0,
    sampleCount: sampleRows[0]?.total ?? 0,
    sopCount: sopRows[0]?.total ?? 0,
    protocolCount: protocolRows[0]?.total ?? 0,
    datasetCount: datasetRows[0]?.total ?? 0,
    datasetsWithMetadata: datasetRows[0]?.withMetadata ?? 0,

    auditEntryCount,
    auditChainValid: chain.valid,
    auditChainBreaks: chain.breaks.length,
    auditOldestEntry: auditRows[0]?.oldest ? new Date(auditRows[0].oldest) : null,
    auditDistinctActors: auditRows[0]?.actors ?? 0,

    signatureCount: signatureRows[0]?.total ?? 0,

    equipmentCount: equipmentRows[0]?.total ?? 0,
    equipmentRequiringCalibration: equipmentRows[0]?.requiring ?? 0,
    equipmentInCalibration: equipmentRows[0]?.inCal ?? 0,
    equipmentOverdue: equipmentRows[0]?.overdue ?? 0,
    calibrationRecordCount: calibrationRows[0]?.total ?? 0,
    calibrationsWithTraceability: calibrationRows[0]?.traceable ?? 0,

    instrumentCheckCount: instrumentCheckRows[0]?.total ?? 0,
    instrumentCheckExpected: checkAdherence.expected,
    instrumentCheckPerformed: checkAdherence.performed,
    instrumentCheckAdherence: checkAdherence.percent,

    competencyCount: competencyRows[0]?.total ?? 0,
    competencyRecordCount: competencyRecordRows[0]?.total ?? 0,
    competentRecordCount: competencyRecordRows[0]?.competent ?? 0,
    expiredCompetencyCount: competencyRecordRows[0]?.expired ?? 0,
    membersWithAnyCompetency: competencyRecordRows[0]?.distinctUsers ?? 0,

    nonconformityCount: nonconformityRows[0]?.total ?? 0,
    openNonconformityCount: nonconformityRows[0]?.open ?? 0,
    overdueNonconformityCount: nonconformityRows[0]?.overdue ?? 0,
    verifiedEffectivenessCount: nonconformityRows[0]?.verified ?? 0,

    encryptionEnabled: !!env.ENCRYPTION_KEY,
    aiSovereign: env.AI_MODE !== "cloud",

    activeWebhookCount: activeWebhookRows[0]?.total ?? 0,
    outboundConnectorCount: outboundConnectorRows[0]?.total ?? 0,

    resultReleaseSignatureCount: resultReleaseRows[0]?.total ?? 0,
    sampleGateDefinedCount,
    sampleGateCheckedCount: gateCheckedSampleIds.size,
    sampleGateRejectedCount: gateRejectedSampleIds.size,

    instrumentRequiredResultCount: instrumentAttributionRows[0]?.required ?? 0,
    instrumentAttributedResultCount: instrumentAttributionRows[0]?.attributed ?? 0,

    ...(await collectIqcFacts(organizationId)),
    ...(await collectEqaFacts(organizationId)),
    ...(await collectManagementReviewFacts(organizationId)),
  };
}

async function collectManagementReviewFacts(organizationId: string): Promise<
  Pick<
    LabFacts,
    | "managementReviewCount"
    | "latestManagementReviewOverdue"
    | "latestManagementReviewSigned"
    | "latestManagementReviewOverdueActionCount"
    | "previousManagementReviewActionsClosed"
    | "managementReviewSopLinked"
  >
> {
  const [orgRow, countRow, latest] = await Promise.all([
    db
      .select({
        intervalMonths: organization.managementReviewIntervalMonths,
        managementReviewSopId: organization.managementReviewSopId,
      })
      .from(organization)
      .where(eq(organization.id, organizationId))
      .limit(1),
    db.select({ total: count() }).from(managementReview).where(eq(managementReview.organizationId, organizationId)),
    db
      .select()
      .from(managementReview)
      .where(eq(managementReview.organizationId, organizationId))
      .orderBy(desc(managementReview.reviewDate))
      .limit(2),
  ]);

  const managementReviewSopLinked = !!orgRow[0]?.managementReviewSopId;

  if (!latest.length) {
    return {
      managementReviewCount: 0,
      latestManagementReviewOverdue: null,
      latestManagementReviewSigned: false,
      latestManagementReviewOverdueActionCount: 0,
      previousManagementReviewActionsClosed: true,
      managementReviewSopLinked,
    };
  }

  const [mostRecent, previous] = latest;
  const intervalMonths = orgRow[0]?.intervalMonths ?? 12;
  const dueBy = new Date(mostRecent.reviewDate);
  dueBy.setMonth(dueBy.getMonth() + intervalMonths);

  const [signatureRows, overdueActionRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(electronicSignature)
      .where(
        and(
          eq(electronicSignature.organizationId, organizationId),
          eq(electronicSignature.resourceType, "MANAGEMENT_REVIEW"),
          eq(electronicSignature.resourceId, mostRecent.id),
          sql`${electronicSignature.invalidatedAt} IS NULL`,
        ),
      ),

    db
      .select({ total: count() })
      .from(managementReviewAction)
      .where(
        and(
          eq(managementReviewAction.reviewId, mostRecent.id),
          sql`${managementReviewAction.status} NOT IN ('COMPLETED', 'CANCELLED')`,
          sql`${managementReviewAction.dueDate} < NOW()`,
        ),
      ),
  ]);

  let previousActionsClosed = true;
  if (previous) {
    const [openFromPrevious] = await db
      .select({ total: count() })
      .from(managementReviewAction)
      .where(
        and(
          eq(managementReviewAction.reviewId, previous.id),
          sql`${managementReviewAction.status} NOT IN ('COMPLETED', 'CANCELLED')`,
        ),
      );
    previousActionsClosed = (openFromPrevious?.total ?? 0) === 0;
  }

  return {
    managementReviewCount: countRow[0]?.total ?? 0,
    latestManagementReviewOverdue: dueBy < new Date(),
    latestManagementReviewSigned: (signatureRows[0]?.total ?? 0) > 0,
    latestManagementReviewOverdueActionCount: overdueActionRows[0]?.total ?? 0,
    previousManagementReviewActionsClosed: previousActionsClosed,
    managementReviewSopLinked,
  };
}

async function collectEqaFacts(organizationId: string): Promise<
  Pick<
    LabFacts,
    | "eqaEnrolledCount"
    | "eqaTotalRoundCount"
    | "eqaDueRoundCount"
    | "eqaOverdueRoundCount"
    | "eqaRoundsWithReportCount"
    | "eqaUnacceptableCount"
    | "eqaUnacceptableWithoutActionCount"
    | "eqaSopLinked"
  >
> {
  const now = new Date();
  const [schemeRows, roundRows, resultRows, orgRow] = await Promise.all([
    db.select({ total: count() }).from(eqaScheme).where(and(eq(eqaScheme.organizationId, organizationId), eq(eqaScheme.active, true))),

    db
      .select({
        total: count(),
        due: sql<number>`COUNT(*) FILTER (WHERE ${eqaRound.resultDueDate} IS NOT NULL AND ${eqaRound.resultDueDate} <= ${now})::int`,
        overdue: sql<number>`COUNT(*) FILTER (WHERE ${eqaRound.resultDueDate} IS NOT NULL AND ${eqaRound.resultDueDate} <= ${now} AND ${eqaRound.submittedDate} IS NULL)::int`,
        withReport: sql<number>`COUNT(*) FILTER (WHERE ${eqaRound.reportStoragePath} IS NOT NULL)::int`,
      })
      .from(eqaRound)
      .where(eq(eqaRound.organizationId, organizationId)),

    db
      .select({
        nonconformityId: eqaResult.nonconformityId,
        actionCount: sql<number>`COUNT(${capaAction.id})::int`,
      })
      .from(eqaResult)
      .leftJoin(capaAction, eq(capaAction.nonconformityId, eqaResult.nonconformityId))
      .where(and(eq(eqaResult.organizationId, organizationId), eq(eqaResult.acceptable, false)))
      .groupBy(eqaResult.nonconformityId),

    db.select({ eqaSopId: organization.eqaSopId }).from(organization).where(eq(organization.id, organizationId)).limit(1),
  ]);

  return {
    eqaEnrolledCount: schemeRows[0]?.total ?? 0,
    eqaTotalRoundCount: roundRows[0]?.total ?? 0,
    eqaDueRoundCount: roundRows[0]?.due ?? 0,
    eqaOverdueRoundCount: roundRows[0]?.overdue ?? 0,
    eqaRoundsWithReportCount: roundRows[0]?.withReport ?? 0,
    eqaUnacceptableCount: resultRows.length,
    eqaUnacceptableWithoutActionCount: resultRows.filter((r) => r.actionCount === 0).length,
    eqaSopLinked: !!orgRow[0]?.eqaSopId,
  };
}

/**
 * Internal quality control facts — kept as its own pass rather than folded
 * into the big `Promise.all` above: the "due vs done" computation needs the
 * scheduled rows back before it can ask whether each one currently has a
 * run, so it is inherently two round trips, not one query.
 */
async function collectIqcFacts(organizationId: string): Promise<
  Pick<
    LabFacts,
    | "iqcControlMaterialCount"
    | "iqcScheduledCount"
    | "iqcDueNowCount"
    | "iqcDoneNowCount"
    | "iqcRejectedRunCount"
    | "iqcRejectedRunsWithoutActionCount"
    | "iqcSopLinked"
    | "iqcRejectionsByRule"
  >
> {
  const [materialRows, scheduled, rejectedRunGroups, rejectedRows, orgRow, rejectedViolationRows] = await Promise.all([
    db
      .select({ total: count() })
      .from(controlMaterial)
      .where(eq(controlMaterial.organizationId, organizationId)),

    db
      .select({
        testId: iqcAnalyteLimit.testId,
        instrumentId: iqcAnalyteLimit.instrumentId,
        level: iqcAnalyteLimit.level,
        lot: iqcAnalyteLimit.lot,
        frequency: iqcAnalyteLimit.expectedFrequency,
      })
      .from(iqcAnalyteLimit)
      .where(
        and(
          eq(iqcAnalyteLimit.organizationId, organizationId),
          sql`${iqcAnalyteLimit.supersededAt} IS NULL`,
          sql`${iqcAnalyteLimit.expectedFrequency} IS NOT NULL`,
          sql`${iqcAnalyteLimit.effectiveDate} <= NOW()`,
        ),
      ),

    db
      .select({ total: sql<number>`COUNT(DISTINCT ${iqcRun.runGroupId})::int` })
      .from(iqcRun)
      .where(and(eq(iqcRun.organizationId, organizationId), eq(iqcRun.severity, "reject"))),

    db
      .select({
        nonconformityId: iqcRun.nonconformityId,
        actionCount: sql<number>`COUNT(${capaAction.id})::int`,
      })
      .from(iqcRun)
      .leftJoin(capaAction, eq(capaAction.nonconformityId, iqcRun.nonconformityId))
      .where(
        and(
          eq(iqcRun.organizationId, organizationId),
          eq(iqcRun.severity, "reject"),
          sql`${iqcRun.nonconformityId} IS NOT NULL`,
        ),
      )
      .groupBy(iqcRun.nonconformityId),

    db
      .select({ iqcSopId: organization.iqcSopId })
      .from(organization)
      .where(eq(organization.id, organizationId))
      .limit(1),

    db
      .select({ violations: iqcRun.violations })
      .from(iqcRun)
      .where(and(eq(iqcRun.organizationId, organizationId), eq(iqcRun.severity, "reject"))),
  ]);

  const iqcRejectionsByRule: Record<string, number> = {};
  for (const row of rejectedViolationRows) {
    for (const v of row.violations ?? []) {
      if (v.severity !== "reject") continue;
      iqcRejectionsByRule[v.rule] = (iqcRejectionsByRule[v.rule] ?? 0) + 1;
    }
  }

  const dueNow = scheduled; // every scheduled combination is, by definition, due at its own cadence right now.
  let doneNowCount = 0;
  if (dueNow.length > 0) {
    const now = new Date();
    const runs = await db
      .select({
        testId: iqcRun.testId,
        instrumentId: iqcRun.instrumentId,
        level: iqcRun.level,
        lot: iqcRun.lot,
        performedAt: iqcRun.performedAt,
      })
      .from(iqcRun)
      .where(and(eq(iqcRun.organizationId, organizationId), sql`${iqcRun.excludedAt} IS NULL`));

    for (const s of dueNow) {
      const windowDays = FREQUENCY_WINDOW_DAYS[(s.frequency ?? "DAILY") as CheckFrequency];
      const floor = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);
      const hasRecentRun = runs.some(
        (r) =>
          r.testId === s.testId &&
          r.instrumentId === s.instrumentId &&
          r.level === s.level &&
          r.lot === s.lot &&
          r.performedAt >= floor,
      );
      if (hasRecentRun) doneNowCount += 1;
    }
  }

  return {
    iqcControlMaterialCount: materialRows[0]?.total ?? 0,
    iqcScheduledCount: scheduled.length,
    iqcDueNowCount: dueNow.length,
    iqcDoneNowCount: doneNowCount,
    iqcRejectedRunCount: rejectedRunGroups[0]?.total ?? 0,
    iqcRejectedRunsWithoutActionCount: rejectedRows.filter((r) => r.actionCount === 0).length,
    iqcSopLinked: !!orgRow[0]?.iqcSopId,
    iqcRejectionsByRule,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Probes
// ──────────────────────────────────────────────────────────────────────────────

type Probe = (f: LabFacts) => Omit<RequirementAssessment, "key" | "title" | "section" | "description">;

const satisfied = (evidence: string): ReturnType<Probe> => ({ state: "SATISFIED", evidence });

const gap = (evidence: string, remediation: string, actionPath?: string): ReturnType<Probe> => ({
  state: "NOT_SATISFIED",
  evidence,
  remediation,
  actionPath,
});

const partial = (evidence: string, remediation: string, actionPath?: string): ReturnType<Probe> => ({
  state: "PARTIAL",
  evidence,
  remediation,
  actionPath,
});

const manual = (evidence: string, remediation: string): ReturnType<Probe> => ({
  state: "MANUAL",
  evidence,
  remediation,
});

/** Audit trail exists, is chained, and verifies. */
const probeAuditTrail: Probe = (f) => {
  if (f.auditEntryCount === 0) {
    return gap(
      "No audit entries have been recorded.",
      "The audit trail populates automatically as work is done. Record some laboratory activity, then re-run this assessment.",
      "/audit",
    );
  }
  if (!f.auditChainValid) {
    return gap(
      `The audit trail contains ${f.auditEntryCount} entries but integrity verification found ${f.auditChainBreaks} break(s).`,
      "Investigate immediately — a broken chain indicates records were altered or removed outside the application. Open the integrity report for the affected entries.",
      "/audit/integrity",
    );
  }
  return satisfied(
    `${f.auditEntryCount.toLocaleString()} time-stamped entries from ${f.auditDistinctActors} user(s), cryptographically chained and verified intact${
      f.auditOldestEntry ? `, covering records since ${f.auditOldestEntry.toISOString().slice(0, 10)}` : ""
    }.`,
  );
};

/**
 * ALCOA+ "Attributable" — the only PROBES consumer of this key — names two
 * things, not one: "attributable to the person who generated it, **and to
 * the instrument that generated it**". The system genuinely evidences the
 * first half (named accounts, every action logged with timestamp and IP).
 * It does not evidence the second: equipment in Archon is assigned to a
 * *research project* (see `projectEquipmentUsage`), a coarse, period-long
 * assignment — not to the specific record or result a reading produced. A
 * laboratory that needs per-result instrument attribution has to add it as
 * a field on the stage or test that captures the reading; nothing here does
 * that automatically. This can therefore never be SATISFIED from counts
 * alone, however many accounts or logged actions there are.
 */
const probeAttributable: Probe = (f) => {
  if (f.memberCount === 0) return gap("No members are enrolled.", "Invite laboratory staff.", "/settings/members");
  if (f.auditEntryCount === 0) {
    return partial(
      `Person: ${f.memberCount} member(s) hold individual accounts, but no activity has been recorded yet, so attribution-by-activity is unproven. Instrument: no instrument-required test has produced a result yet — see below.`,
      "Begin recording activity so person-level attribution has something to point to.",
      "/settings/members",
    );
  }

  const personEvidence = `Person: every record is bound to one of ${f.memberCount} individually authenticated accounts; ${f.auditEntryCount.toLocaleString()} action(s) are attributed to a named user with timestamp and IP address — fully evidenced.`;

  // No test is configured to require an instrument at all — unchanged from
  // the prior behaviour: instrument attribution is simply not in use here,
  // which is a different fact from "in use but incomplete".
  if (f.instrumentRequiredResultCount === 0) {
    return {
      ...partial(
        `${personEvidence} Instrument: no test is configured to require one (Settings → Tests), so no result's instrument half can be evidenced either way.`,
        "Mark the tests where a measurement is instrument-produced as requiring an instrument, then record the instrument used at result entry.",
        "/clinical/tests",
      ),
      badgeLabel: "Supported by system controls",
    };
  }

  const covered = f.instrumentAttributedResultCount;
  const required = f.instrumentRequiredResultCount;
  const coveragePct = Math.round((covered / required) * 100);

  if (covered === required) {
    return satisfied(
      `${personEvidence} Instrument: all ${required.toLocaleString()} result(s) against an instrument-required test carry the instrument that produced them, each with a snapshot of its calibration and daily-check status taken at the moment of use.`,
    );
  }

  return {
    ...satisfied(
      `${personEvidence} Instrument: ${covered.toLocaleString()} of ${required.toLocaleString()} result(s) (${coveragePct}%) against an instrument-required test carry the instrument that produced them; the remainder were entered without one, so this half is only partly evidenced.`,
    ),
    badgeLabel: "Supported by system controls",
  };
};

// ──────────────────────────────────────────────────────────────────────────────
// ALCOA+ — one dedicated probe per letter.
//
// These used to share four generic probes (`probeRawData`, `probeAuditTrail`,
// `probeEnduring`, `probeAvailable`) between six different letters, so e.g.
// "Legible", "Original" and "Complete" all rendered the exact same sentence
// about notebook/sample counts — true of each, but not what any of those
// three letters actually asks, and visibly copy-pasted to anyone reading two
// of the cards side by side. Each probe below answers its own letter's own
// definition, states plainly which half is system-evidenced and which half
// is not, and never treats "the count is above zero" as the full answer.
// ──────────────────────────────────────────────────────────────────────────────

const probeAlcoaLegible: Probe = (f) => {
  if (f.notebookCount === 0 && f.sampleCount === 0) {
    return gap("No records exist yet to assess legibility.", "Begin recording work in the notebook and sample modules.", "/eln");
  }
  return satisfied(
    `All ${f.notebookCount} notebook record(s) and ${f.sampleCount} sample record(s) are stored as structured, typed electronic fields and rendered through one consistent interface — there is no handwriting to misread and no scanned image standing in for the data itself. Long-term readability past this deployment's own lifetime depends on exporting to a documented format periodically; that export step is the laboratory's own responsibility, not something this check can see.`,
  );
};

const probeAlcoaContemporaneous: Probe = (f) => {
  if (f.auditEntryCount === 0) {
    return gap("No audit entries have been recorded.", "Record some laboratory activity, then re-run this assessment.", "/audit");
  }
  return satisfied(
    `Every one of ${f.auditEntryCount.toLocaleString()} recorded actions carries a server-assigned timestamp set at the moment of the write — the application has no field through which a user can type or backdate a creation time, so contemporaneous recording holds by construction rather than by diligence.${
      f.auditOldestEntry ? ` Oldest entry: ${f.auditOldestEntry.toISOString().slice(0, 10)}.` : ""
    }`,
  );
};

/**
 * ALCOA+ "Original": "the first recording of data is the original... raw
 * data must be preserved; transcription errors must be avoided." Immutability
 * and version history genuinely preserve whatever was first written — the
 * system can prove that. It cannot prove the first writing itself was
 * transcribed correctly from an instrument readout or observation; that is a
 * human diligence question no log can answer. Never SATISFIED on its own.
 */
const probeAlcoaOriginal: Probe = (f) => {
  if (f.notebookCount === 0 && f.sampleCount === 0) {
    return gap("No records exist yet to assess.", "Begin recording work in the notebook and sample modules.", "/eln");
  }
  if (!f.auditChainValid) {
    return gap(
      "The first recording cannot be shown to be preserved — the audit chain does not verify.",
      "Investigate the integrity failure before relying on any record as original.",
      "/audit/integrity",
    );
  }
  return {
    ...partial(
      `Finalized notebook entries are immutable and every sample stage keeps its full edit history, so once written, the first recording of a result is preserved and any later change is visible rather than silently overwriting it — that half is evidenced. What the system cannot verify is whether the value entered matches what the instrument or observation actually produced; that depends on the analyst transcribing correctly, which is a laboratory practice, not a system state.`,
      "Have a second person verify transcribed values against the source reading for results that matter, and record that check — e.g. as a stage note or a competency-backed countersignature.",
      "/eln",
    ),
    badgeLabel: SYSTEM_CANNOT_FULLY_SATISFY.alcoa_o,
  };
};

/**
 * ALCOA+ "Accurate": the audit trail proves a value was not altered after
 * the fact. It is structurally unable to prove the value was correct when it
 * was first written — that a result reflects what was actually measured is
 * an analytical judgement, not a property a hash chain can certify. Always
 * PARTIAL; no volume of verified entries changes what the chain can attest to.
 */
const probeAlcoaAccurate: Probe = (f) => {
  if (f.auditEntryCount === 0) {
    return gap("No audit entries have been recorded.", "Record some laboratory activity, then re-run this assessment.", "/audit");
  }
  if (!f.auditChainValid) {
    return gap(
      "Accuracy cannot be assessed — the audit chain does not verify, so even non-alteration cannot be shown.",
      "Investigate the integrity failure before relying on any record.",
      "/audit/integrity",
    );
  }
  return {
    ...partial(
      `The tamper-evident chain proves ${f.auditEntryCount.toLocaleString()} recorded value(s) have not been altered since they were written. It cannot prove any one of them was correct when written — whether a result reflects what was actually measured is a question for the analyst and the method, not for a log.`,
      "Build accuracy checks into the method itself — duplicate measurements, control materials, or a second reviewer for results above a defined risk threshold — and record the outcome.",
      "/quality",
    ),
    badgeLabel: SYSTEM_CANNOT_FULLY_SATISFY.alcoa_ac,
  };
};

/**
 * ALCOA+ "Consistent": date/time format is standardised by the system,
 * structurally, for every entry regardless of who recorded it or which
 * module they used — that half is a real system guarantee. Whether numbering
 * schemes and recording practices are applied the same way across different
 * studies and over time is a question about the laboratory's own procedures,
 * which the system does not police. Always PARTIAL.
 */
const probeAlcoaConsistent: Probe = (f) => {
  if (f.auditEntryCount === 0) {
    return gap("No audit entries have been recorded.", "Record some laboratory activity, then re-run this assessment.", "/audit");
  }
  return {
    ...partial(
      `Timestamp format is standardised across the whole system — every one of ${f.auditEntryCount.toLocaleString()} entries carries the same UTC format however and wherever it was recorded, so that half of consistency is structural rather than a matter of individual discipline. Whether sample numbering and recording practices are applied the same way across different studies and over time is a laboratory procedure the system does not enforce.`,
      "Document your numbering and recording conventions in a controlled SOP and check adherence at internal audit.",
      "/sops",
    ),
    badgeLabel: SYSTEM_CANNOT_FULLY_SATISFY.alcoa_cn,
  };
};

const probeAlcoaEnduring: Probe = (f) =>
  f.encryptionEnabled
    ? satisfied(
        `Records are held in PostgreSQL with full version history, immutable finalization once a notebook entry is signed, and AES-256-GCM field-level encryption at rest — retained indefinitely by default, never auto-deleted. How long your laboratory is actually required to retain a given record is a regulatory and policy question this system does not set for you; configure your database backup schedule and retention to match it.`,
      )
    : partial(
        "Records are durably stored with full version history and immutable finalization, but field-level encryption at rest is not enabled, so endurance against a stolen disk or backup is weaker than the design supports.",
        "Set ENCRYPTION_KEY to enable AES-256-GCM encryption of sensitive fields. Confirm database backups are configured, tested, and cover a retention period matching your regulatory obligation.",
        "/settings",
      );

const probeAlcoaAvailable: Probe = (f) =>
  satisfied(
    `Every record is retrievable on demand through the interface and the versioned REST API, exportable as CSV, and can be bundled into this evidence pack — availability does not depend on a particular person being reachable or a particular workstation being alive. ${f.auditEntryCount.toLocaleString()} audit entries are themselves queryable by user, action, resource and date, so "available" extends to the record of who did what, not only to the work product.`,
  );

const probeSignatures: Probe = (f) => {
  if (f.finalizedNotebookCount === 0 && f.signatureCount === 0) {
    return partial(
      "Electronic signature capability is present, but nothing has been signed yet.",
      "Finalize a notebook entry to capture an electronic signature with signer identity, meaning and content hash.",
      "/eln",
    );
  }
  if (f.finalizedNotebookCount > f.signedNotebookCount) {
    return partial(
      `${f.signedNotebookCount} of ${f.finalizedNotebookCount} finalized entries carry an electronic signature.`,
      "Finalized records created before signatures were enabled should be reviewed and counter-signed.",
      "/eln",
    );
  }
  return satisfied(
    `${f.signatureCount} electronic signature(s) recorded. Each captures signer name, role, meaning, timestamp, IP address and a SHA-256 digest of the signed content.`,
  );
};

// ──────────────────────────────────────────────────────────────────────────────
// ISO 15189 requirements added for round 3 — each scored from real system
// state the same way every other probe is, rather than left as a thematic
// grouping under an existing requirement. IQC and EQA are the honest
// exception: Archon has no module for either, so both are a plain NOT_SATISFIED
// gap rather than a borrowed or invented satisfied state.
// ──────────────────────────────────────────────────────────────────────────────

/** ISO 15189 §7.6, §8.4 — control of data and information management, and of records. */
const probeDataAndRecordsControl: Probe = (f) => {
  if (!f.auditChainValid) {
    return gap(
      "The audit trail — the system of record for who changed what, and when — does not currently verify.",
      "Investigate the integrity failure before relying on any record control claim.",
      "/audit/integrity",
    );
  }
  if (f.auditEntryCount === 0) {
    return gap("No record activity has been logged yet.", "Begin recording laboratory work.", "/audit");
  }
  return partial(
    `${f.auditEntryCount.toLocaleString()} record-changing and access events are held in a tamper-evident, cryptographically chained log, currently verified intact, covering data entry, amendment and access across the system.${
      f.encryptionEnabled
        ? " Sensitive fields are also encrypted at rest."
        : " Field-level encryption at rest is not enabled — see the Equipment and calibration status section's technical-controls table."
    } What this does not evidence is the laboratory's documented records-control procedure itself (retention schedule, access authorisation policy, archival and disposal rules) — those are organisational decisions this system supports but does not write on the laboratory's behalf.`,
    "Document a records-control procedure covering retention, access authorisation, archival and disposal, and reference this system's audit trail as its technical control.",
    "/audit",
  );
};

/** ISO 15189 §7.2.6 — sample receipt and rejection at the pre-examination quality gate. */
const probeSampleReceiptGate: Probe = (f) => {
  if (f.sampleCount === 0) {
    return gap("No sample has been received into the system yet.", "Receive a sample to exercise acceptance criteria.", "/samples");
  }
  if (f.sampleGateDefinedCount === 0) {
    return gap(
      "No workflow in this laboratory defines an accept/reject quality gate stage, so no sample's acceptance can be evidenced as checked — only imported.",
      "Mark the appropriate intake stage of each sample workflow as a quality gate (allowReject) under Settings → Workflows.",
      "/settings",
    );
  }
  if (f.sampleGateCheckedCount === 0) {
    return partial(
      "An accept/reject quality gate is defined in at least one workflow, but no sample has yet reached a gate decision.",
      "Advance a sample through to its gate stage to exercise the acceptance check.",
      "/samples",
    );
  }
  return satisfied(
    `${f.sampleGateCheckedCount.toLocaleString()} sample(s) have reached an accept/reject quality gate decision (${f.sampleGateRejectedCount.toLocaleString()} rejected), recorded with the stage, decision, reason and the staff member who made it.`,
  );
};

/** ISO 15189 §7.4.1.2 — review and release of results for reporting. */
const probeResultReleaseControl: Probe = (f) => {
  if (f.sampleCount === 0) {
    return gap("No sample exists yet to carry a result release decision.", "Receive and test a sample.", "/samples");
  }
  if (f.resultReleaseSignatureCount === 0) {
    return partial(
      "Electronic signing is available for result release, but no result has been authorised for reporting yet.",
      "Release a result for reporting to capture the required release signature.",
      "/samples",
    );
  }
  return satisfied(
    `${f.resultReleaseSignatureCount.toLocaleString()} result release(s) are recorded as a distinct electronic signature (meaning: VERIFICATION) — who released it, when, and a content digest binding the signature to the exact result reported, separate from whoever performed the testing.`,
  );
};

/**
 * ISO 15189 §7.3.7.2 — internal quality control, via Westgard multirule
 * (src/lib/lab/westgard.ts) against control material.
 *
 * The ladder: no control material configured is a real NOT_SATISFIED gap —
 * the capability exists and nobody has set it up. Configured but nothing
 * scheduled/due yet is N/A, not a clean pass. Once runs exist, below-100%
 * adherence or an un-actioned rejection is PARTIAL. 100% adherence with
 * every rejection actioned caps at "Supported by system controls" until an
 * IQC procedure SOP is linked from the controlled document register — only
 * then is it SATISFIED. The SOP link is a laboratory-authored procedure
 * this system cannot write on the laboratory's behalf, which is exactly
 * the kind of claim `badgeLabel` exists to avoid overstating.
 */
const probeInternalQualityControl: Probe = (f) => {
  if (f.iqcControlMaterialCount === 0) {
    return gap(
      "No internal quality control material is configured. Internal QC is built and ready to use — this is a real gap, not a capability Archon lacks.",
      "Register a control material and set Westgard limits for each analyte/instrument/level/lot under Quality → Internal QC.",
      "/quality/iqc",
    );
  }
  if (f.iqcScheduledCount === 0) {
    return {
      ...gap(
        `${f.iqcControlMaterialCount} control material(s) configured, but no analyte has an expected frequency set yet, so nothing has fallen due — distinct from no control material being configured at all.`,
        "Set an expected frequency on each analyte's internal QC limits.",
        "/quality/iqc",
      ),
      badgeLabel: "N/A — nothing to evaluate",
    };
  }

  const adherencePct = f.iqcDueNowCount > 0 ? Math.round((f.iqcDoneNowCount / f.iqcDueNowCount) * 100) : 100;
  const fullAdherence = f.iqcDoneNowCount === f.iqcDueNowCount;
  const allRejectionsActioned = f.iqcRejectedRunsWithoutActionCount === 0;

  if (!fullAdherence || !allRejectionsActioned) {
    return partial(
      `${f.iqcDoneNowCount} of ${f.iqcDueNowCount} due analyte/level/lot combination(s) (${adherencePct}%) have a current internal QC run. ${f.iqcRejectedRunCount} run(s) have been rejected by Westgard rule, of which ${f.iqcRejectedRunsWithoutActionCount} have no recorded corrective action.`,
      "Bring adherence to 100% and record a corrective action for every rejected run before it can be marked resolved.",
      "/quality/iqc",
    );
  }

  const evidence = `${f.iqcDoneNowCount} of ${f.iqcDueNowCount} due analyte/level/lot combination(s) (100%) have a current internal QC run. ${f.iqcRejectedRunCount} run(s) have been rejected by Westgard rule; every one has a recorded corrective action.`;

  if (!f.iqcSopLinked) {
    return {
      ...satisfied(
        `${evidence} No internal QC procedure SOP is linked from the controlled document register, so the documented procedure behind these numbers is not itself evidenced.`,
      ),
      badgeLabel: "Supported by system controls",
    };
  }

  return satisfied(`${evidence} An internal QC procedure SOP is linked from the controlled document register.`);
};

/** ISO 15189 §7.3.7.3 — external quality assessment / proficiency testing. No module exists; an honest gap. */
/**
 * ISO 15189 §7.3.7.3 — external quality assessment / proficiency testing.
 * Same ladder shape as internal QC: not enrolled is a real gap; enrolled
 * with nothing due yet is N/A; an overdue round or an unactioned
 * unacceptable result is PARTIAL; every due round submitted and evaluated
 * with every unacceptable result actioned caps at "Supported by system
 * controls" until the provider's report is attached for every round and an
 * EQA procedure SOP is linked — only then SATISFIED.
 */
const probeExternalQualityAssessment: Probe = (f) => {
  if (f.eqaEnrolledCount === 0) {
    return gap(
      "This laboratory is not enrolled in any external quality assessment / proficiency testing scheme.",
      "Enrol in a scheme comparable to your examination procedures under Quality → EQA.",
      "/quality/eqa",
    );
  }
  if (f.eqaDueRoundCount === 0) {
    return {
      ...gap(
        `Enrolled in ${f.eqaEnrolledCount} scheme(s), but no round has a result due yet.`,
        "Create a round once the provider distributes one.",
        "/quality/eqa",
      ),
      badgeLabel: "N/A — nothing to evaluate",
    };
  }

  const allSubmitted = f.eqaOverdueRoundCount === 0;
  const allActioned = f.eqaUnacceptableWithoutActionCount === 0;

  if (!allSubmitted || !allActioned) {
    return partial(
      `${f.eqaDueRoundCount - f.eqaOverdueRoundCount} of ${f.eqaDueRoundCount} due round(s) submitted (${f.eqaOverdueRoundCount} overdue). ${f.eqaUnacceptableCount} unacceptable result(s) recorded, of which ${f.eqaUnacceptableWithoutActionCount} have no recorded corrective action.`,
      "Submit every overdue round and record a corrective action for every unacceptable result.",
      "/quality/eqa",
    );
  }

  const evidence = `${f.eqaDueRoundCount} of ${f.eqaDueRoundCount} due round(s) submitted, none overdue. ${f.eqaUnacceptableCount} unacceptable result(s) recorded; every one has a recorded corrective action.`;
  const reportsComplete = f.eqaRoundsWithReportCount === f.eqaTotalRoundCount && f.eqaTotalRoundCount > 0;

  if (!reportsComplete || !f.eqaSopLinked) {
    const missing = [
      !reportsComplete ? `the provider's report is attached for only ${f.eqaRoundsWithReportCount} of ${f.eqaTotalRoundCount} round(s)` : null,
      !f.eqaSopLinked ? "no EQA procedure SOP is linked from the controlled document register" : null,
    ]
      .filter(Boolean)
      .join("; ");
    return {
      ...satisfied(`${evidence} However, ${missing}.`),
      badgeLabel: "Supported by system controls",
    };
  }

  return satisfied(
    `${evidence} The provider's report is attached for every round, and an EQA procedure SOP is linked from the controlled document register.`,
  );
};

/**
 * Management review — ISO 15189 §8.9 (and the equivalent ISO 9001 §9.3 /
 * ICH Q10 clause, which share this probe since both ask the same
 * organisational question). No review held is a real gap. A review held
 * but unsigned, overdue for the next one, or carrying an overdue action is
 * PARTIAL. A current, signed review with every action owned and dated
 * caps at "Supported by system controls" until the previous review's own
 * actions are also closed or tracked — only then SATISFIED.
 */
const probeManagementReview: Probe = (f) => {
  if (f.managementReviewCount === 0) {
    return gap(
      "No management review has been recorded.",
      "Convene a management review covering the standard agenda inputs under Quality → Management Review.",
      "/quality/management-review",
    );
  }

  const issues: string[] = [];
  if (!f.latestManagementReviewSigned) issues.push("the most recent review's minutes are not yet signed");
  if (f.latestManagementReviewOverdue) issues.push("the next review is overdue");
  if (f.latestManagementReviewOverdueActionCount > 0) {
    issues.push(`${f.latestManagementReviewOverdueActionCount} action(s) from the most recent review are overdue`);
  }

  if (issues.length > 0) {
    return partial(
      `${f.managementReviewCount} management review(s) recorded. ${issues.join("; ")}.`,
      "Sign the minutes, hold the next review within the configured interval, and close or reschedule overdue actions.",
      "/quality/management-review",
    );
  }

  const evidence = `${f.managementReviewCount} management review(s) recorded. The most recent review is current, its minutes are signed, and no action from it is overdue.`;

  if (!f.previousManagementReviewActionsClosed) {
    return {
      ...satisfied(`${evidence} However, the previous review's own actions are not all closed or tracked.`),
      badgeLabel: "Supported by system controls",
    };
  }

  return satisfied(`${evidence} The previous review's actions are closed or tracked.`);
};

/**
 * ISO 15189:2022 §8.9 management review, tracked as its own scored
 * requirement (iso15189_14) — distinct from `probeManagementReview` above,
 * which answers the softer ISO 9001/ICH Q10 question about cadence and
 * signed minutes. This probe follows the exact same SOP-linked ladder as
 * internal QC and EQA: no review recorded at all is a real gap; a review
 * recorded but with no management-review procedure SOP linked from the
 * controlled document register caps at "Supported by system controls";
 * only a review that exists AND has a linked SOP earns SATISFIED.
 */
const probeManagementReviewIso15189: Probe = (f) => {
  if (f.managementReviewCount === 0) {
    return gap(
      "No management review has been recorded.",
      "Convene a management review covering the standard agenda inputs under Quality → Management Review, and link the management-review procedure SOP from the controlled document register.",
      "/quality/management-review",
    );
  }

  const evidence = `${f.managementReviewCount} management review(s) recorded.`;

  if (!f.managementReviewSopLinked) {
    return {
      ...satisfied(
        `${evidence} No management-review procedure SOP is linked from the controlled document register, so the documented procedure behind these reviews is not itself evidenced.`,
      ),
      badgeLabel: "Supported by system controls",
    };
  }

  return satisfied(`${evidence} A management-review procedure SOP is linked from the controlled document register.`);
};

const probeAccessControl: Probe = (f) => {
  if (f.memberCount === 0) return gap("No members enrolled.", "Invite staff and assign roles.", "/settings/members");
  if (f.adminCount === 0) {
    return gap(
      "No owner or administrator is assigned.",
      "Assign at least one administrator responsible for access control.",
      "/settings/members",
    );
  }
  return satisfied(
    `Access is limited to ${f.memberCount} authenticated account(s) with role-based authorisation (${f.adminCount} administrator(s)). Sessions expire after 7 days and every organisation-scoped query is tenant-isolated.`,
  );
};

const probeAuthorityChecks: Probe = (f) =>
  satisfied(
    `Role-based authority checks are enforced on every mutation. ${f.adminCount} administrator(s) and ${
      f.memberCount - f.adminCount
    } member(s) hold distinct permission sets; finalized records reject modification.`,
  );

const probeTraining: Probe = (f) => {
  if (f.competencyCount === 0) {
    return gap(
      "No competencies have been defined.",
      "Define the competencies your laboratory authorises staff to perform, then record training and assessment against them.",
      "/competency",
    );
  }
  if (f.competentRecordCount === 0) {
    return gap(
      `${f.competencyCount} competenc(ies) defined, but no member has been assessed as competent.`,
      "Record training completion and an independent competency assessment for each analyst.",
      "/competency",
    );
  }
  if (f.expiredCompetencyCount > 0) {
    return partial(
      `${f.competentRecordCount} current authorisation(s) across ${f.membersWithAnyCompetency} staff member(s), but ${f.expiredCompetencyCount} have expired.`,
      "Revalidate expired competencies — performing work under a lapsed authorisation is a finding.",
      "/competency",
    );
  }
  return satisfied(
    `${f.competentRecordCount} current competency authorisation(s) covering ${f.membersWithAnyCompetency} of ${f.memberCount} staff member(s), each independently assessed and dated.`,
  );
};

const probeEquipment: Probe = (f) => {
  if (f.equipmentCount === 0) {
    return gap(
      "No equipment is registered.",
      "Register instruments whose performance affects reported results.",
      "/inventory/equipment",
    );
  }
  if (f.equipmentRequiringCalibration === 0) {
    return partial(
      `${f.equipmentCount} instrument(s) registered, none marked as requiring calibration.`,
      "Mark measuring instruments as requiring calibration and set an interval.",
      "/inventory/equipment",
    );
  }
  if (f.equipmentOverdue > 0) {
    return partial(
      `${f.equipmentInCalibration} of ${f.equipmentRequiringCalibration} instrument(s) are within their calibration interval; ${f.equipmentOverdue} are overdue or unscheduled.`,
      "Calibrate or quarantine overdue instruments. Results produced on an out-of-calibration instrument are challengeable.",
      "/inventory/equipment",
    );
  }
  // Calibration is in order. Intermediate checks (ISO/IEC 17025 6.4.10) are
  // what show the instrument was still true this morning, so a lab recording
  // them poorly is worth flagging even when its certificates are current.
  // `instrumentCheckAdherence` is null rather than low when nothing was
  // expected in the window yet (e.g. checks defined today) — that is not a
  // gap, so it must not fall into the "poorly recorded" branch below.
  if (
    f.instrumentCheckCount > 0 &&
    f.instrumentCheckAdherence !== null &&
    f.instrumentCheckAdherence < 90
  ) {
    return partial(
      `All ${f.equipmentRequiringCalibration} instrument(s) are within their calibration interval, but only ${f.instrumentCheckPerformed} of ${f.instrumentCheckExpected} expected daily instrument check(s) were performed in the last 30 days (${f.instrumentCheckAdherence}%).`,
      "Perform the defined daily checks, or change the frequency to one the laboratory actually keeps. A gap in the record is read as an unchecked instrument.",
      "/quality/daily-checks",
    );
  }
  return satisfied(
    `All ${f.equipmentRequiringCalibration} instrument(s) requiring calibration are within interval, supported by ${f.calibrationRecordCount} calibration record(s).` +
      (f.instrumentCheckCount > 0
        ? f.instrumentCheckAdherence === null
          ? ` ${f.instrumentCheckCount} daily instrument check(s) are defined; none has fallen due in the last 30 days yet.`
          : ` ${f.instrumentCheckCount} daily instrument check(s) are defined, at ${f.instrumentCheckAdherence}% adherence over the last 30 days.`
        : " No intermediate (daily) instrument checks are defined — consider recording them for instruments whose readings affect a reported result."),
  );
};

const probeTraceability: Probe = (f) => {
  if (f.calibrationRecordCount === 0) {
    return gap(
      "No calibration records exist, so metrological traceability cannot be demonstrated.",
      "Record calibrations including the reference standard and the calibrating body's certificate number.",
      "/inventory/equipment",
    );
  }
  if (f.calibrationsWithTraceability < f.calibrationRecordCount) {
    return partial(
      `${f.calibrationsWithTraceability} of ${f.calibrationRecordCount} calibration record(s) document the reference standard used.`,
      "Record the traceability chain (reference standard, certificate number, accredited body) for every calibration.",
      "/inventory/equipment",
    );
  }
  return satisfied(
    `All ${f.calibrationRecordCount} calibration record(s) document traceability to a stated reference standard with certificate references.`,
  );
};

const probeCapa: Probe = (f) => {
  if (f.nonconformityCount === 0) {
    return gap(
      "The nonconformity register is empty.",
      "An empty register is itself a finding — assessors expect a functioning system to surface issues. Record nonconformities as they arise and drive them to closure.",
      "/quality/nonconformities",
    );
  }
  if (f.overdueNonconformityCount > 0) {
    return partial(
      `${f.nonconformityCount} nonconformit(ies) recorded, ${f.openNonconformityCount} open, of which ${f.overdueNonconformityCount} are past their due date.`,
      "Close out overdue corrective actions or re-plan them with a documented justification.",
      "/quality/nonconformities",
    );
  }
  if (f.verifiedEffectivenessCount === 0 && f.nonconformityCount > 0) {
    return partial(
      `${f.nonconformityCount} nonconformit(ies) recorded, but none has had its corrective action verified as effective.`,
      "Verify and record the effectiveness of corrective actions — this is an explicit requirement, not an optional step.",
      "/quality/nonconformities",
    );
  }
  return satisfied(
    `${f.nonconformityCount} nonconformit(ies) recorded with corrective actions; ${f.verifiedEffectivenessCount} verified effective. ${f.openNonconformityCount} currently open, none overdue.`,
  );
};

const probeSops: Probe = (f) => {
  if (f.sopCount === 0) {
    return gap(
      "No standard operating procedures are held in the system.",
      "Upload or author the SOPs governing your laboratory's activities.",
      "/sops",
    );
  }
  return satisfied(
    `${f.sopCount} controlled standard operating procedure(s) held, each version-labelled with completion tracking.`,
  );
};

const probeStudyPlans: Probe = (f) => {
  if (f.protocolCount === 0) {
    return gap(
      "No protocols or study plans are defined.",
      "Author the protocols your studies execute against.",
      "/protocols",
    );
  }
  return satisfied(
    `${f.protocolCount} protocol template(s) defined, with execution tracked step-by-step against each run.`,
  );
};

const probeRawData: Probe = (f) => {
  if (f.notebookCount === 0 && f.sampleCount === 0) {
    return gap("No laboratory records exist yet.", "Begin recording work in the notebook and sample modules.", "/eln");
  }
  if (!f.auditChainValid) {
    return gap(
      "Raw data integrity cannot be asserted — the audit chain does not verify.",
      "Investigate the integrity failure before relying on any record.",
      "/audit/integrity",
    );
  }
  return satisfied(
    `${f.notebookCount} notebook record(s) and ${f.sampleCount} sample record(s) held, with full version history and a verified tamper-evident audit trail. Finalized records are immutable.`,
  );
};

const probeEnduring: Probe = (f) =>
  f.encryptionEnabled
    ? satisfied(
        `Records are held in PostgreSQL with full version history, an immutable finalization state, and AES-256-GCM field-level encryption at rest.`,
      )
    : partial(
        "Records are durably stored with version history, but field-level encryption at rest is not enabled.",
        "Set ENCRYPTION_KEY to enable AES-256-GCM encryption of sensitive fields. Ensure database backups are configured and tested.",
        "/settings",
      );

const probeAvailable: Probe = (f) =>
  satisfied(
    `Records are retrievable on demand through the interface and the versioned REST API, and exportable as CSV or a complete assessor evidence pack. ${f.auditEntryCount.toLocaleString()} audit entries are queryable by user, action, resource and date.`,
  );

/**
 * Whether anything is actually configured to carry laboratory (and so
 * potentially patient) data out of this deployment automatically.
 *
 * Deliberately a check over real configuration, not an assertion about
 * intent: "data sovereignty" is a claim this product is sold on, so it is
 * exactly the kind of claim that must never be printed because nothing
 * contradicts it yet. Three channels, because those are the only automatic
 * ones that exist today:
 *
 *   - the AI assistant, if set to cloud mode, sends prompts to an external API
 *   - a webhook fires a record's own data as its payload on every event
 *   - an external connector's outbound endpoint pushes records to another system
 *
 * Deliberately excludes emailing a report or a chain-head anchor to the
 * laboratory's own declared contact: that is a deliberate, audited, one-off
 * act a person chose to take — the same category as printing a report and
 * handing it over — not an unattended channel, so it is a different question.
 */
export function noExternalTransmissionCheck(
  f: Pick<LabFacts, "aiSovereign" | "activeWebhookCount" | "outboundConnectorCount">,
): { passes: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!f.aiSovereign) {
    reasons.push("the AI assistant is configured in cloud mode, which sends prompts to an external API");
  }
  if (f.activeWebhookCount > 0) {
    reasons.push(
      `${f.activeWebhookCount} active webhook${f.activeWebhookCount === 1 ? "" : "s"} configured — each fires record data as its payload`,
    );
  }
  if (f.outboundConnectorCount > 0) {
    reasons.push(
      `${f.outboundConnectorCount} external connector${f.outboundConnectorCount === 1 ? "" : "s"} with an enabled outbound endpoint`,
    );
  }
  return { passes: reasons.length === 0, reasons };
}

const probeConfidentiality: Probe = (f) => {
  const transmission = noExternalTransmissionCheck(f);
  if (!transmission.passes) {
    return partial(
      `Data is confined to ${deploymentPhrase()} for every other query, but ${transmission.reasons.join("; ")}. Confidentiality cannot be claimed without exception while something is configured to send data out automatically.`,
      "Review and, if not required, disable the channel(s) named above. If they are required for operations, document the data flow and the safeguards around it.",
      "/settings/integrations",
    );
  }
  return satisfied(
    `Data is confined to ${deploymentPhrase()}. Every query is organisation-scoped, file downloads are authorised against record ownership, and the browser content policy forbids connections to third-party origins.${
      f.aiSovereign ? " The AI assistant is configured so that no laboratory data leaves this deployment." : ""
    }` +
      (f.aiSovereign
        ? ""
        : " NOTE: the AI assistant is configured in cloud mode, which transmits laboratory data to an external API."),
  );
};

/**
 * ISO 15189 §4.1/§4.2 bundles impartiality with confidentiality into one
 * requirement. The system can genuinely evidence confidentiality — see
 * `probeConfidentiality` — but impartiality (freedom from undue commercial,
 * financial or other pressure, absence of conflicts of interest) is a fact
 * about the people running the laboratory, not about its software, and no
 * system setting can attest to it. Folding the two together and reporting
 * flat "Satisfied" would claim the software observed something it did not.
 * This probe reports PARTIAL — confidentiality covered, impartiality not —
 * with a `badgeLabel` that says so explicitly rather than implying full cover.
 */
const probeImpartialityAndConfidentiality: Probe = (f) => {
  const transmission = noExternalTransmissionCheck(f);
  const confidentialityText = transmission.passes
    ? `Confidentiality: data is confined to ${deploymentPhrase()}, every query is organisation-scoped, file access is authorised against record ownership, and no patient data leaves this deployment — verified against the AI assistant's mode, active webhooks and outbound connector endpoints, not asserted.`
    : `Confidentiality: data is confined to ${deploymentPhrase()} for every other query, but ${transmission.reasons.join("; ")} — so "no patient data leaves this deployment" cannot be claimed without exception right now.`;

  return {
    ...partial(
      `${confidentialityText} Impartiality: this is an organisational commitment — freedom from undue commercial, financial or other pressure on technical judgement, and the absence of conflicts of interest — that no system setting can evidence.`,
      transmission.passes
        ? "Document the laboratory's impartiality policy: the risks to impartiality identified (ownership, referral relationships, dependence on a single customer) and how each is mitigated. Attest to it once recorded — confidentiality is already covered by the system."
        : "Review and, if not required, disable the channel(s) named above, then document the impartiality policy separately.",
      "/compliance",
    ),
    badgeLabel: SYSTEM_CANNOT_FULLY_SATISFY.iso15189_7,
  };
};

const probeDatasetMetadata: Probe = (f) => {
  if (f.datasetCount === 0) {
    return gap("No datasets are registered.", "Register research datasets to describe them with metadata.", "/research/datasets");
  }
  if (f.datasetsWithMetadata < f.datasetCount) {
    return partial(
      `${f.datasetsWithMetadata} of ${f.datasetCount} dataset(s) carry a description and metadata.`,
      "Describe every dataset — identifier, description, category and tags.",
      "/research/datasets",
    );
  }
  return satisfied(`All ${f.datasetCount} dataset(s) carry descriptive metadata, categories and tags.`);
};

const probeIdentifiers: Probe = (f) =>
  f.datasetCount === 0
    ? gap("No datasets are registered.", "Register datasets to assign persistent identifiers.", "/research/datasets")
    : satisfied(
        `All ${f.datasetCount} dataset(s), ${f.sampleCount} sample(s) and ${f.notebookCount} notebook record(s) carry globally unique, persistent internal identifiers that are never reused.`,
      );

const probeProvenance: Probe = (f) =>
  !f.auditChainValid
    ? gap("Provenance cannot be asserted — the audit chain does not verify.", "Investigate the integrity failure.", "/audit/integrity")
    : satisfied(
        `Every record carries complete provenance: creating user, timestamps, full version history, and a verified tamper-evident audit trail of all subsequent access and modification.`,
      );

/** Requirements that no system can determine on its own. */
const MANUAL_PROBES: Record<string, { evidence: string; remediation: string }> = {
  // ALCOA+ "Complete": whether every repeat, retest and out-of-specification
  // result is included — with nothing selectively left out — is not something
  // a count of what exists can answer, because a count cannot see what is
  // missing. This is the laboratory's own claim to make, attested, not a
  // system probe to run.
  alcoa_co: {
    evidence:
      "Completeness means every result — including repeats, retests and out-of-specification runs — is present in the record, with none selectively omitted. A system can report what exists; it cannot prove that nothing was left out, which is what this requirement actually asks.",
    remediation:
      "Document your policy for retaining and reporting repeat, retest and out-of-specification results, and confirm no result is excluded from the permanent record without that exclusion itself being recorded — e.g. as a nonconformity with its own reference.",
  },
  "11_1": {
    evidence: "System validation is a documented activity performed by the laboratory against its own intended use.",
    remediation:
      "Complete installation, operational and performance qualification (IQ/OQ/PQ) for this deployment and attach the signed protocols. Archon ships a validation pack to work from.",
  },
  iso_1: {
    evidence: "Impartiality is an organisational commitment, not a system state.",
    remediation:
      "Document your impartiality policy, the risks to impartiality you have identified, and how they are mitigated. Attest here once recorded.",
  },
  iso_3: {
    evidence: "Method validation is performed and documented by the laboratory per method.",
    remediation:
      "Record each method's validation study — scope, performance characteristics, acceptance criteria and results — as a controlled SOP, then attest here.",
  },
  iso_4: {
    evidence: "Measurement uncertainty is evaluated per method by the laboratory.",
    remediation:
      "Document the uncertainty budget for each quantitative method and reference it from the method SOP.",
  },
  iso_7: {
    evidence: "Report content and format are defined by the laboratory.",
    remediation:
      "Define your test report template covering all clause 7.8 elements, and confirm reports are issued only under authorised signature.",
  },
  iso_8: {
    evidence: "Complaints handling is a documented process.",
    remediation:
      "Document your complaints process and record complaints in the nonconformity register with source 'Customer complaint'.",
  },
  glp_1: {
    evidence: "Facility organisation and responsibilities are defined by management.",
    remediation: "Document the organisational chart, study director assignments and QA independence, then attest.",
  },
  glp_2: {
    evidence: "The quality assurance programme is an organisational function.",
    remediation: "Appoint QA personnel independent of study conduct and document the inspection schedule.",
  },
  glp_3: {
    evidence: "Facility suitability is assessed physically.",
    remediation: "Document facility layout, environmental controls and separation of incompatible activities.",
  },
  glp_8: {
    evidence: "Final study reports are authored per study.",
    remediation: "Confirm reports include all required elements and are signed by the study director.",
  },
  oecd_1: { evidence: "Management responsibilities are organisational.", remediation: "Document management responsibilities and resourcing." },
  oecd_2: { evidence: "Study director responsibilities are organisational.", remediation: "Assign a study director per study and document their responsibilities." },
  oecd_3: { evidence: "The QA programme is an organisational function.", remediation: "Document the QA programme and inspection records." },
  oecd_5: { evidence: "Test item characterisation is performed per study.", remediation: "Record identity, purity, stability and storage for each test item." },
  oecd_6: {
    evidence: "Archiving policy is set by the laboratory. Archon retains all records indefinitely with immutable finalization.",
    remediation: "Define and document your retention period and archival procedure, including the database backup regime.",
  },
  ichq10_1: { evidence: "Management responsibility is organisational.", remediation: "Document leadership commitment and the quality policy." },
  ichq10_2: { evidence: "Risk management is a documented process.", remediation: "Perform and record quality risk assessments for your processes." },
  ichq10_3: { evidence: "Knowledge management is organisational.", remediation: "Document how process and product knowledge is captured and transferred." },
  ichq10_5: { evidence: "Change control is a documented process.", remediation: "Document your change management procedure and record changes against it." },
  // ichq10_6 moved to PROBES — see probeManagementReview.
  gcp_1: { evidence: "Clinical protocols are authored per trial.", remediation: "Hold the approved protocol and all amendments under version control." },
  gcp_2: { evidence: "Ethics approval is obtained externally.", remediation: "Record IRB/IEC approval, approval dates and continuing review." },
  gcp_3: { evidence: "Informed consent is obtained from participants.", remediation: "Record the consent process and retain signed consent forms." },
  gcp_4: { evidence: "Adverse event reporting is a defined process.", remediation: "Document AE/SAE recording and reporting timelines; record events as nonconformities where applicable." },
  gcp_6: { evidence: "Trial monitoring is performed by the sponsor or CRO.", remediation: "Document the monitoring plan and retain monitoring visit reports." },
  fair_i1: { evidence: "Formal knowledge representation depends on your domain.", remediation: "Adopt a formal, accessible representation for your data and document it." },
  fair_i2: { evidence: "Controlled vocabulary use is a data-management decision.", remediation: "Adopt FAIR-compliant vocabularies and record them in dataset metadata." },
  fair_r2: { evidence: "Licensing is a policy decision.", remediation: "Attach a clear usage licence to each dataset released outside the laboratory." },

  // ISO 9001
  iso9001_1: { evidence: "Organisational context and interested parties are determined by management.", remediation: "Document the internal and external issues, and the interested parties, relevant to your quality management system." },
  iso9001_2: { evidence: "Leadership commitment is an organisational responsibility.", remediation: "Document top management's commitment, the quality policy, and how QMS responsibilities are assigned." },
  iso9001_7: { evidence: "The internal audit programme is an organisational function.", remediation: "Plan and conduct internal audits against the QMS and retain the audit records." },
  // iso9001_8 moved to PROBES — see probeManagementReview.

  // ISO 15189
  iso15189_6: { evidence: "Quality indicators and the internal audit programme are organisational functions.", remediation: "Define quality indicators, monitor them, and conduct internal audits at planned intervals." },
  iso15189_8: { evidence: "Report content and format are defined by the laboratory.", remediation: "Define your examination report template and confirm critical-result notification is documented." },

  // ISO 13485
  iso13485_2: { evidence: "Management responsibility is organisational.", remediation: "Document leadership commitment, the quality policy, and evidence of resource provision." },
  iso13485_3: { evidence: "Design and development control is performed and recorded per device.", remediation: "Maintain a design history file with inputs, outputs, reviews, verification and validation for each device." },
  iso13485_4: { evidence: "Supplier evaluation and purchasing control is a procurement function.", remediation: "Document supplier evaluation criteria and retain evaluation records for each approved supplier." },
  iso13485_7: { evidence: "The internal audit programme is an organisational function.", remediation: "Plan and conduct internal audits against the QMS and regulatory requirements." },
  iso13485_8: { evidence: "The risk management file is maintained per device.", remediation: "Maintain a risk management file per ISO 14971 for each device and reference it from the design history file." },

  // GMP
  gmp_1: { evidence: "The pharmaceutical quality system is an organisational function.", remediation: "Document the quality system's scope, governance, and management participation." },
  gmp_6: { evidence: "Quality control release testing is performed and recorded per batch.", remediation: "Document the release testing procedure and confirm QC sign-off precedes release for every batch." },
  gmp_8: { evidence: "Self-inspection is a scheduled organisational activity.", remediation: "Plan and conduct self-inspections against GMP principles and record findings and corrective measures." },

  // ISO 14971
  iso14971_1: { evidence: "The risk management plan is authored per device.", remediation: "Document the risk management plan, including scope, roles, and acceptability criteria, for each device." },
  iso14971_2: { evidence: "Risk analysis is performed per device.", remediation: "Identify and document hazards and hazardous situations for each device, including foreseeable misuse." },
  iso14971_3: { evidence: "Risk estimation and evaluation is performed per device.", remediation: "Estimate and evaluate each identified risk against the documented acceptability criteria." },
  iso14971_4: { evidence: "Risk control measures are selected and verified per device.", remediation: "Document risk controls in priority order and record verification evidence for each." },
  iso14971_5: { evidence: "Residual risk evaluation is performed per device.", remediation: "Evaluate residual risk against acceptability criteria and document a benefit-risk analysis where required." },
  iso14971_7: { evidence: "The risk management report is authored per device before release.", remediation: "Confirm the risk management report is completed and signed off before commercial release." },

  // CLIA
  clia_2: { evidence: "Proficiency testing enrolment and performance is tracked externally.", remediation: "Enrol in an approved PT programme for each regulated analyte and retain performance records." },
  clia_5: { evidence: "Specimen acceptance and rejection criteria are a documented procedure.", remediation: "Document specimen handling and rejection criteria in the procedure manual." },
  clia_7: { evidence: "Laboratory director responsibilities are organisational.", remediation: "Document the laboratory director's assigned responsibilities and qualifications." },

  // Biosafety
  biosafety_1: { evidence: "Biological risk assessment is performed per agent and project.", remediation: "Document a risk assessment for each biological agent covering risk group and hazard characteristics." },
  biosafety_2: { evidence: "Containment level is assigned per the risk assessment.", remediation: "Document the containment level and required engineering controls with justification." },
  biosafety_6: { evidence: "Institutional biosafety committee review is an external governance step.", remediation: "Obtain and record institutional biosafety committee approval before work begins." },
  biosafety_7: { evidence: "Decontamination and waste disposal methods are validated per waste stream.", remediation: "Document validated decontamination methods and disposal routes for each waste category." },

  // COSHH / OSHA
  coshh_1: { evidence: "The chemical hygiene plan is an organisational policy document.", remediation: "Author and maintain a written chemical hygiene plan or COSHH policy." },
  coshh_2: { evidence: "Substance risk assessment is performed per hazardous substance.", remediation: "Document a risk assessment for each hazardous substance before work begins." },
  coshh_3: { evidence: "Safety data sheet availability is a document-control matter.", remediation: "Maintain current safety data sheets accessible to personnel for every hazardous substance held." },
  coshh_5: { evidence: "Exposure monitoring and health surveillance are arranged externally where indicated.", remediation: "Determine whether monitoring or surveillance is required and document the arrangement and results." },
  coshh_7: { evidence: "Control measures and PPE selection are documented per substance.", remediation: "Document the hierarchy of controls applied and the PPE specified for each hazardous substance." },

  // GDPR
  gdpr_1: { evidence: "Lawful basis is determined per processing activity.", remediation: "Document the lawful basis (and Article 9 condition, if applicable) for each processing activity." },
  gdpr_2: { evidence: "Data minimisation is a design decision per processing activity.", remediation: "Review data collected against stated purposes and remove fields not necessary for that purpose." },
  gdpr_3: { evidence: "Data subject rights handling is a documented process.", remediation: "Document how access, rectification, erasure, and other data subject requests are received and actioned within the statutory timeframe." },
  gdpr_4: { evidence: "The record of processing activities is a governance document.", remediation: "Maintain a record of processing activities describing purposes, data categories, recipients, and retention periods." },
  gdpr_6: { evidence: "A Data Protection Impact Assessment is performed per high-risk processing activity.", remediation: "Carry out and document a DPIA before beginning any processing likely to result in high risk to individuals." },
  gdpr_7: { evidence: "Breach notification is a documented incident-response procedure.", remediation: "Document the process for assessing and, where required, notifying a personal data breach within 72 hours." },
  gdpr_8: { evidence: "Accountability and DPO appointment are governance decisions.", remediation: "Document how GDPR compliance is demonstrated and appoint a Data Protection Officer if required." },

  // HIPAA
  hipaa_1: { evidence: "The HIPAA security risk analysis is a documented assessment.", remediation: "Conduct and document a risk analysis of threats and vulnerabilities to ePHI confidentiality, integrity, and availability." },
  hipaa_8: { evidence: "Business associate agreements are contractual arrangements.", remediation: "Confirm a signed business associate agreement is in place with every party that handles ePHI on your behalf." },
};

/** Requirement key → automated probe. Anything absent falls back to MANUAL. */
const PROBES: Record<string, Probe> = {
  // FDA 21 CFR Part 11
  "11_2": probeAuditTrail,
  "11_3": probeAccessControl,
  "11_4": probeSignatures,
  "11_5": probeAccessControl,
  "11_6": probeAuthorityChecks,
  "11_7": probeTraining,
  "11_8": probeAvailable,

  // WHO / OECD GLP
  glp_4: probeEquipment,
  glp_5: probeSops,
  glp_6: probeStudyPlans,
  glp_7: probeRawData,
  oecd_4: probeSops,

  // ISO/IEC 17025
  iso_2: probeConfidentiality,
  iso_5: probeEquipment,
  iso_6: probeTraceability,

  // ALCOA+ — see the dedicated block of probes above; `alcoa_co` ("Complete")
  // is deliberately absent from this map. Whether every repeat, retest and
  // out-of-specification result was included is unprovable from what exists
  // in the system — it can only ever be attested by the laboratory — so it
  // falls through to MANUAL_PROBES below instead of a probe that would have
  // to pretend a count answers the question.
  alcoa_a: probeAttributable,
  alcoa_l: probeAlcoaLegible,
  alcoa_c: probeAlcoaContemporaneous,
  alcoa_o: probeAlcoaOriginal,
  alcoa_ac: probeAlcoaAccurate,
  alcoa_cn: probeAlcoaConsistent,
  alcoa_en: probeAlcoaEnduring,
  alcoa_av: probeAlcoaAvailable,

  // ICH Q10
  ichq10_4: probeCapa,
  ichq10_6: probeManagementReview,

  // GCP
  gcp_5: probeRawData,

  // FAIR
  fair_f1: probeIdentifiers,
  fair_f2: probeDatasetMetadata,
  fair_f3: probeIdentifiers,
  fair_a1: probeAvailable,
  fair_a2: probeProvenance,
  fair_r1: probeProvenance,

  // ISO 9001
  iso9001_3: probeSops,
  iso9001_4: probeTraining,
  iso9001_5: probeStudyPlans,
  iso9001_6: probeCapa,
  iso9001_8: probeManagementReview,

  // ISO 15189
  iso15189_1: probeTraining,
  iso15189_2: probeEquipment,
  iso15189_3: probeTraceability,
  iso15189_4: probeSops,
  iso15189_5: probeCapa,
  iso15189_7: probeImpartialityAndConfidentiality,
  iso15189_9: probeDataAndRecordsControl,
  iso15189_10: probeSampleReceiptGate,
  iso15189_11: probeResultReleaseControl,
  iso15189_12: probeInternalQualityControl,
  iso15189_13: probeExternalQualityAssessment,
  iso15189_14: probeManagementReviewIso15189,

  // ISO 13485
  iso13485_1: probeSops,
  iso13485_5: probeIdentifiers,
  iso13485_6: probeCapa,

  // GMP
  gmp_2: probeTraining,
  gmp_3: probeEquipment,
  gmp_4: probeSops,
  gmp_5: probeStudyPlans,
  gmp_7: probeCapa,

  // ISO 14971
  iso14971_6: probeCapa,

  // CLIA
  clia_1: probeTraining,
  clia_3: probeEquipment,
  clia_4: probeSops,
  clia_6: probeCapa,
  clia_8: probeAvailable,

  // Biosafety
  biosafety_3: probeTraining,
  biosafety_4: probeSops,
  biosafety_5: probeCapa,

  // COSHH / OSHA
  coshh_4: probeTraining,
  coshh_6: probeCapa,

  // GDPR
  gdpr_5: probeConfidentiality,

  // HIPAA
  hipaa_2: probeAccessControl,
  hipaa_3: probeAuditTrail,
  hipaa_4: probeRawData,
  hipaa_5: probeAuthorityChecks,
  hipaa_6: probeConfidentiality,
  hipaa_7: probeTraining,
  hipaa_9: probeEnduring,
};

// ──────────────────────────────────────────────────────────────────────────────
// Assessment
// ──────────────────────────────────────────────────────────────────────────────

/**
 * How much credit each state earns toward a framework's score — the single
 * source of truth both `evidencedScore` and the evidence pack's own summary
 * tallies read from, so a reader is never shown a count or a scoring claim
 * that disagrees with the number actually used to compute the percentage.
 */
export const STATE_WEIGHT: Record<RequirementState, number> = {
  SATISFIED: 1,
  PARTIAL: 0.5,
  NOT_SATISFIED: 0,
  MANUAL: 0,
};

/**
 * `FrameworkReadiness.score`, excluding MANUAL items not yet attested from the
 * denominator — the live dashboard's long-standing behaviour. It answers "of
 * what the software can assess, how much is in order", which is the right
 * question for a running health check that should not be dragged down by a
 * clause nobody has gotten round to documenting yet.
 *
 * An evidence pack handed to an assessor is a different document with a
 * different question: "of everything this standard requires, how much is
 * actually evidenced right now". A clause still awaiting attestation is, from
 * that reader's seat, simply not yet evidenced — it belongs in the
 * denominator and it earns nothing until it is. `evidencedScore` is that
 * harder number; see its use in `src/lib/compliance/evidence-pack.ts`.
 */
export function evidencedScore(fw: Pick<FrameworkReadiness, "requirements">): number {
  const total = fw.requirements.length;
  if (total === 0) return 0;
  // Credit by the label actually shown, not the bare state — see
  // `requirementCredit`'s doc comment. This is also exactly what the
  // evidence pack's own summary tally reads per requirement, so the printed
  // percentage and the printed tally can never disagree.
  const earned = fw.requirements.reduce((sum, r) => sum + requirementCredit(r), 0);
  return Math.round((earned / total) * 100);
}

/**
 * Assess every built-in framework against the organization's live data.
 *
 * Manual attestations recorded in `complianceItemStatus` are layered on top:
 * a MANUAL requirement marked COMPLIANT by a human counts as satisfied and
 * carries the attester's note into the evidence pack.
 */
export async function assessReadiness(organizationId: string): Promise<OrgReadiness> {
  const facts = await collectFacts(organizationId);

  // What the last sweep found in the connected systems. Read-only — the sweep
  // is what refreshes these, so rendering a page never depends on somebody
  // else's LIMS being reachable at that moment.
  const estate = await loadEstateFindings(organizationId);

  // Manual attestations, keyed by "frameworkCode:requirementKey".
  const attestations = new Map<string, { status: string; evidence: string | null; notes: string | null }>();

  const checks = await db
    .select({
      checkId: complianceCheck.id,
      frameworkId: complianceCheck.frameworkId,
      requirementKey: complianceItemStatus.requirementKey,
      status: complianceItemStatus.status,
      evidence: complianceItemStatus.evidence,
      notes: complianceItemStatus.notes,
    })
    .from(complianceCheck)
    .leftJoin(complianceItemStatus, eq(complianceItemStatus.checkId, complianceCheck.id))
    .where(eq(complianceCheck.organizationId, organizationId));

  for (const row of checks) {
    if (row.requirementKey) {
      attestations.set(row.requirementKey, {
        status: row.status ?? "NOT_ASSESSED",
        evidence: row.evidence,
        notes: row.notes,
      });
    }
  }

  // Only what this laboratory has adopted. A framework nobody chose is not a
  // gap — it is a standard that does not apply, and averaging it into the score
  // would make the number describe an obligation the laboratory does not have.
  const adopted = await db
    .select({ code: organizationFramework.frameworkCode })
    .from(organizationFramework)
    .where(eq(organizationFramework.organizationId, organizationId));

  const adoptedCodes = new Set(adopted.map((row) => row.code));

  const frameworks: FrameworkReadiness[] = BUILT_IN_FRAMEWORKS.filter((f) =>
    adoptedCodes.has(f.code),
  ).map((framework) => {
    const requirements: RequirementAssessment[] = framework.requirements.map((req) => {
      const probe = PROBES[req.key];
      const base = probe
        ? probe(facts)
        : MANUAL_PROBES[req.key]
          ? manual(MANUAL_PROBES[req.key].evidence, MANUAL_PROBES[req.key].remediation)
          : manual(
              "This requirement is assessed by the laboratory.",
              "Record your determination and supporting evidence.",
            );

      const attestation = attestations.get(req.key);
      if (attestation && attestation.status === "COMPLIANT") {
        // Even an attestation is subject to the estate. A laboratory may
        // sincerely attest to a clause on the strength of how Archon is run and
        // still be undone by a connected system that does not meet it — the
        // attestation was about the part of the estate they were looking at.
        const attested = applyEstateFindings(
          req.key,
          "SATISFIED",
          attestation.evidence?.trim()
            ? `Attested by the laboratory: ${attestation.evidence}`
            : `${base.evidence} Attested as compliant by the laboratory.`,
          estate,
        );

        return {
          key: req.key,
          title: req.title,
          section: req.section ?? "",
          clause: req.clause,
          description: req.description,
          state: attested.state,
          evidence: attested.evidence,
          manuallyAttested: true,
          attestationNote: attestation.notes ?? undefined,
          // An attestation is a human saying "I have checked this outside the
          // system" — real evidence, but never the same claim as "the
          // software observed this directly". Only applies when the system
          // genuinely had nothing of its own to say (no PROBES[key]); a
          // requirement the system *can* assess that happens to also carry a
          // standing attestation keeps its ordinary SATISFIED badge.
          badgeLabel: !probe ? ATTESTED_MANUAL_LABEL : undefined,
        };
      }

      const adjusted = applyEstateFindings(req.key, base.state, base.evidence, estate);

      return {
        key: req.key,
        title: req.title,
        section: req.section ?? "",
        clause: req.clause,
        description: req.description,
        ...base,
        state: adjusted.state,
        evidence: adjusted.evidence,
        // Covers the handful of SATISFIED system probes whose underlying
        // requirement (accuracy, consistency, …) is still partly a human
        // judgement the probe cannot fully stand behind — see
        // `SYSTEM_CANNOT_FULLY_SATISFY`. A probe that already set its own
        // `badgeLabel` (e.g. the impartiality/confidentiality probe) keeps it.
        badgeLabel:
          base.badgeLabel ??
          (adjusted.state === "SATISFIED" ? SYSTEM_CANNOT_FULLY_SATISFY[req.key] : undefined),
      };
    });

    const satisfiedCount = requirements.filter((r) => r.state === "SATISFIED").length;
    const partialCount = requirements.filter((r) => r.state === "PARTIAL").length;
    const notSatisfiedCount = requirements.filter((r) => r.state === "NOT_SATISFIED").length;
    const manualCount = requirements.filter((r) => r.state === "MANUAL").length;

    // MANUAL requirements are excluded from the denominator: scoring a lab down
    // for a clause the software cannot see would make the number meaningless.
    const scorable = requirements.length - manualCount;
    const earned = requirements.reduce((sum, r) => sum + STATE_WEIGHT[r.state], 0);
    const score = scorable > 0 ? Math.round((earned / scorable) * 100) : 0;

    const framework_: FrameworkReadiness = {
      code: framework.code,
      name: framework.name,
      category: framework.category,
      version: framework.version,
      score,
      evidencedScore: 0, // set below, once the object exists for `evidencedScore()` to read
      satisfied: satisfiedCount,
      partial: partialCount,
      notSatisfied: notSatisfiedCount,
      manual: manualCount,
      total: requirements.length,
      requirements,
    };
    framework_.evidencedScore = evidencedScore(framework_);
    return framework_;
  });

  const scored = frameworks.filter((f) => f.total - f.manual > 0);
  const overallScore =
    scored.length > 0 ? Math.round(scored.reduce((s, f) => s + f.score, 0) / scored.length) : 0;

  // The headline is the weakest link, not an average. An average lets a
  // laboratory that is strong on one adopted standard and weak on another
  // present a blended number that overstates the weak one — exactly the
  // averaging-away this whole scoring rework exists to stop (see
  // `evidencedScore`'s doc comment). The headline can therefore never read
  // better than the single worst adopted framework actually standing — not
  // ISO 15189 specifically, which was a special case of the same idea; every
  // adopted framework gets the same floor now. A framework with nothing
  // scorable yet (all MANUAL) carries no information either way and is
  // excluded from the comparison, same as from the mean above.
  let lowestFramework: FrameworkReadiness | null = null;
  for (const fw of scored) {
    if (lowestFramework === null || fw.evidencedScore < lowestFramework.evidencedScore) {
      lowestFramework = fw;
    }
  }
  const evidencedOverallScore = lowestFramework?.evidencedScore ?? 0;

  return {
    organizationId,
    generatedAt: new Date(),
    overallScore,
    evidencedOverallScore,
    lowestFramework:
      lowestFramework !== null
        ? { code: lowestFramework.code, name: lowestFramework.name, score: lowestFramework.evidencedScore }
        : null,
    frameworks,
    facts,
    estate: {
      connectedSystemCount: estate.connectedSystemCount,
      unreachableSystemCount: estate.unreachableSystemCount,
      systemNames: estate.systemNames,
      affectedRequirementKeys: [...estate.byRequirement.keys()],
    },
  };
}

/** Assess a single framework — used by the framework detail view. */
export async function assessFramework(
  organizationId: string,
  frameworkCode: string,
): Promise<FrameworkReadiness | null> {
  const readiness = await assessReadiness(organizationId);
  return readiness.frameworks.find((f) => f.code === frameworkCode) ?? null;
}

/** The highest-value gaps across all frameworks, most impactful first. */
export function topGaps(readiness: OrgReadiness, limit = 10): Array<RequirementAssessment & { framework: string }> {
  const all = readiness.frameworks.flatMap((f) =>
    f.requirements
      .filter((r) => r.state === "NOT_SATISFIED" || r.state === "PARTIAL")
      .map((r) => ({ ...r, framework: f.name })),
  );

  // Deduplicate by remediation — the same underlying gap surfaces under several
  // frameworks, and an assessor-facing list should say it once.
  const seen = new Set<string>();
  const unique = all.filter((r) => {
    const fingerprint = r.remediation ?? r.key;
    if (seen.has(fingerprint)) return false;
    seen.add(fingerprint);
    return true;
  });

  return unique
    .sort((a, b) => {
      if (a.state !== b.state) return a.state === "NOT_SATISFIED" ? -1 : 1;
      return 0;
    })
    .slice(0, limit);
}
