"use client";

import * as React from "react";
import { formatDistanceToNow } from "date-fns";
import { IconBrandGithub, IconGitCommit, IconStar, IconGitFork, IconExternalLink, IconCode, IconRefresh } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { fetchGitHubRepoAction, type GitHubRepoData } from "@/src/lib/actions/integrations";

interface GitHubRepoPanelProps {
  organizationId: string;
  orgSlug: string;
  initialData?: GitHubRepoData | null;
}

export function GitHubRepoPanel({ organizationId, orgSlug, initialData }: GitHubRepoPanelProps) {
  const [data, setData] = React.useState<GitHubRepoData | null>(initialData ?? null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(!initialData);

  async function load() {
    setLoading(true);
    setError(null);
    const result = await fetchGitHubRepoAction(organizationId);
    setLoading(false);
    if (result.error) setError(result.error);
    else if (result.data) setData(result.data);
  }

  React.useEffect(() => {
    if (!initialData) load();
  }, []);

  if (loading) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5 space-y-3 animate-pulse">
        <div className="h-4 w-40 bg-muted rounded" />
        <div className="h-3 w-64 bg-muted rounded" />
        <div className="space-y-2">
          {[1,2,3].map(i => <div key={i} className="h-3 w-full bg-muted rounded" />)}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5 flex items-center justify-between">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <IconBrandGithub className="h-5 w-5" />
          <span>{error ?? "GitHub not connected"}</span>
        </div>
        {error && (
          <Button variant="ghost" size="sm" onClick={load} className="gap-1.5">
            <IconRefresh className="h-3.5 w-3.5" />
            Retry
          </Button>
        )}
        {!error && (
          <a href={`/${orgSlug}/settings/integrations`} className="text-xs text-blue-400 hover:underline">
            Connect GitHub →
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)]">
        <div className="flex items-center gap-2.5">
          <IconBrandGithub className="h-5 w-5 text-white" />
          <div>
            <a
              href={data.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-white hover:underline text-sm"
            >
              {data.fullName}
            </a>
            {data.description && (
              <p className="text-xs text-muted-foreground line-clamp-1">{data.description}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {data.language && (
            <span className="flex items-center gap-1">
              <IconCode className="h-3.5 w-3.5" />
              {data.language}
            </span>
          )}
          <span className="flex items-center gap-1">
            <IconStar className="h-3.5 w-3.5" />
            {data.stars}
          </span>
          <span className="flex items-center gap-1">
            <IconGitFork className="h-3.5 w-3.5" />
            {data.forks}
          </span>
          <a
            href={data.htmlUrl}
            target="_blank"
            rel="noreferrer"
            className="ml-1 hover:text-white transition-colors"
          >
            <IconExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Commits */}
      <div className="px-5 py-3">
        <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium mb-3">
          Recent commits · {data.defaultBranch}
        </p>
        {data.commits.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">No commits found.</p>
        ) : (
          <div className="space-y-0">
            {data.commits.map((commit, i) => (
              <div
                key={commit.sha}
                className="flex items-start gap-3 py-2.5 border-b border-[var(--border)] last:border-0"
              >
                <div className="flex-shrink-0 mt-0.5">
                  <IconGitCommit className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <a
                    href={commit.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-white hover:underline line-clamp-1"
                  >
                    {commit.message}
                  </a>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    <span className="font-mono text-[11px] text-blue-400">{commit.sha}</span>
                    {" · "}
                    {commit.author}
                    {" · "}
                    {commit.date ? formatDistanceToNow(new Date(commit.date), { addSuffix: true }) : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="px-5 py-2.5 border-t border-[var(--border)] flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          Last push {data.pushedAt ? formatDistanceToNow(new Date(data.pushedAt), { addSuffix: true }) : "unknown"}
        </span>
        <Button variant="ghost" size="sm" className="h-7 text-xs gap-1.5" onClick={load}>
          <IconRefresh className="h-3 w-3" />
          Refresh
        </Button>
      </div>
    </div>
  );
}
