"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconSearch,
  IconBook,
  IconDots,
  IconTrash,
  IconCopy,
  IconPlus,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  createTemplateAction,
  useTemplateAction,
  deleteTemplateAction,
} from "@/src/lib/actions/notebook-templates";
import type { Notebook, Project, User } from "@/src/types";

type TemplateWithDetails = Notebook & { creator: User | null; project: Project };

function HeaderActions({
  projects,
  orgSlug,
  onCreated,
}: {
  projects: Project[];
  orgSlug: string;
  onCreated: (t: TemplateWithDetails) => void;
}) {
  const [mounted, setMounted] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [projectId, setProjectId] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  const handleCreate = async () => {
    if (!title.trim() || !projectId) {
      toast.error("Title and project are required");
      return;
    }
    setLoading(true);
    const result = await createTemplateAction({ title, projectId, orgSlug });
    setLoading(false);
    if (result.success && result.data) {
      const proj = projects.find((p) => p.id === projectId)!;
      onCreated({ ...result.data, creator: null, project: proj });
      toast.success("Template created");
      setOpen(false);
      setTitle("");
      setProjectId("");
    } else {
      toast.error(result.error ?? "Failed to create template");
    }
  };

  return createPortal(
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <IconPlus className="h-4 w-4 mr-1" />
        Create Template
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Template</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Title</Label>
              <Input
                placeholder="Template title..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select project" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={loading}>
              {loading ? "Creating..." : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>,
    container,
  );
}

export function TemplatesView({
  templates: initialTemplates,
  projects,
  orgSlug,
}: {
  templates: TemplateWithDetails[];
  projects: Project[];
  orgSlug: string;
}) {
  const [templates, setTemplates] = React.useState(initialTemplates);
  const [search, setSearch] = React.useState("");
  const [deleteId, setDeleteId] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    if (!search) return templates;
    const lower = search.toLowerCase();
    return templates.filter(
      (t) =>
        t.title.toLowerCase().includes(lower) ||
        t.project?.name.toLowerCase().includes(lower),
    );
  }, [templates, search]);

  const handleUse = async (id: string) => {
    const result = await useTemplateAction(id, orgSlug);
    if (result.success) {
      toast.success("Notebook created from template");
    } else {
      toast.error(result.error ?? "Failed to use template");
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const result = await deleteTemplateAction(deleteId, orgSlug);
    if (result.success) {
      setTemplates((prev) => prev.filter((t) => t.id !== deleteId));
      toast.success("Template deleted");
    } else {
      toast.error(result.error ?? "Failed to delete template");
    }
    setDeleteId(null);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions
        projects={projects}
        orgSlug={orgSlug}
        onCreated={(t) => setTemplates((prev) => [t, ...prev])}
      />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Notebook Templates</h1>
        <p className="text-sm text-muted-foreground">
          Reusable templates for notebook entries.
        </p>
      </div>

      <div className="relative w-full sm:w-64">
        <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search templates..."
          className="pl-9 h-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          {templates.length === 0
            ? "No templates yet. Save a notebook entry as a template to get started."
            : "No templates match your search."}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((t) => (
            <Card
              key={t.id}
              className="shadow-none border-muted/60 hover:bg-muted/30 transition-colors"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-md bg-muted text-muted-foreground">
                      <IconBook className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <CardTitle className="text-sm">{t.title}</CardTitle>
                      <CardDescription className="text-xs">
                        {t.project?.name}
                      </CardDescription>
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <IconDots className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleUse(t.id)}>
                        <IconCopy className="h-4 w-4 mr-2" />
                        Use Template
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => setDeleteId(t.id)}
                      >
                        <IconTrash className="h-4 w-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between">
                  <div className="flex gap-2 flex-wrap">
                    {(t.tags as string[])?.slice(0, 3).map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {format(new Date(t.createdAt), "PP")}
                  </span>
                </div>
                {t.creator && (
                  <p className="text-[11px] text-muted-foreground mt-2">
                    by {t.creator.name}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Template?</AlertDialogTitle>
            <AlertDialogDescription>
              This template will be permanently deleted. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
