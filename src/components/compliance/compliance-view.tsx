"use client";

import * as React from "react";
import {
  IconShieldCheck,
  IconShieldX,
  IconShieldHalf,
  IconShield,
  IconPlus,
  IconTrash,
  IconChevronDown,
  IconChevronUp,
  IconCheck,
  IconLoader2,
  IconCalendar,
  IconAlertTriangle,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  updateItemStatusAction,
  markFrameworkReviewedAction,
  createCustomFrameworkAction,
  deleteCustomFrameworkAction,
} from "@/src/lib/actions/compliance";
import Link from "next/link";
import { IconPlugConnected, IconLibrary } from "@tabler/icons-react";
import { SweepPanel } from "./sweep-panel";
import { AiInsightsPanel } from "./ai-insights-panel";
import type {
  ComplianceFramework,
  ComplianceCheck,
  ComplianceItemStatus,
  ComplianceScan,
  ComplianceAiFinding,
  FrameworkRequirement,
} from "@/src/types";

// ──────────────────────────────────────────────
// Local Types
// ──────────────────────────────────────────────

type CheckWithItems = ComplianceCheck & {
  items: ComplianceItemStatus[];
};

type FrameworkWithCheck = ComplianceFramework & {
  check: CheckWithItems | null;
};

type ItemStatusValue =
  | "NOT_ASSESSED"
  | "MET"
  | "PARTIAL"
  | "NOT_MET"
  | "NOT_APPLICABLE";

// ──────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────

function calcProgress(fw: FrameworkWithCheck): {
  met: number;
  total: number;
  pct: number;
} {
  const reqs = (fw.requirements as FrameworkRequirement[]) ?? [];
  if (!fw.check || reqs.length === 0) return { met: 0, total: reqs.length, pct: 0 };
  const items = fw.check.items;
  const applicable = reqs.filter((r) => {
    const item = items.find((i) => i.requirementKey === r.key);
    return !item || item.status !== "NOT_APPLICABLE";
  });
  const met = applicable.filter((r) => {
    const item = items.find((i) => i.requirementKey === r.key);
    return item?.status === "MET";
  });
  return {
    met: met.length,
    total: applicable.length,
    pct: applicable.length > 0 ? Math.round((met.length / applicable.length) * 100) : 0,
  };
}

function overallStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "COMPLIANT":
      return "Compliant";
    case "PARTIAL":
      return "Partial";
    case "NON_COMPLIANT":
      return "Non-Compliant";
    default:
      return "Not Assessed";
  }
}

function categoryLabel(cat: string): string {
  switch (cat) {
    case "data_integrity":
      return "Data Integrity";
    case "lab_practice":
      return "Lab Practice";
    case "quality":
      return "Quality";
    case "clinical":
      return "Clinical";
    case "manufacturing":
      return "Manufacturing";
    case "safety":
      return "Health & Safety";
    case "privacy":
      return "Data Privacy";
    default:
      return "Custom";
  }
}

function categoryColor(cat: string): string {
  switch (cat) {
    case "data_integrity":
      return "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300";
    case "lab_practice":
      return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
    case "quality":
      return "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-300";
    case "clinical":
      return "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300";
    case "manufacturing":
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
    case "safety":
      return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300";
    case "privacy":
      return "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-300";
    default:
      return "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300";
  }
}

