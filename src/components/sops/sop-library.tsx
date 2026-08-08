"use client";

import * as React from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  IconBook2,
  IconSearch,
  IconFileText,
  IconDots,
  IconTrash,
  IconDownload,
  IconEye,
  IconList,
  IconChevronDown,
  IconChevronUp,
  IconCheck,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { deleteSopAction } from "@/src/lib/actions/sops";
import { UploadSopDialog } from "./upload-sop-dialog";
import { DocumentViewer } from "@/src/components/shared/document-viewer";
import type { Sop, User, SopStep } from "@/src/types";
import { format } from "date-fns";

type SopWithCreator = Sop & { creator: User | null };

function HeaderActions({
  organizationId,
  orgSlug,
}: {
  organizationId: string;
  orgSlug: string;
}) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <UploadSopDialog organizationId={organizationId} orgSlug={orgSlug} />,
    container,
  );
}

export function SopLibrary({
  sops: initialSops,
  organizationId,
  orgSlug,
}: {
  sops: SopWithCreator[];
  organizationId: string;
  orgSlug: string;
}) {
  const [sops, setSops] = React.useState(initialSops);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all");
  const [expandedSop, setExpandedSop] = React.useState<string | null>(null);
  const [viewerDoc, setViewerDoc] = React.useState<{ fileUrl: string; fileName: string; mimeType?: string } | null>(null);

  const categories = React.useMemo(() => {
    const cats = new Set<string>();
    sops.forEach((s) => {
      if (s.category) cats.add(s.category);
    });
    return Array.from(cats);
  }, [sops]);

  const filtered = React.useMemo(() => {
    let result = sops;
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      result = result.filter(
        (s) =>
          s.title.toLowerCase().includes(lower) ||
          s.category?.toLowerCase().includes(lower) ||
          s.description?.toLowerCase().includes(lower),
      );
    }
    if (categoryFilter !== "all") {
      result = result.filter((s) => s.category === categoryFilter);
    }
    return result;
  }, [sops, searchTerm, categoryFilter]);

  const handleDelete = async (id: string) => {
    const result = await deleteSopAction(id, orgSlug);
    if (result.success) {
      setSops(sops.filter((s) => s.id !== id));
      toast.success("SOP deleted");
    } else {
      toast.error("Failed to delete SOP");
    }
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions organizationId={organizationId} orgSlug={orgSlug} />
      {viewerDoc && (
        <DocumentViewer
          open={!!viewerDoc}
          onOpenChange={(o) => { if (!o) setViewerDoc(null); }}
          fileUrl={viewerDoc.fileUrl}
          fileName={viewerDoc.fileName}
          mimeType={viewerDoc.mimeType}
        />
      )}

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">SOP Library</h1>
        <p className="text-sm text-muted-foreground">
          Standard Operating Procedures for your organization.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative w-full sm:w-64">
          <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search SOPs..."
            className="pl-9 h-9"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={categoryFilter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setCategoryFilter("all")}
          >
            All
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat}
              variant={categoryFilter === cat ? "default" : "outline"}
              size="sm"
              onClick={() => setCategoryFilter(cat)}
            >
              {cat}
            </Button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          {sops.length === 0
            ? "No SOPs yet. Create your first step-by-step SOP or upload a document."
            : "No SOPs match your search."}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <Card
              key={s.id}
              className="shadow-none border-muted/60 hover:bg-muted/30 transition-colors"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-md bg-muted text-muted-foreground">
                      <IconFileText className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <CardTitle className="text-sm">
                        <Link
                          href={`/${orgSlug}/sops/${s.id}`}
                          className="hover:underline underline-offset-2"
                        >
                          {s.title}
                        </Link>
                      </CardTitle>
                      <CardDescription className="text-xs">
                        {s.description}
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
                      <DropdownMenuItem asChild>
                        <Link href={`/${orgSlug}/sops/${s.id}`}>
                          <IconBook2 className="h-4 w-4 mr-2" />
                          Open and read
                        </Link>
                      </DropdownMenuItem>
                      {s.fileUrl && (
                        <>
                          <DropdownMenuItem onClick={() => setViewerDoc({ fileUrl: s.fileUrl!, fileName: s.fileName ?? s.title, mimeType: s.fileMimeType ?? undefined })}>
                            <IconEye className="h-4 w-4 mr-2" />
                            Quick preview
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <a href={s.fileUrl} download={s.fileName ?? s.title}>
                              <IconDownload className="h-4 w-4 mr-2" />
                              Download
                            </a>
                          </DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => handleDelete(s.id)}
                      >
                        <IconTrash className="h-4 w-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex gap-2 flex-wrap">
                    {s.category && (
                      <Badge variant="secondary" className="text-xs">{s.category}</Badge>
                    )}
                    {s.version && (
                      <Badge variant="outline" className="text-xs">{s.version}</Badge>
                    )}
                    {s.sopType === "steps" ? (
                      <Badge variant="outline" className="text-xs gap-1">
                        <IconList className="h-2.5 w-2.5" />
                        {(s.steps as SopStep[])?.length ?? 0} steps
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs gap-1">
                        <IconFileText className="h-2.5 w-2.5" />
                        File
                      </Badge>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground">
                    {format(new Date(s.updatedAt), "PP")}
                  </span>
                </div>

                {/* Expandable step preview for step-type SOPs */}
                {s.sopType === "steps" && (s.steps as SopStep[])?.length > 0 && (
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-1 text-xs text-muted-foreground w-full justify-start"
                      onClick={() => setExpandedSop(expandedSop === s.id ? null : s.id)}
                    >
                      {expandedSop === s.id ? (
                        <><IconChevronUp className="h-3 w-3 mr-1" />Hide steps</>
                      ) : (
                        <><IconChevronDown className="h-3 w-3 mr-1" />View steps</>
                      )}
                    </Button>
                    {expandedSop === s.id && (
                      <ol className="mt-2 space-y-1.5">
                        {(s.steps as SopStep[]).map((step) => (
                          <li key={step.id} className="flex items-start gap-2 text-xs">
                            <span className="flex-shrink-0 w-5 h-5 rounded-full bg-muted flex items-center justify-center text-[10px] font-mono">
                              {step.order}
                            </span>
                            <div>
                              <p className="font-medium">{step.title}</p>
                              {step.instructions && (
                                <p className="text-muted-foreground text-[11px] mt-0.5">{step.instructions}</p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

