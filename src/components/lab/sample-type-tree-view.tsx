"use client";

/**
 * The admin decision tree.
 *
 *   Sample type  →  group or panel  →  test  →  sub-test
 *
 * Expandable and collapsible at every level, with add and remove where the
 * node is — which is the shape the specification asked for and also the shape
 * the data has. Nothing here is a mock: each row is a database record, and the
 * worksheet a technologist opens an hour later is assembled from exactly these
 * rows.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  IconChevronRight,
  IconPlus,
  IconPencil,
  IconTrash,
  IconEye,
  IconEyeOff,
  IconFlask,
  IconFolder,
  IconArrowUp,
  IconArrowDown,
  IconFunction,
  IconAlertTriangle,
} from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/src/lib/utils";
import { fieldTypeLabel } from "@/src/lib/lab/field-types";
import { describeRangePopulation, formatRange } from "@/src/lib/lab/reference-range";
import {
  createSampleTypeAction,
  createTestGroupAction,
  deleteLabTestAction,
  deleteSampleTypeAction,
  deleteTestGroupAction,
  reorderLabTestsAction,
  setLabTestActiveAction,
  setSampleTypeActiveAction,
  updateSampleTypeAction,
  updateTestGroupAction,
} from "@/src/lib/actions/sample-types";
import {
  TestEditorDialog,
  emptyTestDraft,
  toTestDraft,
  type TestDraft,
} from "./test-editor-dialog";
import type { LabSampleType, LabTest, LabTestGroup } from "@/src/lib/db/schema";

export type SampleTypeNode = {
  sampleType: LabSampleType;
  groups: LabTestGroup[];
  tests: LabTest[];
};

export function SampleTypeTreeView({
  orgSlug,
  nodes,
  usage,
  workflows,
}: {
  orgSlug: string;
  nodes: SampleTypeNode[];
  usage: Record<string, { total: number; pending: number }>;
  workflows: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(nodes.slice(0, 1).map((n) => n.sampleType.id)),
  );
  const [typeDraft, setTypeDraft] = React.useState<TypeDraft | null>(null);
  const [groupDraft, setGroupDraft] = React.useState<GroupDraft | null>(null);
  const [testDraft, setTestDraft] = React.useState<TestDraft | null>(null);
  const [busy, setBusy] = React.useState(false);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const refresh = () => router.refresh();

  const run = async (fn: () => Promise<{ error?: string } & Record<string, unknown>>, ok?: string) => {
    setBusy(true);
    const result = await fn();
    setBusy(false);
    if (result.error) {
      toast.error(result.error);
      return false;
    }
    if (ok) toast.success(ok);
    refresh();
    return true;
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">Sample types and tests</h3>
          <p className="text-sm text-muted-foreground max-w-2xl">
            What this laboratory accepts and what it measures on each. A test added here appears
            on every worksheet for its sample type immediately — the test entry page is built
            from this tree rather than written in code.
          </p>
        </div>
        <Button
          size="sm"
          className="gap-1.5 shrink-0"
          onClick={() => setTypeDraft(emptyTypeDraft())}
        >
          <IconPlus className="h-4 w-4" />
          Add sample type
        </Button>
      </div>

      {nodes.length === 0 && (
        <Card className="shadow-none border-dashed">
          <CardContent className="py-10 text-center space-y-2">
            <IconFlask className="h-7 w-7 mx-auto text-muted-foreground" />
            <p className="text-sm font-medium">No sample types yet</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Add Blood, Urine, CSF — whatever this laboratory receives. Each one gets its own
              abbreviation for the lab ID, its own test list and its own worksheet.
            </p>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        {nodes.map((node) => {
          const { sampleType } = node;
          const open = expanded.has(sampleType.id);
          const counts = usage[sampleType.id];
          const rootTests = node.tests.filter((t) => !t.parentTestId);

          return (
            <Card
              key={sampleType.id}
              className={cn("shadow-none overflow-hidden", !sampleType.active && "opacity-70")}
            >
              <div className="flex items-center gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggle(sampleType.id)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={open ? "Collapse" : "Expand"}
                >
                  <IconChevronRight
                    className={cn("h-4 w-4 transition-transform", open && "rotate-90")}
                  />
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{sampleType.name}</span>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {sampleType.abbreviation}
                    </Badge>
                    {!sampleType.active && (
                      <Badge variant="outline" className="text-[10px]">Not accepted</Badge>
                    )}
                    {sampleType.workflowId && (
                      <Badge variant="outline" className="text-[10px]">
                        {workflows.find((w) => w.id === sampleType.workflowId)?.name ?? "Workflow set"}
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {rootTests.length} test{rootTests.length === 1 ? "" : "s"}
                    {node.groups.length ? ` in ${node.groups.length} group(s)` : ""}
                    {counts
                      ? ` · ${counts.total} sample${counts.total === 1 ? "" : "s"} registered${counts.pending ? `, ${counts.pending} unfinished` : ""}`
                      : " · no samples yet"}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setTypeDraft(toTypeDraft(sampleType))}
                  >
                    <IconPencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={busy}
                    title={
                      sampleType.active
                        ? "Stop accepting new samples of this type"
                        : "Accept this type again"
                    }
                    onClick={async () => {
                      const result = await setSampleTypeActiveAction(
                        sampleType.id,
                        !sampleType.active,
                        orgSlug,
                      );
                      if ("error" in result && result.error) {
                        toast.error(result.error);
                        return;
                      }
                      toast.success(
                        sampleType.active
                          ? `"${sampleType.name}" is no longer offered for new samples.${
                              result.pendingSamples
                                ? ` ${result.pendingSamples} unfinished sample${result.pendingSamples === 1 ? "" : "s"} can still be resulted and reported.`
                                : ""
                            }`
                          : `"${sampleType.name}" is being accepted again.`,
                      );
                      refresh();
                    }}
                  >
                    {sampleType.active ? (
                      <IconEyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <IconEye className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    disabled={busy}
                    onClick={() =>
                      run(
                        () => deleteSampleTypeAction(sampleType.id, orgSlug),
                        `"${sampleType.name}" deleted.`,
                      )
                    }
                  >
                    <IconTrash className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {open && (
                <CardContent className="border-t bg-muted/20 pt-4 space-y-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1.5"
                      onClick={() => setGroupDraft(emptyGroupDraft(sampleType.id))}
                    >
                      <IconFolder className="h-3.5 w-3.5" />
                      Add group or panel
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1.5"
                      onClick={() => setTestDraft(emptyTestDraft(sampleType.id))}
                    >
                      <IconPlus className="h-3.5 w-3.5" />
                      Add test
                    </Button>
                  </div>

                  <TestTree
                    node={node}
                    orgSlug={orgSlug}
                    busy={busy}
                    onEditGroup={(group) => setGroupDraft(toGroupDraft(group))}
                    onDeleteGroup={(group) =>
                      run(
                        () => deleteTestGroupAction(group.id, orgSlug),
                        `"${group.name}" removed. Its tests are now ungrouped.`,
                      )
                    }
                    onAddTest={(groupId, parentTestId) =>
                      setTestDraft(emptyTestDraft(sampleType.id, groupId, parentTestId))
                    }
                    onEditTest={(test) => setTestDraft(toTestDraft(test))}
                    onToggleTest={(test) =>
                      run(
                        () => setLabTestActiveAction(test.id, !test.active, orgSlug),
                        test.active ? `"${test.name}" retired.` : `"${test.name}" back in use.`,
                      )
                    }
                    onDeleteTest={(test) =>
                      run(() => deleteLabTestAction(test.id, orgSlug), `"${test.name}" deleted.`)
                    }
                    onReorder={(orderedIds) =>
                      run(() => reorderLabTestsAction(orgSlug, sampleType.id, orderedIds))
                    }
                  />
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>

      <SampleTypeDialog
        orgSlug={orgSlug}
        draft={typeDraft}
        workflows={workflows}
        onClose={() => setTypeDraft(null)}
        onSaved={() => {
          setTypeDraft(null);
          refresh();
        }}
      />

      <GroupDialog
        orgSlug={orgSlug}
        draft={groupDraft}
        onClose={() => setGroupDraft(null)}
        onSaved={() => {
          setGroupDraft(null);
          refresh();
        }}
      />

      <TestEditorDialog
        orgSlug={orgSlug}
        draft={testDraft}
        groups={
          testDraft
            ? (nodes.find((n) => n.sampleType.id === testDraft.sampleTypeId)?.groups ?? [])
            : []
        }
        parentCandidates={
          testDraft
            ? (nodes
                .find((n) => n.sampleType.id === testDraft.sampleTypeId)
                ?.tests.filter((t) => !t.parentTestId) ?? [])
            : []
        }
        siblingCodes={
          testDraft
            ? (nodes
                .find((n) => n.sampleType.id === testDraft.sampleTypeId)
                ?.tests.map((t) => t.code) ?? [])
            : []
        }
        onClose={() => setTestDraft(null)}
        onSaved={() => {
          setTestDraft(null);
          refresh();
        }}
      />
    </div>
  );
}

/** The grouped test list under one sample type. */
function TestTree({
  node,
  busy,
  onEditGroup,
  onDeleteGroup,
  onAddTest,
  onEditTest,
  onToggleTest,
  onDeleteTest,
  onReorder,
}: {
  node: SampleTypeNode;
  orgSlug: string;
  busy: boolean;
  onEditGroup: (group: LabTestGroup) => void;
  onDeleteGroup: (group: LabTestGroup) => void;
  onAddTest: (groupId: string | null, parentTestId: string | null) => void;
  onEditTest: (test: LabTest) => void;
  onToggleTest: (test: LabTest) => void;
  onDeleteTest: (test: LabTest) => void;
  onReorder: (orderedIds: string[]) => void;
}) {
  const ordered = [...node.tests].sort(
    (a, b) => a.position - b.position || a.name.localeCompare(b.name),
  );
  const roots = ordered.filter((t) => !t.parentTestId);
  const childrenOf = (id: string) => ordered.filter((t) => t.parentTestId === id);

  const move = (testId: string, direction: -1 | 1) => {
    const index = roots.findIndex((t) => t.id === testId);
    const target = index + direction;
    if (index === -1 || target < 0 || target >= roots.length) return;
    const next = [...roots];
    [next[index], next[target]] = [next[target], next[index]];
    // Children keep their own relative order by trailing their parent.
    const flattened = next.flatMap((t) => [t.id, ...childrenOf(t.id).map((c) => c.id)]);
    onReorder(flattened);
  };

  const sections: { group: LabTestGroup | null; tests: LabTest[] }[] = [
    ...node.groups
      .slice()
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
      .map((group) => ({ group, tests: roots.filter((t) => t.groupId === group.id) })),
    {
      group: null,
      tests: roots.filter((t) => !t.groupId || !node.groups.some((g) => g.id === t.groupId)),
    },
  ].filter((s) => s.group !== null || s.tests.length > 0);

  if (sections.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        No tests yet. A sample type with no tests produces an empty worksheet.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {sections.map(({ group, tests }) => (
        <div key={group?.id ?? "__ungrouped"} className="rounded-md border bg-background">
          <div className="flex items-center gap-2 px-3 py-2 border-b">
            <IconFolder className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="text-xs font-semibold">{group?.name ?? "Ungrouped"}</span>
            {group?.isPanel && (
              <Badge variant="secondary" className="text-[10px]">Panel</Badge>
            )}
            {group && !group.active && (
              <Badge variant="outline" className="text-[10px]">Hidden</Badge>
            )}
            <span className="text-[11px] text-muted-foreground">
              {tests.length} test{tests.length === 1 ? "" : "s"}
            </span>
            <div className="ml-auto flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-[11px] px-2"
                onClick={() => onAddTest(group?.id ?? null, null)}
              >
                Add test
              </Button>
              {group && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => onEditGroup(group)}
                  >
                    <IconPencil className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    disabled={busy}
                    onClick={() => onDeleteGroup(group)}
                  >
                    <IconTrash className="h-3 w-3" />
                  </Button>
                </>
              )}
            </div>
          </div>

          {tests.length === 0 ? (
            <p className="text-[11px] text-muted-foreground px-3 py-2">Nothing here yet.</p>
          ) : (
            <div className="divide-y">
              {tests.map((test, index) => (
                <div key={test.id}>
                  <TestRow
                    test={test}
                    canMoveUp={index > 0}
                    canMoveDown={index < tests.length - 1}
                    busy={busy}
                    onMove={move}
                    onEdit={onEditTest}
                    onToggle={onToggleTest}
                    onDelete={onDeleteTest}
                    onAddSubTest={() => onAddTest(test.groupId, test.id)}
                  />
                  {childrenOf(test.id).map((child) => (
                    <div key={child.id} className="pl-8 bg-muted/20 border-t">
                      <TestRow
                        test={child}
                        isChild
                        canMoveUp={false}
                        canMoveDown={false}
                        busy={busy}
                        onMove={move}
                        onEdit={onEditTest}
                        onToggle={onToggleTest}
                        onDelete={onDeleteTest}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function TestRow({
  test,
  isChild = false,
  canMoveUp,
  canMoveDown,
  busy,
  onMove,
  onEdit,
  onToggle,
  onDelete,
  onAddSubTest,
}: {
  test: LabTest;
  isChild?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  busy: boolean;
  onMove: (testId: string, direction: -1 | 1) => void;
  onEdit: (test: LabTest) => void;
  onToggle: (test: LabTest) => void;
  onDelete: (test: LabTest) => void;
  onAddSubTest?: () => void;
}) {
  const numeric = test.resultType === "INTEGER" || test.resultType === "DECIMAL";

  return (
    <div className={cn("flex items-start gap-2 px-3 py-2", !test.active && "opacity-55")}>
      {!isChild && (
        <div className="flex flex-col pt-0.5">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!canMoveUp || busy}
            onClick={() => onMove(test.id, -1)}
            aria-label="Move up"
          >
            <IconArrowUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground disabled:opacity-30"
            disabled={!canMoveDown || busy}
            onClick={() => onMove(test.id, 1)}
            aria-label="Move down"
          >
            <IconArrowDown className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{test.name}</span>
          {test.unit && (
            <span className="text-[11px] text-muted-foreground font-mono">{test.unit}</span>
          )}
          <code className="text-[10px] text-muted-foreground">{test.code}</code>
          {!test.isRoutine && (
            <Badge variant="outline" className="text-[10px]">On request</Badge>
          )}
          {test.formula && (
            <Badge variant="secondary" className="text-[10px] gap-1">
              <IconFunction className="h-2.5 w-2.5" />
              Calculated
            </Badge>
          )}
          {!test.active && <Badge variant="outline" className="text-[10px]">Retired</Badge>}
        </div>

        <p className="text-[11px] text-muted-foreground">
          {fieldTypeLabel(test.resultType)}
          {test.precision !== null && test.resultType === "DECIMAL"
            ? ` · ${test.precision} d.p.`
            : ""}
        </p>

        {numeric && test.referenceRanges.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {test.referenceRanges.map((range) => (
              <span
                key={range.id}
                className="text-[10px] rounded border px-1.5 py-0.5 text-muted-foreground"
              >
                <span className="font-medium">{describeRangePopulation(range)}</span>{" "}
                {formatRange(range, test.unit)}
                {(range.criticalLow !== undefined || range.criticalHigh !== undefined) && (
                  <span className="text-destructive ml-1">· critical set</span>
                )}
              </span>
            ))}
          </div>
        )}

        {numeric && test.referenceRanges.length === 0 && !test.formula && (
          <p className="text-[11px] text-amber-700 flex items-center gap-1">
            <IconAlertTriangle className="h-3 w-3" />
            No reference range — results will not be flagged.
          </p>
        )}

        {test.options.length > 0 && (
          <p className="text-[11px] text-muted-foreground">
            {test.options.length} expected value{test.options.length === 1 ? "" : "s"}
            {test.abnormalOptions.length
              ? ` · abnormal: ${test.abnormalOptions.join(", ")}`
              : " · none marked abnormal"}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {onAddSubTest && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 text-[11px] px-2"
            onClick={onAddSubTest}
            title="Add a sub-test, e.g. a sensitivity under a culture"
          >
            Sub-test
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onEdit(test)}>
          <IconPencil className="h-3 w-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          disabled={busy}
          onClick={() => onToggle(test)}
          title={test.active ? "Retire this test" : "Put it back in use"}
        >
          {test.active ? <IconEyeOff className="h-3 w-3" /> : <IconEye className="h-3 w-3" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-destructive"
          disabled={busy}
          onClick={() => onDelete(test)}
        >
          <IconTrash className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

// ── Sample type dialog ────────────────────────────────────────────────────────

type TypeDraft = {
  id?: string;
  name: string;
  abbreviation: string;
  description: string;
  workflowId: string | null;
};

function emptyTypeDraft(): TypeDraft {
  return { name: "", abbreviation: "", description: "", workflowId: null };
}

function toTypeDraft(type: LabSampleType): TypeDraft {
  return {
    id: type.id,
    name: type.name,
    abbreviation: type.abbreviation,
    description: type.description ?? "",
    workflowId: type.workflowId,
  };
}

function SampleTypeDialog({
  orgSlug,
  draft,
  workflows,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  draft: TypeDraft | null;
  workflows: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [local, setLocal] = React.useState<TypeDraft | null>(draft);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => setLocal(draft), [draft]);
  if (!local) return null;

  const save = async () => {
    setSaving(true);
    const payload = {
      orgSlug,
      name: local.name,
      abbreviation: local.abbreviation,
      description: local.description || null,
      workflowId: local.workflowId,
    };
    const result = local.id
      ? await updateSampleTypeAction(local.id, payload)
      : await createSampleTypeAction(payload);
    setSaving(false);

    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(local.id ? "Sample type updated." : `"${local.name}" added.`);
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{local.id ? "Edit sample type" : "New sample type"}</DialogTitle>
          <DialogDescription>
            The abbreviation goes into the lab ID, so it has to be unique in this laboratory.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="typeName">Name</Label>
            <Input
              id="typeName"
              value={local.name}
              onChange={(e) =>
                setLocal({
                  ...local,
                  name: e.target.value,
                  abbreviation:
                    local.id || local.abbreviation
                      ? local.abbreviation
                      : e.target.value.slice(0, 3).toUpperCase(),
                })
              }
              placeholder="Blood"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="abbrev">Abbreviation</Label>
            <Input
              id="abbrev"
              value={local.abbreviation}
              onChange={(e) =>
                setLocal({ ...local, abbreviation: e.target.value.toUpperCase() })
              }
              placeholder="BLD"
              className="font-mono max-w-[140px]"
              maxLength={10}
            />
            {local.id && (
              <p className="text-[11px] text-muted-foreground">
                Changing this affects new lab IDs only. The ones already issued keep the
                abbreviation they were issued with.
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="typeDesc">Description (optional)</Label>
            <Textarea
              id="typeDesc"
              rows={2}
              value={local.description}
              onChange={(e) => setLocal({ ...local, description: e.target.value })}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="typeWorkflow">Stage workflow</Label>
            <Select
              value={local.workflowId ?? "__default"}
              onValueChange={(v) => setLocal({ ...local, workflowId: v === "__default" ? null : v })}
            >
              <SelectTrigger id="typeWorkflow">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__default">
                  Default clinical workflow
                </SelectItem>
                {workflows.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              The stages a specimen of this type passes through — receipt, testing, reporting.
              Separate from its test list, which is below.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={save}
            disabled={saving || !local.name.trim() || !local.abbreviation.trim()}
          >
            {saving ? "Saving…" : local.id ? "Save changes" : "Add sample type"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Group dialog ──────────────────────────────────────────────────────────────

type GroupDraft = {
  id?: string;
  sampleTypeId: string;
  name: string;
  isPanel: boolean;
};

function emptyGroupDraft(sampleTypeId: string): GroupDraft {
  return { sampleTypeId, name: "", isPanel: false };
}

function toGroupDraft(group: LabTestGroup): GroupDraft {
  return {
    id: group.id,
    sampleTypeId: group.sampleTypeId,
    name: group.name,
    isPanel: group.isPanel,
  };
}

function GroupDialog({
  orgSlug,
  draft,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  draft: GroupDraft | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [local, setLocal] = React.useState<GroupDraft | null>(draft);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => setLocal(draft), [draft]);
  if (!local) return null;

  const save = async () => {
    setSaving(true);
    const result = local.id
      ? await updateTestGroupAction(local.id, {
          orgSlug,
          name: local.name,
          isPanel: local.isPanel,
        })
      : await createTestGroupAction({
          orgSlug,
          sampleTypeId: local.sampleTypeId,
          name: local.name,
          isPanel: local.isPanel,
        });
    setSaving(false);

    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(local.id ? "Group updated." : `"${local.name}" added.`);
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{local.id ? "Edit group" : "New group or panel"}</DialogTitle>
          <DialogDescription>
            A heading for related tests — Haematology, Chemistry, Culture.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="groupName">Name</Label>
            <Input
              id="groupName"
              value={local.name}
              onChange={(e) => setLocal({ ...local, name: e.target.value })}
              placeholder="Haematology"
            />
          </div>
          <div className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <Label htmlFor="isPanel" className="text-sm">Requestable as a panel</Label>
              <p className="text-[11px] text-muted-foreground max-w-sm">
                A ward asks for &ldquo;FBC&rdquo;, not for each analyte. Turn this on and the
                request form offers the group as one tick that selects every test in it.
              </p>
            </div>
            <Switch
              id="isPanel"
              checked={local.isPanel}
              onCheckedChange={(v) => setLocal({ ...local, isPanel: v })}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !local.name.trim()}>
            {saving ? "Saving…" : local.id ? "Save changes" : "Add group"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
