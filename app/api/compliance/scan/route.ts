import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMember } from "@/src/lib/db/queries/members";
import { getAuditLogs } from "@/src/lib/db/queries/audit";
import { getFrameworksForOrg, getAllComplianceChecksForOrg, upsertComplianceCheck, upsertItemStatus, updateCheckOverallStatus } from "@/src/lib/db/queries/compliance";
import type { FrameworkRequirement } from "@/src/lib/db/schema";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { orgSlug, frameworkId } = await req.json();
  if (!orgSlug) return NextResponse.json({ error: "orgSlug required" }, { status: 400 });

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return NextResponse.json({ error: "Organization not found" }, { status: 404 });

  const member = await getMember(org.id, session.user.id);
  if (!member) return NextResponse.json({ error: "Not a member" }, { status: 403 });

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY not configured" }, { status: 503 });
  }

  // Gather evidence: recent audit logs
  const auditLogs = await getAuditLogs(org.id);
  const recentActivity = auditLogs.slice(0, 100).map((log) => ({
    action: log.action,
    resource: log.resourceType,
    timestamp: log.timestamp,
    user: log.user?.name ?? "unknown",
  }));

  // Get frameworks to scan
  const allFrameworks = await getFrameworksForOrg(org.id);
  const frameworks = frameworkId
    ? allFrameworks.filter((f) => f.id === frameworkId)
    : allFrameworks;

  const results: Record<string, { requirementKey: string; status: string; rationale: string }[]> = {};

  for (const framework of frameworks) {
    const requirements = (framework.requirements as FrameworkRequirement[]) ?? [];
    if (requirements.length === 0) continue;

    const prompt = `You are a lab compliance auditor for an Electronic Lab Notebook (ELN) system.
Analyse the following activity evidence and determine how well the lab meets each compliance requirement.

ORGANIZATION: ${org.name}
FRAMEWORK: ${framework.name} (${framework.code})

RECENT ACTIVITY (last 100 events):
${JSON.stringify(recentActivity, null, 2)}

REQUIREMENTS TO ASSESS:
${requirements.map((r) => `- KEY: ${r.key}\n  TITLE: ${r.title}\n  DESCRIPTION: ${r.description}`).join("\n\n")}

For EACH requirement, respond with a JSON array of objects. Each object must have:
{
  "requirementKey": "<key from above>",
  "status": "MET" | "PARTIAL" | "NOT_MET" | "NOT_ASSESSED",
  "rationale": "<brief 1-2 sentence explanation based on the evidence>"
}

Respond ONLY with the JSON array, no other text.`;

    try {
      const message = await client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 2048,
        messages: [{ role: "user", content: prompt }],
      });

      const responseText = message.content[0].type === "text" ? message.content[0].text : "";
      const parsed = JSON.parse(responseText.replace(/```json\n?|\n?```/g, "").trim());

      if (Array.isArray(parsed)) {
        results[framework.id] = parsed;

        // Persist results to DB
        const check = await upsertComplianceCheck({
          organizationId: org.id,
          frameworkId: framework.id,
          notes: `AI auto-scan performed on ${new Date().toISOString()}`,
          reviewedBy: session.user.id,
          reviewedAt: new Date(),
        });

        for (const item of parsed) {
          await upsertItemStatus({
            checkId: check.id,
            requirementKey: item.requirementKey,
            status: item.status,
            notes: item.rationale,
            evidence: "Auto-scan via AI based on audit trail",
            updatedBy: session.user.id,
          });
        }

        // Recompute overall status
        const assessed = parsed.filter((i) => i.status !== "NOT_ASSESSED" && i.status !== "NOT_APPLICABLE");
        const met = assessed.filter((i) => i.status === "MET").length;
        const total = assessed.length;
        let overall = "NOT_ASSESSED";
        if (total > 0) {
          const pct = met / total;
          overall = pct === 1 ? "COMPLIANT" : pct >= 0.5 ? "PARTIAL" : "NON_COMPLIANT";
        }
        await updateCheckOverallStatus(check.id, overall);
      }
    } catch (err) {
      console.error(`Compliance scan failed for framework ${framework.code}:`, err);
      results[framework.id] = [];
    }
  }

  return NextResponse.json({ success: true, scanned: frameworks.length, results });
}
