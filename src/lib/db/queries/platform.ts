/**
 * Cross-laboratory reads, for the deployment administrator only.
 *
 * Every query here deliberately spans tenants, which makes this the one file in
 * the codebase that breaks the rule the rest of it is built on. That is the
 * point of putting them together: a reviewer auditing "what can read across
 * laboratories" reads this file and is done, rather than grepping for a missing
 * `organizationId` in three hundred call sites.
 *
 * Two constraints hold throughout:
 *
 *   Read-only. Nothing here writes. A deployment administrator who needs to
 *   change something in a laboratory joins it as a member, which is visible.
 *
 *   Aggregate by default. The dashboard answers "how is the estate doing" with
 *   counts and trends. Reaching into one laboratory's actual records is a
 *   separate, deliberate act that carries an audit entry into that lab's own
 *   chain — see `platform-admin.ts`.
 */

import { and, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  auditLog,
  complianceScan,
  externalConnector,
  licence,
  member,
  notebook,
  organization,
  project,
  sample,
  user,
} from "@/src/lib/db/schema";
import { normaliseTier, TIER_ACTIVE_RESEARCH_LIMIT, type Tier } from "@/src/lib/licence/types";

export interface LabSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  tier: Tier;
  licenceExpiresAt: Date | null;
  memberCount: number;
  activeResearches: number;
  archivedResearches: number;
  researchLimit: number | null;
  atLimit: boolean;
  sampleCount: number;
  notebookCount: number;
  connectedSystems: number;
  /** Latest compliance sweep, when the lab has adopted anything. */
  complianceScore: number | null;
  lastSweptAt: Date | null;
  lastActivityAt: Date | null;
}

/** Every laboratory on this deployment, with the numbers that matter at a glance. */
export async function getAllLabs(): Promise<LabSummary[]> {
  const orgs = await db.query.organization.findMany({
    orderBy: [desc(organization.createdAt)],
  });

  if (orgs.length === 0) return [];

  // One grouped query per dimension rather than N queries per laboratory — a
  // ministry with sixty labs should still render in one round trip each.
  const [
    memberCounts,
    researchCounts,
    sampleCounts,
    notebookCounts,
    connectorCounts,
    licences,
    latestScans,
    lastActivity,
  ] = await Promise.all([
    db
      .select({ orgId: member.organizationId, total: count() })
      .from(member)
      .groupBy(member.organizationId),

    db
      .select({
        orgId: project.organizationId,
        active: sql<number>`COUNT(*) FILTER (WHERE ${project.archivedAt} IS NULL)::int`,
        archived: sql<number>`COUNT(*) FILTER (WHERE ${project.archivedAt} IS NOT NULL)::int`,
      })
      .from(project)
      .groupBy(project.organizationId),

    db
      .select({ orgId: project.organizationId, total: count() })
      .from(sample)
      .innerJoin(project, eq(sample.projectId, project.id))
      .groupBy(project.organizationId),

    db
      .select({ orgId: project.organizationId, total: count() })
      .from(notebook)
      .innerJoin(project, eq(notebook.projectId, project.id))
      .groupBy(project.organizationId),

    db
      .select({ orgId: externalConnector.organizationId, total: count() })
      .from(externalConnector)
      .groupBy(externalConnector.organizationId),

    db.query.licence.findMany({ where: isNull(licence.revokedAt) }),

    db
      .select({
        orgId: complianceScan.organizationId,
        score: complianceScan.overallScore,
        createdAt: complianceScan.createdAt,
        rank: sql<number>`ROW_NUMBER() OVER (PARTITION BY ${complianceScan.organizationId} ORDER BY ${complianceScan.createdAt} DESC)`.as(
          "rank",
        ),
      })
      .from(complianceScan),

    db
      .select({
        orgId: auditLog.organizationId,
        latest: sql<Date>`MAX(${auditLog.timestamp})`,
      })
      .from(auditLog)
      .groupBy(auditLog.organizationId),
  ]);

  // `auditLog.organizationId` is nullable in the schema, so the grouped rows
  // carry a nullable key; those rows belong to no laboratory and are dropped.
  const byOrg = <T extends { orgId: string | null }>(rows: T[]) =>
    new Map(
      rows.filter((r): r is T & { orgId: string } => r.orgId !== null).map((r) => [r.orgId, r]),
    );

  const members = byOrg(memberCounts);
  const researches = byOrg(researchCounts);
  const samples = byOrg(sampleCounts);
  const notebooks = byOrg(notebookCounts);
  const connectors = byOrg(connectorCounts);
  const activity = byOrg(lastActivity);
  const scans = byOrg(latestScans.filter((s) => Number(s.rank) === 1));
  const licenceByOrg = new Map(licences.map((l) => [l.organizationId, l]));

  return orgs.map((org) => {
    const lic = licenceByOrg.get(org.id);
    const tier = normaliseTier(lic?.tier) ?? "free";
    const limit = TIER_ACTIVE_RESEARCH_LIMIT[tier];
    const active = researches.get(org.id)?.active ?? 0;

    return {
      id: org.id,
      name: org.name,
      slug: org.slug ?? org.id,
      createdAt: org.createdAt,
      tier,
      licenceExpiresAt: lic?.expiresAt ?? null,
      memberCount: members.get(org.id)?.total ?? 0,
      activeResearches: active,
      archivedResearches: researches.get(org.id)?.archived ?? 0,
      researchLimit: limit,
      atLimit: limit !== null && active >= limit,
      sampleCount: samples.get(org.id)?.total ?? 0,
      notebookCount: notebooks.get(org.id)?.total ?? 0,
      connectedSystems: connectors.get(org.id)?.total ?? 0,
      complianceScore: scans.get(org.id)?.score ?? null,
      lastSweptAt: scans.get(org.id)?.createdAt ?? null,
      lastActivityAt: activity.get(org.id)?.latest ?? null,
    };
  });
}

