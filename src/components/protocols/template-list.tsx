"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconFlask,
  IconDots,
  IconTrash,
  IconPlayerPlay,
  IconPlus,
  IconUpload,
  IconPencil,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteProtocolTemplateAction } from "@/src/lib/actions/protocol-templates";
import type { ProtocolTemplate, User, ProtocolStep } from "@/src/types";
import { format } from "date-fns";
import { ImportDocumentDialog } from "./import-document-dialog";

type TemplateWithCreator = ProtocolTemplate & { creator: User | null };

function HeaderActions({ orgSlug, organizationId }: { orgSlug: string; organizationId: string }) {
  const router = useRouter();
  const [mounted, setMounted] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <>
      <Button variant="outline" size="sm" className="h-9 gap-2" onClick={() => setImportOpen(true)}>
        <IconUpload className="h-4 w-4" />
        Import from Document
      </Button>
      <Button size="sm" className="h-9 gap-2" asChild>
        <Link href={`/${orgSlug}/protocols/new/edit`}>
          <IconPlus className="h-4 w-4" />
          New Template
        </Link>
      </Button>
      <ImportDocumentDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        organizationId={organizationId}
        orgSlug={orgSlug}
        onCreated={() => router.refresh()}
      />
    </>,
    container,
  );
}

export function TemplateList({
  templates: initialTemplates,
  orgSlug,
  organizationId,
}: {
  templates: TemplateWithCreator[];
  orgSlug: string;
  organizationId: string;
}) {
  const [templates, setTemplates] = React.useState(initialTemplates);
  const [pendingDelete, setPendingDelete] = React.useState<TemplateWithCreator | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    const result = await deleteProtocolTemplateAction(pendingDelete.id, orgSlug);
    setDeleting(false);
    if (result.success) {
      setTemplates((prev) => prev.filter((t) => t.id !== pendingDelete.id));
      toast.success("Template deleted");
      setPendingDelete(null);
    } else {
      toast.error(result.error || "Failed to delete template");
    }
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions orgSlug={orgSlug} organizationId={organizationId} />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">
          Protocol Templates
        </h1>
        <p className="text-sm text-muted-foreground">
          Structured protocols with step-by-step execution tracking.
        </p>
      </div>

      {templates.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          No protocol templates yet. Create your first template or seed defaults.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((template) => {
            const steps = (template.steps as ProtocolStep[]) || [];
            return (
              <Card
                key={template.id}
                className="shadow-none border-muted/60 hover:bg-muted/30 transition-colors"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-md bg-muted text-muted-foreground">
                        <IconFlask className="h-5 w-5" />
                      </div>
                      <div className="space-y-1">
                        <CardTitle className="text-sm">
                          <Link
                            href={`/${orgSlug}/protocols/${template.id}`}
                            className="hover:underline underline-offset-2"
                          >
                            {template.name}
                          </Link>
                        </CardTitle>
                        <CardDescription className="text-xs">
                          {template.description}
                        </CardDescription>
                      </div>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                        >
                          <IconDots className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/${orgSlug}/protocols/${template.id}`}>
                            <IconPlayerPlay className="h-4 w-4 mr-2" />
                            Open
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href={`/${orgSlug}/protocols/${template.id}/edit`}>
                            <IconPencil className="h-4 w-4 mr-2" />
                            Edit
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive"
                          onClick={() => setPendingDelete(template)}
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
                    <div className="flex gap-2">
                      {template.category && (
                        <Badge variant="secondary" className="text-xs">
                          {template.category}
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {steps.length} steps
                      </Badge>
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {format(new Date(template.updatedAt), "PP")}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &quot;{pendingDelete?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the template and its steps. It can&apos;t be undone, and it isn&apos;t
              possible if the template has recorded executions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