function overallStatusColor(status: string | null | undefined): string {
  switch (status) {
    case "COMPLIANT":
      return "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300";
    case "PARTIAL":
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
    case "NON_COMPLIANT":
      return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function overallStatusIcon(status: string | null | undefined) {
  switch (status) {
    case "COMPLIANT":
      return <IconShieldCheck className="h-4 w-4" />;
    case "PARTIAL":
      return <IconShieldHalf className="h-4 w-4" />;
    case "NON_COMPLIANT":
      return <IconShieldX className="h-4 w-4" />;
    default:
      return <IconShield className="h-4 w-4" />;
  }
}

function itemStatusLabel(s: string): string {
  switch (s) {
    case "MET":
      return "Met";
    case "PARTIAL":
      return "Partial";
    case "NOT_MET":
      return "Not Met";
    case "NOT_APPLICABLE":
      return "N/A";
    default:
      return "Not Assessed";
  }
}

function itemStatusColor(s: string): string {
  switch (s) {
    case "MET":
      return "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300";
    case "PARTIAL":
      return "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";
    case "NOT_MET":
      return "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300";
    case "NOT_APPLICABLE":
      return "bg-muted text-muted-foreground";
    default:
      return "bg-muted text-muted-foreground";
  }
}

// ──────────────────────────────────────────────
// Requirement Row
// ──────────────────────────────────────────────

function RequirementRow({
  req,
  existingItem,
  checkId,
  frameworkId,
  orgSlug,
  onUpdate,
}: {
  req: FrameworkRequirement;
  existingItem: ComplianceItemStatus | undefined;
  checkId: string | null;
  frameworkId: string;
  orgSlug: string;
  onUpdate: (key: string, status: string, notes?: string, evidence?: string) => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [status, setStatus] = React.useState<string>(
    existingItem?.status ?? "NOT_ASSESSED",
  );
  const [notes, setNotes] = React.useState(existingItem?.notes ?? "");
  const [evidence, setEvidence] = React.useState(existingItem?.evidence ?? "");
  const [saving, setSaving] = React.useState(false);

  const handleStatusChange = async (newStatus: string) => {
    const prevStatus = status;
    setStatus(newStatus);
    onUpdate(req.key, newStatus, notes, evidence);
    setSaving(true);
    try {
      const result = await updateItemStatusAction(
        orgSlug,
        frameworkId,
        req.key,
        newStatus,
        notes || undefined,
        evidence || undefined,
      );
      if (!result.success) {
        setStatus(prevStatus);
        toast.error("Failed to save status");
      }
    } catch {
      setStatus(prevStatus);
      toast.error("Failed to save status");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotes = async () => {
    setSaving(true);
    try {
      const result = await updateItemStatusAction(
        orgSlug,
        frameworkId,
        req.key,
        status,
        notes || undefined,
        evidence || undefined,
      );
      if (result.success) {
        onUpdate(req.key, status, notes, evidence);
        toast.success("Saved");
      } else {
        toast.error("Failed to save");
      }
    } catch {
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <div className="flex items-start gap-3 p-3 flex-wrap">
        <div className="flex-1 min-w-[12rem]">
          <div className="flex items-center gap-2 flex-wrap">
            {req.section && (
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                {req.section}
              </span>
            )}
            <span className="text-sm font-medium">{req.title}</span>
          </div>
          {!expanded && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
              {req.description}
            </p>
          )}
          {expanded && (
            <p className="text-xs text-muted-foreground mt-1">{req.description}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {saving && <IconLoader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          <Select value={status} onValueChange={handleStatusChange}>
            <SelectTrigger className="h-7 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NOT_ASSESSED">Not Assessed</SelectItem>
              <SelectItem value="MET">Met</SelectItem>
              <SelectItem value="PARTIAL">Partial</SelectItem>
              <SelectItem value="NOT_MET">Not Met</SelectItem>
              <SelectItem value="NOT_APPLICABLE">N/A</SelectItem>
            </SelectContent>
          </Select>
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${itemStatusColor(status)}`}
          >
            {itemStatusLabel(status)}
          </span>
          <button
            className="text-muted-foreground hover:text-foreground transition-colors ml-1"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Collapse" : "Expand notes"}
          >
            {expanded ? (
              <IconChevronUp className="h-4 w-4" />
            ) : (
              <IconChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
      {expanded && (
        <div className="border-t border-border px-3 pb-3 pt-2 space-y-3 bg-muted/20">
          <div className="space-y-1">
            <Label className="text-xs">Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add compliance notes..."
              className="text-xs min-h-[64px] resize-none"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Evidence / Reference URL</Label>
            <Input
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              placeholder="https://... or document reference"
              className="text-xs h-8"
            />
          </div>
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={handleSaveNotes}
              disabled={saving}
            >
              {saving ? (
                <IconLoader2 className="h-3 w-3 mr-1 animate-spin" />
              ) : (
                <IconCheck className="h-3 w-3 mr-1" />
              )}
              Save Notes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────
// Framework Detail Dialog
// ──────────────────────────────────────────────

function FrameworkDetailDialog({
  fw,
  orgSlug,
  open,
  onClose,
  onFrameworkUpdate,
}: {
  fw: FrameworkWithCheck;
  orgSlug: string;
  open: boolean;
  onClose: () => void;
  onFrameworkUpdate: (fwId: string, items: ComplianceItemStatus[]) => void;
}) {
  const requirements = (fw.requirements as FrameworkRequirement[]) ?? [];

  // Local optimistic item state
  const [localItems, setLocalItems] = React.useState<ComplianceItemStatus[]>(
    fw.check?.items ?? [],
  );
  const [markingReviewed, setMarkingReviewed] = React.useState(false);
  const [reviewNotes, setReviewNotes] = React.useState(fw.check?.notes ?? "");
  const [showReviewForm, setShowReviewForm] = React.useState(false);

  // Group requirements by section
  const sections = React.useMemo(() => {
    const map = new Map<string, FrameworkRequirement[]>();
    for (const req of requirements) {
      const sec = req.section ?? "General";
      if (!map.has(sec)) map.set(sec, []);
      map.get(sec)!.push(req);
    }
    return Array.from(map.entries());
  }, [requirements]);

  const handleUpdate = (
    key: string,
    status: string,
    notes?: string,
    evidence?: string,
  ) => {
    setLocalItems((prev) => {
      const existing = prev.find((i) => i.requirementKey === key);
      if (existing) {
        return prev.map((i) =>
          i.requirementKey === key ? { ...i, status, notes: notes ?? null, evidence: evidence ?? null } : i,
        );
      }
      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          checkId: fw.check?.id ?? "",
          requirementKey: key,
          status,
          notes: notes ?? null,
          evidence: evidence ?? null,
          updatedBy: null,
          updatedAt: new Date(),
        },
      ];
    });
    onFrameworkUpdate(fw.id, localItems);
  };

  // Compute progress from localItems
  const applicable = requirements.filter((r) => {
    const item = localItems.find((i) => i.requirementKey === r.key);
    return !item || item.status !== "NOT_APPLICABLE";
  });
  const met = applicable.filter((r) => {
    const item = localItems.find((i) => i.requirementKey === r.key);
    return item?.status === "MET";
  });
  const pct =
    applicable.length > 0 ? Math.round((met.length / applicable.length) * 100) : 0;

  const handleMarkReviewed = async () => {
    setMarkingReviewed(true);
    try {
      const result = await markFrameworkReviewedAction(
        orgSlug,
        fw.id,
        reviewNotes || undefined,
      );
      if (result.success) {
        toast.success("Marked as reviewed");
        setShowReviewForm(false);
      } else {
        toast.error(result.error ?? "Failed to mark as reviewed");
      }
    } catch {
      toast.error("Failed to mark as reviewed");
    } finally {
      setMarkingReviewed(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl w-[calc(100vw-2rem)] h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="text-xs font-mono bg-muted px-2 py-0.5 rounded text-muted-foreground">
                  {fw.code}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${categoryColor(fw.category)}`}
                >
                  {categoryLabel(fw.category)}
                </span>
                <span className="text-xs text-muted-foreground">v{fw.version}</span>
              </div>
              <DialogTitle className="text-lg leading-tight">{fw.name}</DialogTitle>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                {fw.description}
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${overallStatusColor(fw.check?.overallStatus)}`}
                >
                  {overallStatusIcon(fw.check?.overallStatus)}
                  {overallStatusLabel(fw.check?.overallStatus)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {met.length} / {applicable.length} requirements met ({pct}%)
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => setShowReviewForm((v) => !v)}
              >
                <IconCalendar className="h-3.5 w-3.5 mr-1" />
                Mark as Reviewed
              </Button>
            </div>
            <Progress value={pct} className="h-2" />
          </div>
          {showReviewForm && (
            <div className="mt-3 p-3 bg-muted/30 rounded-lg space-y-2 border border-border">
              <Label className="text-xs">Review Notes (optional)</Label>
              <Textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Summarize the review..."
                className="text-xs min-h-[56px] resize-none"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => setShowReviewForm(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={handleMarkReviewed}
                  disabled={markingReviewed}
                >
                  {markingReviewed ? (
                    <IconLoader2 className="h-3 w-3 mr-1 animate-spin" />
                  ) : (
                    <IconCheck className="h-3 w-3 mr-1" />
                  )}
                  Confirm Review
                </Button>
              </div>
            </div>
          )}
        </DialogHeader>

        <ScrollArea className="flex-1 overflow-auto">
          <div className="px-6 py-4 space-y-6">
            {sections.map(([section, reqs]) => (
              <div key={section}>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                  {section}
                </h3>
                <div className="space-y-2">
                  {reqs.map((req) => (
                    <RequirementRow
                      key={req.key}
                      req={req}
                      existingItem={localItems.find(
                        (i) => i.requirementKey === req.key,
                      )}
                      checkId={fw.check?.id ?? null}
                      frameworkId={fw.id}
                      orgSlug={orgSlug}
                      onUpdate={handleUpdate}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ──────────────────────────────────────────────
// Create Custom Framework Dialog
// ──────────────────────────────────────────────

type RequirementDraft = {
  id: string;
  section: string;
  title: string;
  description: string;
};

function CreateFrameworkDialog({
  orgSlug,
  open,
  onClose,
  onCreated,
}: {
  orgSlug: string;
  open: boolean;
  onClose: () => void;
  onCreated: (fw: FrameworkWithCheck) => void;
}) {
  const [name, setName] = React.useState("");
  const [code, setCode] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("custom");
  const [version, setVersion] = React.useState("1.0");
  const [requirements, setRequirements] = React.useState<RequirementDraft[]>([
    { id: crypto.randomUUID(), section: "", title: "", description: "" },
  ]);
  const [saving, setSaving] = React.useState(false);

  const addRequirement = () => {
    setRequirements((prev) => [
      ...prev,
      { id: crypto.randomUUID(), section: "", title: "", description: "" },
    ]);
  };

  const removeRequirement = (id: string) => {
    setRequirements((prev) => prev.filter((r) => r.id !== id));
  };

  const updateRequirement = (
    id: string,
    field: keyof Omit<RequirementDraft, "id">,
    value: string,
  ) => {
    setRequirements((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
    );
  };

  const handleSubmit = async () => {
    if (!name.trim() || !code.trim()) {
      toast.error("Name and code are required");
      return;
    }
    if (requirements.some((r) => !r.title.trim())) {
      toast.error("All requirements must have a title");
      return;
    }
    setSaving(true);
    try {
      const reqs: FrameworkRequirement[] = requirements.map((r, idx) => ({
        key: `req_${idx + 1}`,
        section: r.section || undefined,
        title: r.title,
        description: r.description,
      }));
      const result = await createCustomFrameworkAction(orgSlug, {
        name,
        code,
        description: description || undefined,
        category,
        version,
        requirements: reqs,
      });
      if (result.success && result.framework) {
        toast.success("Framework created");
        onCreated({ ...result.framework, check: null } as FrameworkWithCheck);
        onClose();
        // Reset
        setName("");
        setCode("");
        setDescription("");
        setCategory("custom");
        setVersion("1.0");
        setRequirements([
          { id: crypto.randomUUID(), section: "", title: "", description: "" },
        ]);
      } else {
        toast.error(result.error ?? "Failed to create framework");
      }
    } catch {
      toast.error("Failed to create framework");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl w-[calc(100vw-2rem)] h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0">
          <DialogTitle>Create Custom Protocol</DialogTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Define a custom compliance framework for your organization.
          </p>
        </DialogHeader>
        <ScrollArea className="flex-1 overflow-auto">
          <div className="px-6 py-4 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Name *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Internal Data Quality Framework"
                />
              </div>
              <div className="space-y-1">
                <Label>Code / Identifier *</Label>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. IDQ-2024"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the purpose and scope of this framework..."
                className="min-h-[72px] resize-none text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="data_integrity">Data Integrity</SelectItem>
                    <SelectItem value="lab_practice">Lab Practice</SelectItem>
                    <SelectItem value="quality">Quality</SelectItem>
                    <SelectItem value="clinical">Clinical</SelectItem>
                    <SelectItem value="custom">Custom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Version</Label>
                <Input
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1.0"
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">Requirements</h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={addRequirement}
                >
                  <IconPlus className="h-3.5 w-3.5 mr-1" />
                  Add Requirement
                </Button>
              </div>
              {requirements.map((req, idx) => (
                <div
                  key={req.id}
                  className="border border-border rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      Requirement {idx + 1}
                    </span>
                    {requirements.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRequirement(req.id)}
                        className="text-destructive hover:text-destructive/80 transition-colors"
                        aria-label="Remove requirement"
                      >
                        <IconTrash className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Title *</Label>
                      <Input
                        value={req.title}
                        onChange={(e) =>
                          updateRequirement(req.id, "title", e.target.value)
                        }
                        placeholder="Requirement title"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Section</Label>
                      <Input
                        value={req.section}
                        onChange={(e) =>
                          updateRequirement(req.id, "section", e.target.value)
                        }
                        placeholder="e.g. Documentation"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Description</Label>
                    <Textarea
                      value={req.description}
                      onChange={(e) =>
                        updateRequirement(req.id, "description", e.target.value)
                      }
                      placeholder="Describe what needs to be demonstrated..."
                      className="min-h-[52px] resize-none text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ScrollArea>
        <DialogFooter className="px-6 py-4 border-t border-border shrink-0">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? (
              <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <IconPlus className="h-4 w-4 mr-2" />
            )}
            Create Framework
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ──────────────────────────────────────────────
// Framework Card
// ──────────────────────────────────────────────

function FrameworkCard({
  fw,
  orgSlug,
  isAdmin,
  onViewDetail,
  onDelete,
}: {
  fw: FrameworkWithCheck;
  orgSlug: string;
  isAdmin: boolean;
  onViewDetail: (fw: FrameworkWithCheck) => void;
  onDelete: (id: string) => void;
}) {
  const { met, total, pct } = calcProgress(fw);
  const requirements = (fw.requirements as FrameworkRequirement[]) ?? [];

  return (
    <Card className="shadow-none border-border hover:bg-muted/20 transition-colors flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                {fw.code}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${categoryColor(fw.category)}`}
              >
                {categoryLabel(fw.category)}
              </span>
              {!fw.isBuiltIn && (
                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium bg-muted text-muted-foreground">
                  Custom
                </span>
              )}
            </div>
            <CardTitle className="text-sm leading-tight">{fw.name}</CardTitle>
          </div>
          {isAdmin && !fw.isBuiltIn && (
            <button
              className="text-muted-foreground hover:text-destructive transition-colors shrink-0"
              onClick={() => onDelete(fw.id)}
              aria-label="Delete framework"
            >
              <IconTrash className="h-4 w-4" />
            </button>
          )}
        </div>
        <CardDescription className="text-xs line-clamp-2 mt-1">
          {fw.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-0 flex-1 flex flex-col justify-end gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {requirements.length} requirement{requirements.length !== 1 ? "s" : ""}
            </span>
            <span className="text-xs font-medium">
              {met}/{total} met
            </span>
          </div>
          <Progress value={pct} className="h-1.5" />
        </div>
        <div className="flex items-center justify-between">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${overallStatusColor(fw.check?.overallStatus)}`}
          >
            {overallStatusIcon(fw.check?.overallStatus)}
            {overallStatusLabel(fw.check?.overallStatus)}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => onViewDetail(fw)}
          >
            View & Track
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ──────────────────────────────────────────────
// Main ComplianceView
// ──────────────────────────────────────────────

const CATEGORY_FILTERS = [
  { label: "All", value: "all" },
  { label: "Data Integrity", value: "data_integrity" },
  { label: "Lab Practice", value: "lab_practice" },
  { label: "Quality", value: "quality" },
  { label: "Clinical", value: "clinical" },
  { label: "Manufacturing", value: "manufacturing" },
  { label: "Health & Safety", value: "safety" },
  { label: "Data Privacy", value: "privacy" },
  { label: "Custom", value: "custom" },
] as const;

export function ComplianceView({
  orgSlug,
  organizationId,
  frameworksWithChecks: initialFrameworks,
  scans,
  estate,
  aiFindings,
  aiEnabled,
  aiMode,
  isAdmin,
}: {
  orgSlug: string;
  organizationId: string;
  frameworksWithChecks: FrameworkWithCheck[];
  scans: ComplianceScan[];
  estate: { connectedSystemCount: number; affectedRequirementCount: number };
  aiFindings: ComplianceAiFinding[];
  aiEnabled: boolean;
  aiMode: "cloud" | "local" | "off";
  isAdmin: boolean;
}) {
  const [frameworks, setFrameworks] =
    React.useState<FrameworkWithCheck[]>(initialFrameworks);
  const [activeFilter, setActiveFilter] = React.useState<string>("all");
  const [selectedFw, setSelectedFw] = React.useState<FrameworkWithCheck | null>(
    null,
  );
  const [showCreateDialog, setShowCreateDialog] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    if (activeFilter === "all") return frameworks;
    if (activeFilter === "custom") return frameworks.filter((fw) => !fw.isBuiltIn);
    return frameworks.filter((fw) => fw.category === activeFilter);
  }, [frameworks, activeFilter]);

  // Stats
  const compliant = frameworks.filter(
    (fw) => fw.check?.overallStatus === "COMPLIANT",
  ).length;
  const partial = frameworks.filter(
    (fw) => fw.check?.overallStatus === "PARTIAL",
  ).length;
  const notAssessed = frameworks.filter(
    (fw) => !fw.check || fw.check.overallStatus === "NOT_ASSESSED",
  ).length;

  const handleFrameworkUpdate = (fwId: string, items: ComplianceItemStatus[]) => {
    setFrameworks((prev) =>
      prev.map((fw) => {
        if (fw.id !== fwId) return fw;
        // Recompute overall status
        const reqs = (fw.requirements as FrameworkRequirement[]) ?? [];
        const applicable = reqs.filter((r) => {
          const item = items.find((i) => i.requirementKey === r.key);
          return !item || item.status !== "NOT_APPLICABLE";
        });
        const met = applicable.filter((r) => {
          const item = items.find((i) => i.requirementKey === r.key);
          return item?.status === "MET";
        });
        let overallStatus = "NOT_ASSESSED";
        if (applicable.length > 0) {
          const pct = met.length / applicable.length;
          if (pct === 1) overallStatus = "COMPLIANT";
          else if (pct >= 0.5) overallStatus = "PARTIAL";
          else overallStatus = "NON_COMPLIANT";
        }
        return {
          ...fw,
          check: fw.check
            ? { ...fw.check, items, overallStatus }
            : {
                id: "",
                organizationId,
                frameworkId: fwId,
                overallStatus,
                notes: null,
                reviewedBy: null,
                reviewedAt: null,
                nextReviewAt: null,
                createdAt: new Date(),
                updatedAt: new Date(),
                items,
              },
        };
      }),
    );
    // Update selectedFw if open
    if (selectedFw?.id === fwId) {
      setSelectedFw((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          check: prev.check
            ? { ...prev.check, items }
            : null,
        };
      });
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const result = await deleteCustomFrameworkAction(orgSlug, id);
      if (result.success) {
        setFrameworks((prev) => prev.filter((fw) => fw.id !== id));
        toast.success("Framework deleted");
        if (selectedFw?.id === id) setSelectedFw(null);
      } else {
        toast.error(result.error ?? "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete");
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreated = (fw: FrameworkWithCheck) => {
    setFrameworks((prev) => [...prev, fw]);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Compliance</h1>
          <p className="text-sm text-muted-foreground">
            Track your lab's adherence to regulatory and quality frameworks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${orgSlug}/compliance/library`}>
              <IconLibrary className="h-4 w-4 mr-1" />
              Library
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/${orgSlug}/compliance/systems`}>
              <IconPlugConnected className="h-4 w-4 mr-1" />
              Connected systems
              {estate.connectedSystemCount > 0 && (
                <Badge variant="secondary" className="ml-1.5 text-[10px] px-1.5 py-0">
                  {estate.connectedSystemCount}
                </Badge>
              )}
            </Link>
          </Button>
          {isAdmin && (
            <Button size="sm" onClick={() => setShowCreateDialog(true)}>
              <IconPlus className="h-4 w-4 mr-1" />
              Create Custom Protocol
            </Button>
          )}
        </div>
      </div>

      {/*
        The estate note. Shown only when systems are connected — an empty
        prompt on every load would be nagging, and a laboratory that has not
        connected anything is not doing anything wrong.
      */}
      {estate.connectedSystemCount > 0 && estate.affectedRequirementCount > 0 && (
        <div className="rounded-md border border-[var(--accent-amber)] bg-[var(--accent-amber)]/5 px-4 py-3 flex items-start gap-3">
          <IconAlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent-amber)]" />
          <div className="text-sm">
            <p>
              <span className="font-medium">
                {estate.affectedRequirementCount} requirement
                {estate.affectedRequirementCount === 1 ? " is" : "s are"} reduced
              </span>{" "}
              by findings in your connected systems. The scores below already account for this — a
              requirement met in Archon but not in the LIMS is not met in the laboratory.
            </p>
            <Link
              href={`/${orgSlug}/compliance/systems`}
              className="text-xs text-[var(--accent-blue)] hover:underline mt-1 inline-block"
            >
              See which systems and why
            </Link>
          </div>
        </div>
      )}

      {/* Continuous monitoring — the live measurement, above the static cards */}
      <SweepPanel orgSlug={orgSlug} scans={scans} />

      {/* AI insights — advisory only, deliberately separate from the score above */}
      <AiInsightsPanel
        orgSlug={orgSlug}
        findings={aiFindings}
        aiEnabled={aiEnabled}
        aiMode={aiMode}
        isAdmin={isAdmin}
      />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="shadow-none border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-md bg-muted">
                <IconShield className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-2xl font-bold">{frameworks.length}</p>
                <p className="text-xs text-muted-foreground">Total Frameworks</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-none border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-md bg-green-100 dark:bg-green-900/40">
                <IconShieldCheck className="h-5 w-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{compliant}</p>
                <p className="text-xs text-muted-foreground">Compliant</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-none border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-md bg-amber-100 dark:bg-amber-900/40">
                <IconShieldHalf className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{partial}</p>
                <p className="text-xs text-muted-foreground">Partial</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="shadow-none border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-md bg-muted">
                <IconAlertTriangle className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-2xl font-bold">{notAssessed}</p>
                <p className="text-xs text-muted-foreground">Not Assessed</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-1 flex-wrap">
        {CATEGORY_FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setActiveFilter(f.value)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              activeFilter === f.value
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Grid */}
      {frameworks.length === 0 ? (
        <div className="text-center py-16 space-y-4">
          <IconLibrary className="h-12 w-12 mx-auto text-muted-foreground opacity-40" />
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-medium">No standards adopted yet</p>
            <p className="text-xs text-muted-foreground">
              Archon assesses this laboratory only against the standards you choose. Pick the ones
              you are actually held to — usually one accreditation standard, plus whatever a funder
              requires.
            </p>
          </div>
          <Button size="sm" asChild>
            <Link href={`/${orgSlug}/compliance/library`}>
              <IconLibrary className="h-4 w-4 mr-1" />
              Open the library
            </Link>
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <IconShield className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No frameworks match this filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((fw) => (
            <FrameworkCard
              key={fw.id}
              fw={fw}
              orgSlug={orgSlug}
              isAdmin={isAdmin}
              onViewDetail={setSelectedFw}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      {/* Detail dialog */}
      {selectedFw && (
        <FrameworkDetailDialog
          fw={selectedFw}
          orgSlug={orgSlug}
          open={!!selectedFw}
          onClose={() => setSelectedFw(null)}
          onFrameworkUpdate={handleFrameworkUpdate}
        />
      )}

      {/* Create custom framework dialog */}
      <CreateFrameworkDialog
        orgSlug={orgSlug}
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
