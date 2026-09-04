"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconCheck,
  IconPlus,
  IconLoader2,
  IconChevronDown,
  IconChevronUp,
  IconArrowLeft,
  IconLibrary,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { adoptFrameworkAction, dropFrameworkAction } from "@/src/lib/actions/framework-adoption";
import type { LibraryEntry } from "@/src/lib/actions/framework-adoption";

/**
 * The library.
 *
 * Choosing what you are held to is a scope decision, so the screen is built to
 * be read before it is clicked: what each standard covers, how many
 * requirements it carries, and who at this laboratory decided it applies.
 */

const CATEGORY_LABELS: Record<string, string> = {
  data_integrity: "Data integrity",
  quality: "Quality management",
  clinical: "Clinical research",
  lab_practice: "Laboratory practice",
  manufacturing: "Manufacturing",
  safety: "Health & safety",
  privacy: "Data privacy",
  data_management: "Data management",
  security: "Security",
};

function categoryTone(category: string): string {
  switch (category) {
    case "data_integrity":
      return "text-[var(--accent-blue)] border-[var(--accent-blue)]";
    case "quality":
      return "text-[var(--accent-green)] border-[var(--accent-green)]";
    case "clinical":
      return "text-[var(--accent-purple)] border-[var(--accent-purple)]";
    case "data_management":
    case "privacy":
      return "text-[var(--accent-cyan)] border-[var(--accent-cyan)]";
    case "lab_practice":
      return "text-[var(--accent-amber)] border-[var(--accent-amber)]";
    case "manufacturing":
      return "text-[var(--accent-orange)] border-[var(--accent-orange)]";
    case "safety":
      return "text-[var(--accent-red)] border-[var(--accent-red)]";
    default:
      return "text-muted-foreground";
  }
}

function FrameworkCard({
  orgSlug,
  entry,
  onChanged,
}: {
  orgSlug: string;
  entry: LibraryEntry;
  onChanged: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [showAdopt, setShowAdopt] = React.useState(false);
  const [rationale, setRationale] = React.useState("");

  const handleAdopt = async () => {
    setBusy(true);
    try {
      const res = await adoptFrameworkAction(orgSlug, entry.code, rationale);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(`Now assessing against ${entry.name}.`);
      setShowAdopt(false);
      setRationale("");
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = async () => {
    setBusy(true);
    try {
      const res = await dropFrameworkAction(orgSlug, entry.code);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(`No longer assessing against ${entry.name}.`);
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card
        className={`shadow-none transition-colors ${
          entry.adopted ? "border-[var(--accent-green)]/40" : "border-border"
        }`}
      >
        <CardContent className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold">{entry.name}</h3>
                <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${categoryTone(entry.category)}`}>
                  {CATEGORY_LABELS[entry.category] ?? entry.category}
                </Badge>
                {!entry.isBuiltIn && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    Custom
                  </Badge>
                )}
                {entry.adopted && (
                  <Badge className="text-[10px] px-1.5 py-0 gap-1 bg-[var(--accent-green)]/15 text-[var(--accent-green)] border-0">
                    <IconCheck className="h-3 w-3" />
                    Adopted
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground font-mono">{entry.code}</p>
            </div>

            {entry.adopted ? (
              <Button variant="outline" size="sm" onClick={handleDrop} disabled={busy}>
                {busy ? <IconLoader2 className="h-4 w-4 animate-spin" /> : "Stop assessing"}
              </Button>
            ) : (
              <Button size="sm" onClick={() => setShowAdopt(true)} disabled={busy}>
                <IconPlus className="h-4 w-4 mr-1" />
                Adopt
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed">{entry.description}</p>

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>{entry.requirementCount} requirements</span>
            {entry.version && <span>· Version {entry.version}</span>}
            {entry.adopted && entry.adoptedByName && (
              <span>
                · Adopted by {entry.adoptedByName}
                {entry.adoptedAt ? ` on ${new Date(entry.adoptedAt).toLocaleDateString()}` : ""}
              </span>
            )}
          </div>

          {entry.adopted && entry.rationale && (
            <p className="text-xs text-muted-foreground border-l-2 border-border pl-3">
              {entry.rationale}
            </p>
          )}

          {entry.sections.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="text-xs text-[var(--accent-blue)] hover:underline inline-flex items-center gap-1"
              >
                What it covers
                {expanded ? (
                  <IconChevronUp className="h-3 w-3" />
                ) : (
                  <IconChevronDown className="h-3 w-3" />
                )}
              </button>
              {expanded && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {entry.sections.map((section) => (
                    <span
                      key={section}
                      className="text-[11px] rounded border border-border px-1.5 py-0.5 text-muted-foreground"
                    >
                      {section}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showAdopt} onOpenChange={setShowAdopt}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Adopt {entry.name}</DialogTitle>
            <DialogDescription>
              Archon will assess this laboratory against all {entry.requirementCount} requirements
              on every sweep, and this standard will count towards your overall score.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="rationale">Why does this apply? (optional)</Label>
            <Textarea
              id="rationale"
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="e.g. Required for our ISO/IEC 17025 accreditation with SANAS."
              rows={3}
            />
            <p className="text-xs text-muted-foreground">
              Recorded against the adoption. An assessor asking why you claim this standard gets an
              answer with a name and a date on it.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdopt(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={handleAdopt} disabled={busy}>
              {busy ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Adopting...
                </>
              ) : (
                "Adopt"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function FrameworkLibraryView({
  orgSlug,
  entries,
  isAdmin,
}: {
  orgSlug: string;
  entries: LibraryEntry[];
  isAdmin: boolean;
}) {
  const refresh = () => window.location.reload();

  const adopted = entries.filter((e) => e.adopted);
  const available = entries.filter((e) => !e.adopted);

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5 animate-fade-up">
      <div className="space-y-3">
        <Link
          href={`/${orgSlug}/compliance`}
          className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <IconArrowLeft className="h-3 w-3" />
          Back to compliance
        </Link>

        <div className="space-y-1 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight">Compliance library</h1>
          <p className="text-sm text-muted-foreground">
            Choose the standards this laboratory is held to. Only what you adopt is assessed and
            scored — a standard you have no obligation to would otherwise dilute the number until it
            meant nothing.
          </p>
        </div>
      </div>

      {!isAdmin && (
        <div className="rounded-md border border-border bg-muted/30 px-4 py-2.5">
          <p className="text-xs text-muted-foreground">
            You can see what applies here, but changing it needs the owner or admin role.
          </p>
        </div>
      )}

      {adopted.length === 0 && (
        <div className="rounded-md border border-[var(--accent-amber)] bg-[var(--accent-amber)]/5 px-4 py-3">
          <p className="text-sm">
            <span className="font-medium">Nothing is being assessed yet.</span> Adopt at least one
            standard below and the compliance sweep will start measuring this laboratory against it.
          </p>
        </div>
      )}

      {adopted.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <IconCheck className="h-4 w-4 text-[var(--accent-green)]" />
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Assessed against ({adopted.length})
            </h2>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {adopted.map((entry) => (
              <FrameworkCard
                key={entry.code}
                orgSlug={orgSlug}
                entry={entry}
                onChanged={refresh}
              />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <IconLibrary className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Available ({available.length})
          </h2>
        </div>
        {available.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Every standard in the library has been adopted.
          </p>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {available.map((entry) => (
              <FrameworkCard
                key={entry.code}
                orgSlug={orgSlug}
                entry={entry}
                onChanged={refresh}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
