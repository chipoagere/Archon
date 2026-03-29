"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { getMember } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  createOrgIntegration,
  updateOrgIntegration,
  deleteOrgIntegration,
  getOrgIntegration,
} from "@/src/lib/db/queries/integrations";
import { logAuditEvent } from "./audit";
import type { IntegrationConfig, SlackIntegrationConfig, TeamsIntegrationConfig, WebhookIntegrationConfig, GithubIntegrationConfig } from "@/src/lib/db/schema";

type AdminAuth =
  | { ok: false; error: string }
  | { ok: true; session: NonNullable<Awaited<ReturnType<typeof getSession>>>; org: NonNullable<Awaited<ReturnType<typeof getOrganizationBySlug>>>; member: NonNullable<Awaited<ReturnType<typeof getMember>>> };

async function requireAdmin(orgSlug: string): Promise<AdminAuth> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Unauthorized" };
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { ok: false, error: "Organization not found" };
  const member = await getMember(org.id, session.user.id);
  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    return { ok: false, error: "Permission denied" };
  }
  return { ok: true, session, org, member };
}

export async function connectIntegrationAction(
  orgSlug: string,
  data: { type: string; name: string; config: IntegrationConfig }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  try {
    const integration = await createOrgIntegration({
      organizationId: org.id,
      type: data.type,
      name: data.name,
      config: data.config,
      createdBy: session.user.id,
    });
    await logAuditEvent({
      action: "CREATE",
      resourceType: "INTEGRATION",
      resourceId: integration.id,
      metadata: { type: data.type, name: data.name },
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, integration };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to connect integration" };
  }
}

export async function disconnectIntegrationAction(orgSlug: string, integrationId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const integration = await getOrgIntegration(integrationId);
  if (!integration || integration.organizationId !== org.id) return { error: "Not found" };

  try {
    await deleteOrgIntegration(integrationId);
    await logAuditEvent({
      action: "DELETE",
      resourceType: "INTEGRATION",
      resourceId: integrationId,
      metadata: { type: integration.type, name: integration.name },
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to disconnect integration" };
  }
}

export async function testIntegrationAction(orgSlug: string, integrationId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const integration = await getOrgIntegration(integrationId);
  if (!integration || integration.organizationId !== org.id) return { error: "Not found" };

  try {
    const config = integration.config as Record<string, string>;
    let testResult: { ok: boolean; error?: string; meta?: Record<string, unknown> } = { ok: false };

    if (integration.type === "slack") {
      const webhookUrl = (config as SlackIntegrationConfig).webhookUrl;
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `✅ Test message from *Archon* — ${org.name}. Your Slack integration is working!`,
        }),
      });
      testResult = { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
    } else if (integration.type === "teams") {
      const webhookUrl = (config as TeamsIntegrationConfig).webhookUrl;
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          "@type": "MessageCard",
          "@context": "http://schema.org/extensions",
          summary: "Archon test",
          themeColor: "0076D7",
          sections: [{ activityTitle: `✅ Test from Archon — ${org.name}`, activityText: "Your Teams integration is working!" }],
        }),
      });
      testResult = { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
    } else if (integration.type === "zapier" || integration.type === "webhook") {
      const webhookUrl = (config as WebhookIntegrationConfig).url;
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "test", source: "archon", org: org.name, timestamp: new Date().toISOString() }),
      });
      testResult = { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
    } else if (integration.type === "github") {
      const { repoUrl, token } = config as GithubIntegrationConfig;
      const parsed = parseGitHubUrl(repoUrl);
      if (!parsed) {
        testResult = { ok: false, error: "Invalid GitHub repo URL. Use: https://github.com/owner/repo" };
      } else {
        const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
        if (token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers });
        if (res.ok) {
          const data = await res.json();
          testResult = { ok: true, meta: { fullName: data.full_name, stars: data.stargazers_count, language: data.language } };
        } else if (res.status === 404) {
          testResult = { ok: false, error: "Repository not found or private (add a token for private repos)" };
        } else if (res.status === 401) {
          testResult = { ok: false, error: "Invalid token" };
        } else {
          testResult = { ok: false, error: `GitHub API error: HTTP ${res.status}` };
        }
      }
    } else {
      testResult = { ok: true };
    }

    await updateOrgIntegration(integrationId, {
      lastTestedAt: new Date(),
      status: testResult.ok ? "active" : "error",
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return testResult;
  } catch (err) {
    await updateOrgIntegration(integrationId, { status: "error", lastTestedAt: new Date() });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { ok: false, error: err instanceof Error ? err.message : "Test failed" };
  }
}

