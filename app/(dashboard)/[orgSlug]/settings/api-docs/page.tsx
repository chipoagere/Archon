import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "API Documentation",
  description: "Archon Open API v1 reference documentation.",
};

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://your-archon-instance.com";

const endpoints = [
  {
    method: "GET",
    path: "/api/v1/samples",
    description: "List all samples in the organization.",
    scope: "samples:read",
    params: [{ name: "orgSlug", type: "query", required: true, description: "Your organization slug" }],
    example: `curl -X GET "${BASE_URL}/api/v1/samples?orgSlug=my-lab" \\
  -H "Authorization: Bearer <your-api-key>"`,
  },
  {
    method: "POST",
    path: "/api/v1/samples",
    description: "Create a new sample in the organization.",
    scope: "samples:write",
    params: [{ name: "orgSlug", type: "query", required: true, description: "Your organization slug" }],
    example: `curl -X POST "${BASE_URL}/api/v1/samples?orgSlug=my-lab" \\
  -H "Authorization: Bearer <your-api-key>" \\
  -H "Content-Type: application/json" \\
  -d '{
    "externalId": "SMPL-001",
    "projectId": "proj_xxx",
    "workflowId": "wf_xxx",
    "currentStage": "intake"
  }'`,
  },
  {
    method: "GET",
    path: "/api/v1/notebooks",
    description: "List all non-archived notebook entries in the organization.",
    scope: "notebooks:read",
    params: [{ name: "orgSlug", type: "query", required: true, description: "Your organization slug" }],
    example: `curl -X GET "${BASE_URL}/api/v1/notebooks?orgSlug=my-lab" \\
  -H "Authorization: Bearer <your-api-key>"`,
  },
  {
    method: "GET",
    path: "/api/v1/protocols",
    description: "List all protocol templates (org-specific + global) in the organization.",
    scope: "protocols:read",
    params: [{ name: "orgSlug", type: "query", required: true, description: "Your organization slug" }],
    example: `curl -X GET "${BASE_URL}/api/v1/protocols?orgSlug=my-lab" \\
  -H "Authorization: Bearer <your-api-key>"`,
  },
];

const methodColors: Record<string, string> = {
  GET: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  POST: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20",
  PUT: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  DELETE: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
};

export default function ApiDocsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-lg font-medium">API Documentation</h3>
        <p className="text-sm text-muted-foreground">
          Archon Open API v1 — programmatic access to your lab data.
        </p>
      </div>
      <Separator />

      {/* Authentication */}
      <section className="space-y-4">
        <h4 className="text-base font-semibold">Authentication</h4>
        <p className="text-sm text-muted-foreground leading-relaxed">
          All API requests must include a Bearer token in the{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">Authorization</code> header.
          Generate API keys from{" "}
          <span className="text-foreground font-medium">Settings &rarr; API Keys</span>.
        </p>
        <div className="rounded-lg bg-muted border border-border p-4">
          <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap text-muted-foreground">
            {`Authorization: Bearer <your-api-key>`}
          </pre>
        </div>
        <p className="text-sm text-muted-foreground">
          API keys are scoped — each key grants access only to the specific resources you selected
          when creating it. Keys can be revoked at any time from the API Keys settings page.
        </p>
      </section>

      <Separator />

      {/* Base URL */}
      <section className="space-y-4">
        <h4 className="text-base font-semibold">Base URL</h4>
        <div className="rounded-lg bg-muted border border-border p-4">
          <pre className="text-xs font-mono text-muted-foreground">
            {`${BASE_URL}/api/v1`}
          </pre>
        </div>
        <p className="text-sm text-muted-foreground">
          All endpoints require the <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono">orgSlug</code>{" "}
          query parameter to scope the request to your organization.
        </p>
      </section>

      <Separator />

      {/* Rate Limits */}
      <section className="space-y-4">
        <h4 className="text-base font-semibold">Rate Limits</h4>
        <p className="text-sm text-muted-foreground leading-relaxed">
          The API is subject to rate limiting to ensure service availability. Current limits:
        </p>
        <div className="rounded-lg border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Tier</th>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Requests</th>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-3">Read endpoints (GET)</td>
                <td className="px-4 py-3 font-mono text-xs">1,000</td>
                <td className="px-4 py-3 text-muted-foreground">per hour</td>
              </tr>
              <tr>
                <td className="px-4 py-3">Write endpoints (POST / PUT)</td>
                <td className="px-4 py-3 font-mono text-xs">200</td>
                <td className="px-4 py-3 text-muted-foreground">per hour</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <Separator />

      {/* Endpoints */}
      <section className="space-y-6">
        <h4 className="text-base font-semibold">Endpoints</h4>
        <div className="space-y-6">
          {endpoints.map((ep, idx) => (
            <div key={idx} className="rounded-lg border border-border bg-background overflow-hidden">
              {/* Header */}
              <div className="flex items-center gap-3 px-4 py-3 bg-muted/40 border-b border-border">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold font-mono ${methodColors[ep.method] ?? ""}`}
                >
                  {ep.method}
                </span>
                <code className="text-sm font-mono text-foreground">{ep.path}</code>
                <Badge variant="outline" className="ml-auto text-xs font-mono">
                  {ep.scope}
                </Badge>
              </div>

              {/* Body */}
              <div className="px-4 py-4 space-y-4">
                <p className="text-sm text-muted-foreground">{ep.description}</p>

                {ep.params.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Parameters
                    </p>
                    <div className="space-y-1">
                      {ep.params.map((param) => (
                        <div key={param.name} className="flex items-start gap-3 text-sm">
                          <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono shrink-0">
                            {param.name}
                          </code>
                          <span className="text-xs text-muted-foreground">{param.type}</span>
                          {param.required && (
                            <span className="text-xs text-destructive font-medium">required</span>
                          )}
                          <span className="text-sm text-muted-foreground">{param.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Example Request
                  </p>
                  <div className="rounded-md bg-muted border border-border p-3">
                    <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap text-muted-foreground">
                      {ep.example}
                    </pre>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    Response Format
                  </p>
                  <div className="rounded-md bg-muted border border-border p-3">
                    <pre className="text-xs font-mono overflow-x-auto whitespace-pre-wrap text-muted-foreground">
{`{
  "data": [...],
  "meta": {
    "count": 42,
    "orgSlug": "my-lab"
  }
}`}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Separator />

      {/* Error Codes */}
      <section className="space-y-4">
        <h4 className="text-base font-semibold">Error Codes</h4>
        <div className="rounded-lg border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground w-24">Status</th>
                <th className="text-left px-4 py-2.5 font-medium text-muted-foreground">Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[
                { code: "200", meaning: "Request succeeded." },
                { code: "201", meaning: "Resource created successfully." },
                { code: "400", meaning: "Bad request — missing or invalid parameters." },
                { code: "401", meaning: "Unauthorized — missing or invalid Bearer token." },
                { code: "403", meaning: "Forbidden — API key lacks the required scope, or org mismatch." },
                { code: "404", meaning: "Resource not found." },
                { code: "500", meaning: "Internal server error." },
              ].map((item) => (
                <tr key={item.code}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">{item.code}</td>
                  <td className="px-4 py-3 text-muted-foreground">{item.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