export interface PlatformTotals {
  labs: number;
  users: number;
  activeResearches: number;
  archivedResearches: number;
  samples: number;
  notebooks: number;
  connectedSystems: number;
  labsByTier: Record<Tier, number>;
  labsAtLimit: number;
  labsNeverSwept: number;
  /** Audit entries in the last 7 days, as a liveness signal. */
  recentActivity: number;
}

export async function getPlatformTotals(labs: LabSummary[]): Promise<PlatformTotals> {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [userRows, recentRows] = await Promise.all([
    db.select({ total: count() }).from(user),
    db
      .select({ total: count() })
      .from(auditLog)
      .where(gte(auditLog.timestamp, sevenDaysAgo)),
  ]);

  const labsByTier: Record<Tier, number> = { free: 0, pro: 0, max: 0 };
  for (const lab of labs) labsByTier[lab.tier]++;

  return {
    labs: labs.length,
    users: userRows[0]?.total ?? 0,
    activeResearches: labs.reduce((n, l) => n + l.activeResearches, 0),
    archivedResearches: labs.reduce((n, l) => n + l.archivedResearches, 0),
    samples: labs.reduce((n, l) => n + l.sampleCount, 0),
    notebooks: labs.reduce((n, l) => n + l.notebookCount, 0),
    connectedSystems: labs.reduce((n, l) => n + l.connectedSystems, 0),
    labsByTier,
    labsAtLimit: labs.filter((l) => l.atLimit).length,
    labsNeverSwept: labs.filter((l) => l.lastSweptAt === null).length,
    recentActivity: recentRows[0]?.total ?? 0,
  };
}

/** Researches across the whole deployment, optionally narrowed to one lab. */
export async function getAllResearches(organizationId?: string) {
  const rows = await db.query.project.findMany({
    where: organizationId ? eq(project.organizationId, organizationId) : undefined,
    with: {
      organization: { columns: { id: true, name: true, slug: true } },
      members: { with: { user: { columns: { id: true, name: true } } } },
    },
    orderBy: [desc(project.updatedAt)],
    limit: 200,
  });

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    labId: r.organization?.id ?? "",
    labName: r.organization?.name ?? "Unknown",
    labSlug: r.organization?.slug ?? "",
    archivedAt: r.archivedAt,
    updatedAt: r.updatedAt,
    memberCount: r.members.length,
    lead: r.members.find((m) => m.role === "lead")?.user?.name ?? null,
  }));
}

/** Recent activity across every laboratory, newest first. */
export async function getPlatformActivity(organizationId?: string, limit = 60) {
  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      resourceType: auditLog.resourceType,
      timestamp: auditLog.timestamp,
      organizationId: auditLog.organizationId,
      labName: organization.name,
      labSlug: organization.slug,
      userName: user.name,
    })
    .from(auditLog)
    .innerJoin(organization, eq(auditLog.organizationId, organization.id))
    .leftJoin(user, eq(auditLog.userId, user.id))
    .where(organizationId ? eq(auditLog.organizationId, organizationId) : undefined)
    .orderBy(desc(auditLog.timestamp))
    .limit(limit);

  return rows;
}
