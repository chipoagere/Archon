import { IconInbox, IconAlertTriangle } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/src/lib/utils";
import type { QuoteRequest } from "@/src/lib/db/schema";

const STATUS_STYLES: Record<string, string> = {
  new: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  contacted: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  quoted: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  won: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  lost: "border-muted-foreground/30 text-muted-foreground",
};

/**
 * Incoming quotation requests.
 *
 * This exists so a lead is never only in an inbox. Notification email is
 * best-effort — it may not be configured at all — but the request is always
 * written to the database, and this is where it surfaces. A request marked
 * "not emailed" arrived successfully and simply was not announced.
 */
export function QuoteRequestsPanel({
  requests,
  emailConfigured,
}: {
  requests: QuoteRequest[];
  emailConfigured: boolean;
}) {
  const unworked = requests.filter((r) => r.status === "new").length;

  return (
    <section className="rounded-xl border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex items-center gap-2">
          <IconInbox className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">Quotation requests</h2>
          {unworked > 0 && (
            <Badge variant="outline" className={cn("text-[10px]", STATUS_STYLES.new)}>
              {unworked} new
            </Badge>
          )}
        </div>

        {!emailConfigured && (
          <div className="flex items-center gap-2 text-xs">
            <IconAlertTriangle className="size-3.5 text-amber-500" />
            <span className="text-muted-foreground">
              Email is not configured — requests are captured here but nothing is sent to you.
            </span>
          </div>
        )}
      </div>

      {requests.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">
          No quotation requests yet. They arrive from the pricing page and from the billing page
          inside a laboratory.
        </p>
      ) : (
        <ul className="divide-y">
          {requests.map((request) => (
            <li key={request.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {request.laboratory}
                    <span className="ml-2 font-normal text-muted-foreground">
                      {request.plan.toUpperCase()}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {request.contactName} &middot;{" "}
                    <a href={`mailto:${request.email}`} className="underline underline-offset-2">
                      {request.email}
                    </a>
                    {request.country ? ` · ${request.country}` : ""}
                  </p>
                  {/* The identifier a licence binds to. Present only when the
                      request came from inside a deployment. */}
                  {request.organizationId && (
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      org {request.organizationId}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!request.notified && (
                    <Badge
                      variant="outline"
                      className="text-[10px] border-amber-500/30 text-amber-600 dark:text-amber-400"
                    >
                      not emailed
                    </Badge>
                  )}
                  <Badge
                    variant="outline"
                    className={cn("text-[10px]", STATUS_STYLES[request.status] ?? "")}
                  >
                    {request.status}
                  </Badge>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {new Date(request.createdAt).toISOString().slice(0, 10)}
                  </span>
                </div>
              </div>

              {request.message && (
                <p className="mt-2 whitespace-pre-wrap border-l-2 pl-3 text-sm text-muted-foreground">
                  {request.message}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