export async function updateIntegrationAction(
  orgSlug: string,
  integrationId: string,
  data: { name?: string; config?: IntegrationConfig }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const integration = await getOrgIntegration(integrationId);
  if (!integration || integration.organizationId !== org.id) return { error: "Not found" };

  try {
    const updated = await updateOrgIntegration(integrationId, data);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, integration: updated };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update integration" };
  }
}

// ── GitHub helpers ────────────────────────────────────────────────────────────

function parseGitHubUrl(url: string): { owner: string; repo: string } | null {
  try {
    const u = new URL(url.trim());
    if (u.hostname !== "github.com") return null;
    const parts = u.pathname.replace(/^\//, "").replace(/\.git$/, "").split("/");
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1] };
  } catch {
    return null;
  }
}

export type GitHubCommit = {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
};

export type GitHubRepoData = {
  fullName: string;
  description: string | null;
  stars: number;
  forks: number;
  language: string | null;
  defaultBranch: string;
  pushedAt: string;
  htmlUrl: string;
  cloneUrl: string;
  commits: GitHubCommit[];
};

export async function fetchGitHubRepoAction(
  organizationId: string
): Promise<{ data?: GitHubRepoData; error?: string }> {
  const { getOrgIntegrations } = await import("@/src/lib/db/queries/integrations");
  const integrations = await getOrgIntegrations(organizationId);
  const ghIntegration = integrations.find((i) => i.type === "github" && i.status === "active");
  if (!ghIntegration) return { error: "No GitHub integration connected" };

  const config = ghIntegration.config as GithubIntegrationConfig;
  const parsed = parseGitHubUrl(config.repoUrl);
  if (!parsed) return { error: "Invalid GitHub repo URL" };

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Archon-ELN",
  };
  if (config.token) headers["Authorization"] = `Bearer ${config.token}`;

  try {
    const [repoRes, commitsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}`, { headers, next: { revalidate: 300 } }),
      fetch(`https://api.github.com/repos/${parsed.owner}/${parsed.repo}/commits?per_page=8`, { headers, next: { revalidate: 300 } }),
    ]);

    if (!repoRes.ok) {
      const msg = repoRes.status === 404 ? "Repository not found" : repoRes.status === 401 ? "Invalid token" : `GitHub error ${repoRes.status}`;
      return { error: msg };
    }

    const repo = await repoRes.json();
    const commitsJson = commitsRes.ok ? await commitsRes.json() : [];

    const commits: GitHubCommit[] = (commitsJson as any[]).map((c: any) => ({
      sha: c.sha.slice(0, 7),
      message: c.commit.message.split("\n")[0].slice(0, 80),
      author: c.commit.author?.name ?? "Unknown",
      date: c.commit.author?.date ?? "",
      url: c.html_url,
    }));

    return {
      data: {
        fullName: repo.full_name,
        description: repo.description,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        language: repo.language,
        defaultBranch: repo.default_branch,
        pushedAt: repo.pushed_at,
        htmlUrl: repo.html_url,
        cloneUrl: repo.clone_url,
        commits,
      },
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to fetch GitHub data" };
  }
}

/** Send a notification to all active Slack/Teams/webhook integrations for an org */
export async function sendIntegrationNotification(
  organizationId: string,
  message: string,
  payload?: Record<string, unknown>
) {
  const { getOrgIntegrations } = await import("@/src/lib/db/queries/integrations");
  const integrations = await getOrgIntegrations(organizationId);
  const active = integrations.filter((i) => i.status === "active");

  await Promise.allSettled(
    active.map(async (integration) => {
      const config = integration.config as Record<string, string>;
      try {
        if (integration.type === "slack") {
          await fetch((config as SlackIntegrationConfig).webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: message }),
          });
        } else if (integration.type === "teams") {
          await fetch((config as TeamsIntegrationConfig).webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              "@type": "MessageCard",
              "@context": "http://schema.org/extensions",
              summary: message,
              sections: [{ activityTitle: message, ...payload }],
            }),
          });
        } else if (integration.type === "zapier" || integration.type === "webhook") {
          await fetch((config as WebhookIntegrationConfig).url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(config.secret ? { "X-Webhook-Secret": config.secret } : {}),
            },
            body: JSON.stringify({ message, ...payload, timestamp: new Date().toISOString() }),
          });
        }
      } catch {
        // Silent — don't break the main flow
      }
    })
  );
}
