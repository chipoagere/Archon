"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconBuildingWarehouse,
  IconDoor,
  IconSnowflake,
  IconArchive,
  IconLayoutRows,
  IconGridDots,
  IconBox,
  IconPlus,
  IconChevronRight,
  IconChevronDown,
  IconTrash,
  IconFlask,
  IconPackage,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SpecimenFinder } from "./specimen-finder";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { toast } from "sonner";
import { format } from "date-fns";
import { CreateStorageUnitDialog } from "./create-storage-unit-dialog";
import { StoreSpecimenDialog } from "./store-specimen-dialog";
import { removeSpecimenAction } from "@/src/lib/actions/specimen-archive";

// ─── Types ────────────────────────────────────────────────────────────────────

type StorageUnitType =
  | "BUILDING"
  | "ROOM"
  | "CABINET"
  | "FRIDGE"
  | "FREEZER"
  | "SHELF"
  | "RACK"
  | "BOX";

type SpecimenLocation = {
  id: string;
  sampleId: string;
  position: string | null;
  notes: string | null;
  storedAt: Date;
  sample: {
    id: string;
    externalId?: string | null;
    workflow?: { name: string } | null;
  } | null;
  storer: { id: string; name: string } | null;
};

export type StorageUnitTree = {
  id: string;
  name: string;
  type: StorageUnitType;
  location: string | null;
  description: string | null;
  capacity: number | null;
  temperature: string | null;
  parentId: string | null;
  specimenLocations: SpecimenLocation[];
  childUnits: StorageUnitTree[];
};

// ─── Icon map ─────────────────────────────────────────────────────────────────

const TYPE_ICONS: Record<StorageUnitType, React.ElementType> = {
  BUILDING: IconBuildingWarehouse,
  ROOM: IconDoor,
  FRIDGE: IconSnowflake,
  FREEZER: IconSnowflake,
  CABINET: IconArchive,
  SHELF: IconLayoutRows,
  RACK: IconGridDots,
  BOX: IconBox,
};

// ─── Helper: flatten tree for parent select ───────────────────────────────────

function flattenTree(
  units: StorageUnitTree[],
): { id: string; name: string; type: StorageUnitType }[] {
  const result: { id: string; name: string; type: StorageUnitType }[] = [];
  function walk(unit: StorageUnitTree) {
    result.push({ id: unit.id, name: unit.name, type: unit.type });
    unit.childUnits.forEach(walk);
  }
  units.forEach(walk);
  return result;
}

// ─── Helper: count all specimens recursively ──────────────────────────────────

function countSpecimens(unit: StorageUnitTree): number {
  return (
    unit.specimenLocations.length +
    unit.childUnits.reduce((sum, c) => sum + countSpecimens(c), 0)
  );
}

// ─── Tree Node ────────────────────────────────────────────────────────────────

