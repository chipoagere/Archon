"use client";

/**
 * The row of folders above a research's samples.
 *
 * A study handling blood, tissue and water is running three different things,
 * and one flat list hides that. This is the control that lets a technician who
 * only deals with blood see only blood — and, because a folder is also a
 * dataset filter, lets "send me the blood results" be one action rather than an
 * export followed by manual sifting.
 *
 * "Unfiled" is shown whenever anything is unfiled rather than only when folders
 * exist, because a laboratory adopting folders needs to see what is still to be
 * filed. Hiding it would make samples appear to vanish the moment the first
 * folder is created.
 */

import * as React from "react";
import {
  IconFolder,
  IconFolderOff,
  IconFolderPlus,
  IconLoader2,
  IconPencil,
  IconTrash,
  IconDots,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  createSampleFolderAction,
  updateSampleFolderAction,
  deleteSampleFolderAction,
} from "@/src/lib/actions/sample-folders";

export interface SampleFolderSummary {
  id: string;
  name: string;
  description: string | null;
  color: string;
  position: number;
  sampleCount: number;
}

/**
 * A short, deliberately muted set. These sit behind text at small sizes, so
 * saturated colours would fight the sample IDs rather than group them.
 */
const FOLDER_COLORS = [
  "#64748b", // slate
  "#dc2626", // blood
  "#ea580c", // tissue
  "#ca8a04", // urine
  "#16a34a", // plant / environmental
  "#0891b2", // water
  "#7c3aed", // culture
  "#db2777", // other
];

export type FolderSelection = "all" | "unfiled" | string;

export function SampleFolderRail({
  orgSlug,
  researchId,
  folders,
  unfiledCount,
  totalCount,
  selected,
  onSelect,
  canManage,
}: {
  orgSlug: string;
  researchId: string;
  folders: SampleFolderSummary[];
  unfiledCount: number;
  totalCount: number;
  selected: FolderSelection;
  onSelect: (selection: FolderSelection) => void;
  canManage: boolean;
}) {
  const [showCreate, setShowCreate] = React.useState(false);
  const [editing, setEditing] = React.useState<SampleFolderSummary | null>(null);

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [color, setColor] = React.useState(FOLDER_COLORS[0]);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const refresh = () => window.location.reload();

  const openCreate = () => {
    setName("");
    setDescription("");
    setColor(FOLDER_COLORS[0]);
    setShowCreate(true);
  };

  const openEdit = (folder: SampleFolderSummary) => {
    setName(folder.name);
    setDescription(folder.description ?? "");
    setColor(folder.color);
    setEditing(folder);
  };

  const handleCreate = async () => {
    setSaving(true);
    try {
      const res = await createSampleFolderAction(orgSlug, researchId, {
        name,
        description,
        color,
      });
      if (!res.success) toast.error(res.error);
      else {
        toast.success(`"${name.trim()}" created.`);
        setShowCreate(false);
        refresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const res = await updateSampleFolderAction(orgSlug, researchId, editing.id, {
        name,
        description,
        color,
      });
      if (!res.success) toast.error(res.error);
      else {
        toast.success("Folder updated.");
        setEditing(null);
        refresh();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (folder: SampleFolderSummary) => {
    // Said in specimen counts, because that is the part that matters and the
    // part somebody clicking quickly will not have thought about.
    const warning =
      folder.sampleCount > 0
        ? `Delete "${folder.name}"? Its ${folder.sampleCount} sample${
            folder.sampleCount === 1 ? "" : "s"
          } will be unfiled — none of them are deleted.`
        : `Delete "${folder.name}"?`;

    if (!window.confirm(warning)) return;

    setBusyId(folder.id);
    try {
      const res = await deleteSampleFolderAction(orgSlug, researchId, folder.id);
      if (!res.success) toast.error(res.error);
      else {
        toast.success(
          res.unfiled > 0
            ? `Folder deleted. ${res.unfiled} sample${res.unfiled === 1 ? "" : "s"} unfiled.`
            : "Folder deleted.",
        );
        if (selected === folder.id) onSelect("all");
        refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const dialogBody = (
    <div className="space-y-4 py-2">
      <div className="space-y-2">
        <Label htmlFor="folder-name">Name</Label>
        <Input
          id="folder-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Blood"
          maxLength={60}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="folder-desc">What goes in it? (optional)</Label>
        <Textarea
          id="folder-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="e.g. Whole blood in EDTA tubes, collected at enrolment."
        />
      </div>
      <div className="space-y-2">
        <Label>Colour</Label>
        <div className="flex flex-wrap gap-2">
          {FOLDER_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Use colour ${c}`}
              aria-pressed={color === c}
              className={`h-7 w-7 rounded-full border-2 transition-transform ${
                color === c ? "border-foreground scale-110" : "border-transparent"
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={selected === "all" ? "default" : "outline"}
          size="sm"
          className="h-8"
          onClick={() => onSelect("all")}
        >
          All samples ({totalCount})
        </Button>

        {folders.map((folder) => {
          const active = selected === folder.id;
          const busy = busyId === folder.id;

          return (
            <div key={folder.id} className="flex items-center">
              <Button
                variant={active ? "default" : "outline"}
                size="sm"
                className={`h-8 gap-2 ${canManage ? "rounded-r-none border-r-0" : ""}`}
                onClick={() => onSelect(folder.id)}
                title={folder.description ?? undefined}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: folder.color }}
                />
                {folder.name} ({folder.sampleCount})
              </Button>

              {canManage && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={active ? "default" : "outline"}
                      size="sm"
                      className="h-8 w-7 rounded-l-none px-0"
                      disabled={busy}
                      aria-label={`Manage the ${folder.name} folder`}
                    >
                      {busy ? (
                        <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <IconDots className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => openEdit(folder)}>
                      <IconPencil className="h-4 w-4 mr-2" />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={() => handleDelete(folder)}
                    >
                      <IconTrash className="h-4 w-4 mr-2" />
                      Delete folder
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          );
        })}

        {unfiledCount > 0 && (
          <Button
            variant={selected === "unfiled" ? "default" : "outline"}
            size="sm"
            className="h-8 gap-2 text-muted-foreground"
            onClick={() => onSelect("unfiled")}
          >
            <IconFolderOff className="h-3.5 w-3.5" />
            Unfiled ({unfiledCount})
          </Button>
        )}

        {canManage && (
          <Button variant="ghost" size="sm" className="h-8 gap-1.5" onClick={openCreate}>
            <IconFolderPlus className="h-4 w-4" />
            New folder
          </Button>
        )}
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New sample folder</DialogTitle>
            <DialogDescription>
              Group this research&apos;s samples by what they are — blood, tissue, water. A folder
              is also a dataset filter, so &ldquo;the blood results&rdquo; becomes something you can
              export in one step.
            </DialogDescription>
          </DialogHeader>
          {dialogBody}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={saving || !name.trim()}>
              {saving ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <IconFolder className="h-4 w-4 mr-1" />
                  Create folder
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit folder</DialogTitle>
            <DialogDescription>
              Renaming a folder does not move any samples — they stay where they are.
            </DialogDescription>
          </DialogHeader>
          {dialogBody}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={saving || !name.trim()}>
              {saving ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