function TreeNode({
  unit,
  depth,
  selectedId,
  onSelect,
}: {
  unit: StorageUnitTree;
  depth: number;
  selectedId: string | null;
  onSelect: (unit: StorageUnitTree) => void;
}) {
  const [expanded, setExpanded] = React.useState(depth === 0);
  const Icon = TYPE_ICONS[unit.type];
  const hasChildren = unit.childUnits.length > 0;
  const specimenCount = countSpecimens(unit);
  const isSelected = selectedId === unit.id;

  return (
    <div>
      <div
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md cursor-pointer group transition-colors ${
          isSelected
            ? "bg-primary/10 text-primary"
            : "hover:bg-muted/50 text-foreground"
        }`}
        style={{ paddingLeft: `${8 + depth * 16}px` }}
        onClick={() => onSelect(unit)}
      >
        {hasChildren ? (
          <button
            type="button"
            className="p-0.5 text-muted-foreground hover:text-foreground shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
          >
            {expanded ? (
              <IconChevronDown className="h-3.5 w-3.5" />
            ) : (
              <IconChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}

        <Icon className="h-4 w-4 shrink-0 opacity-70" />

        <span className="text-sm font-medium truncate flex-1">{unit.name}</span>

        {specimenCount > 0 && (
          <Badge
            variant="secondary"
            className="text-[10px] px-1.5 py-0 h-4 shrink-0"
          >
            {specimenCount}
          </Badge>
        )}
      </div>

      {expanded && hasChildren && (
        <div>
          {unit.childUnits.map((child) => (
            <TreeNode
              key={child.id}
              unit={child}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Header portal ────────────────────────────────────────────────────────────

function HeaderPortal({
  orgSlug,
  allUnits,
  onSuccess,
}: {
  orgSlug: string;
  allUnits: { id: string; name: string; type: StorageUnitType }[];
  onSuccess: () => void;
}) {
  const [mounted, setMounted] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <IconPlus className="h-4 w-4 mr-1" />
        Add Unit
      </Button>
      <CreateStorageUnitDialog
        open={open}
        onOpenChange={setOpen}
        orgSlug={orgSlug}
        allUnits={allUnits}
        onSuccess={() => {
          onSuccess();
          setOpen(false);
        }}
      />
    </>,
    container,
  );
}

// ─── Main view ────────────────────────────────────────────────────────────────

export function SpecimenArchiveView({
  units: initialUnits,
  orgSlug,
  orgId,
}: {
  units: StorageUnitTree[];
  orgSlug: string;
  orgId: string;
}) {
  const [units, setUnits] = React.useState(initialUnits);
  const [selectedUnit, setSelectedUnit] = React.useState<StorageUnitTree | null>(null);
  const [storeOpen, setStoreOpen] = React.useState(false);
  const [removeId, setRemoveId] = React.useState<string | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);

  const allUnits = React.useMemo(() => flattenTree(units), [units]);

  // Refresh: re-read from router
  const handleSuccess = () => {
    setRefreshKey((k) => k + 1);
    // Trigger a router refresh — next.js revalidation will re-render server data
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const handleRemoveSpecimen = async () => {
    if (!removeId) return;
    const result = await removeSpecimenAction(removeId, orgSlug);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Specimen removed");
      setRemoveId(null);
      handleSuccess();
    }
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5 animate-fade-up">
      <HeaderPortal orgSlug={orgSlug} allUnits={allUnits} onSuccess={handleSuccess} />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Specimen Archive</h1>
        <p className="text-sm text-muted-foreground">
          Where every specimen physically is. Search for one to get the full path and
          see its box drawn out.
        </p>
      </div>

      {/* Search sits above the hierarchy because "where is this vial" is the
          question people actually arrive with; browsing the tree is the
          fallback, not the primary route. */}
      <SpecimenFinder orgSlug={orgSlug} />

      <div className="flex gap-4 flex-1 min-h-0">
        {/* Left: Tree */}
        <div className="w-1/3 border border-border rounded-lg bg-background flex flex-col overflow-hidden">
          <div className="px-3 py-2.5 border-b border-border">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              Storage Units
            </p>
          </div>
          <div className="overflow-y-auto flex-1 p-2">
            {units.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No storage units yet.
                <br />
                Click &ldquo;Add Unit&rdquo; to create one.
              </div>
            ) : (
              units.map((unit) => (
                <TreeNode
                  key={unit.id}
                  unit={unit}
                  depth={0}
                  selectedId={selectedUnit?.id ?? null}
                  onSelect={setSelectedUnit}
                />
              ))
            )}
          </div>
        </div>

        {/* Right: Detail */}
        <div className="flex-1 border border-border rounded-lg bg-background flex flex-col overflow-hidden">
          {selectedUnit ? (
            <>
              {/* Unit header */}
              <div className="px-5 py-4 border-b border-border flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    {React.createElement(TYPE_ICONS[selectedUnit.type], {
                      className: "h-5 w-5 text-muted-foreground",
                    })}
                    <h2 className="text-lg font-semibold">{selectedUnit.name}</h2>
                    <Badge variant="secondary" className="text-xs">
                      {selectedUnit.type}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3 text-sm text-muted-foreground">
                    {selectedUnit.location && <span>{selectedUnit.location}</span>}
                    {selectedUnit.temperature && (
                      <span>· {selectedUnit.temperature}</span>
                    )}
                    {selectedUnit.capacity && (
                      <span>
                        · {selectedUnit.specimenLocations.length}/{selectedUnit.capacity} used
                      </span>
                    )}
                  </div>
                  {selectedUnit.description && (
                    <p className="text-sm text-muted-foreground mt-1">
                      {selectedUnit.description}
                    </p>
                  )}
                </div>

                <Button size="sm" onClick={() => setStoreOpen(true)}>
                  <IconFlask className="h-4 w-4 mr-1" />
                  Store Specimen
                </Button>
              </div>

              <div className="overflow-y-auto flex-1 p-4 space-y-6">
                {/* Sub-units */}
                {selectedUnit.childUnits.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                      Sub-Units ({selectedUnit.childUnits.length})
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {selectedUnit.childUnits.map((child) => {
                        const ChildIcon = TYPE_ICONS[child.type];
                        const count = countSpecimens(child);
                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => setSelectedUnit(child)}
                            className="flex items-center gap-2 p-3 rounded-lg border border-border hover:border-primary/50 hover:bg-muted/30 transition-colors text-left"
                          >
                            <ChildIcon className="h-4 w-4 text-muted-foreground shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{child.name}</p>
                              <p className="text-xs text-muted-foreground">
                                {child.type} · {count} specimen{count !== 1 ? "s" : ""}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Specimens table */}
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                    Specimens ({selectedUnit.specimenLocations.length})
                  </p>

                  {selectedUnit.specimenLocations.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground text-sm border border-dashed border-border rounded-lg">
                      <IconPackage className="h-8 w-8 mx-auto mb-2 opacity-30" />
                      No specimens stored in this unit.
                    </div>
                  ) : (
                    <div className="rounded-md border border-border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Sample ID</TableHead>
                            <TableHead>Project</TableHead>
                            <TableHead>Position</TableHead>
                            <TableHead>Stored By</TableHead>
                            <TableHead>Stored Date</TableHead>
                            <TableHead className="w-12" />
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {selectedUnit.specimenLocations.map((loc) => (
                            <TableRow key={loc.id} className="hover:bg-muted/20">
                              <TableCell className="font-mono text-sm">
                                {loc.sample?.externalId ?? loc.sampleId}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {loc.sample?.workflow?.name ?? "—"}
                              </TableCell>
                              <TableCell className="text-sm">
                                {loc.position ?? "—"}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {loc.storer?.name ?? "—"}
                              </TableCell>
                              <TableCell className="text-sm text-muted-foreground">
                                {format(new Date(loc.storedAt), "PP")}
                              </TableCell>
                              <TableCell>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={() => setRemoveId(loc.id)}
                                >
                                  <IconTrash className="h-3.5 w-3.5" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-muted-foreground">
              <IconBuildingWarehouse className="h-12 w-12 mb-3 opacity-20" />
              <p className="font-medium text-foreground mb-1">No unit selected</p>
              <p className="text-sm">
                Select a storage unit from the tree to view its contents.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Store specimen dialog */}
      {selectedUnit && (
        <StoreSpecimenDialog
          open={storeOpen}
          onOpenChange={setStoreOpen}
          storageUnitId={selectedUnit.id}
          orgSlug={orgSlug}
          onSuccess={handleSuccess}
        />
      )}

      {/* Remove confirmation */}
      <AlertDialog open={!!removeId} onOpenChange={(o) => !o && setRemoveId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Specimen?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the specimen as removed from this storage unit. The
              sample record will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveSpecimen}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
