"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  IconSearch,
  IconLoader2,
  IconChevronRight,
  IconMapPin,
  IconGridDots,
  IconTemperature,
  IconX,
  IconSettings,
} from "@tabler/icons-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/src/lib/utils";
import {
  findSpecimenAction,
  getBoxMapAction,
  setBoxLayoutAction,
  type SpecimenHit,
  type BoxMap,
} from "@/src/lib/actions/specimen-map";

/**
 * Finding and mapping specimens.
 *
 * The search answers with the whole path — Building → Room → Freezer → Rack →
 * Box → A4 — because someone standing in a corridor needs to know which door
 * to open, not the name of a box. Clicking a result draws the box as its real
 * grid with the vial highlighted, so the last step is looking rather than
 * counting.
 */
export function SpecimenFinder({ orgSlug }: { orgSlug: string }) {
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SpecimenHit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [searched, setSearched] = React.useState(false);
  const [mapFor, setMapFor] = React.useState<{ unitId: string; highlight?: string } | null>(null);

  // Debounced so typing a sample ID does not issue a query per keystroke.
  React.useEffect(() => {
    const term = query.trim();
    if (term.length < 1) {
      setHits([]);
      setSearched(false);
      return;
    }

    let cancelled = false;
    setSearching(true);

    const timer = setTimeout(() => {
      void findSpecimenAction(orgSlug, term).then((result) => {
        if (cancelled) return;
        if ("data" in result && result.data) setHits(result.data);
        setSearching(false);
        setSearched(true);
      });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, orgSlug]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Where is… type a sample ID or a position"
          className="pl-9 pr-9 h-11"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <IconX className="h-4 w-4" />
          </button>
        )}
      </div>

      {searching && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
          <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
          Searching…
        </div>
      )}

      {searched && !searching && hits.length === 0 && (
        <p className="text-sm text-muted-foreground px-1 py-3">
          Nothing stored matches “{query.trim()}”.
        </p>
      )}

      {hits.length > 0 && (
        <div className="rounded-lg border divide-y">
          {hits.map((hit) => (
            <button
              key={hit.locationId}
              type="button"
              onClick={() => setMapFor({ unitId: hit.unitId, highlight: hit.position ?? undefined })}
              className="w-full text-left px-3 py-3 hover:bg-muted/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{hit.externalId}</span>
                    {hit.position && (
                      <Badge className="text-[10px] font-mono">{hit.position}</Badge>
                    )}
                    {hit.temperature && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <IconTemperature className="h-3 w-3" />
                        {hit.temperature}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center flex-wrap gap-1 mt-1.5 text-xs text-muted-foreground">
                    <IconMapPin className="h-3 w-3 shrink-0" />
                    {hit.path.map((segment, i) => (
                      <React.Fragment key={segment.id}>
                        {i > 0 && <IconChevronRight className="h-3 w-3 shrink-0 opacity-50" />}
                        <span className={cn(i === hit.path.length - 1 && "text-foreground font-medium")}>
                          {segment.name}
                        </span>
                      </React.Fragment>
                    ))}
                  </div>

                  <div className="text-[11px] text-muted-foreground mt-1">
                    Stored {format(new Date(hit.storedAt), "d MMM yyyy")}
                    {hit.storedByName ? ` by ${hit.storedByName}` : ""}
                  </div>
                </div>

                <IconGridDots className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
              </div>
            </button>
          ))}
        </div>
      )}

      <BoxMapDialog
        orgSlug={orgSlug}
        target={mapFor}
        onClose={() => setMapFor(null)}
      />
    </div>
  );
}

/** Column letters A, B, C… — 26 is the practical ceiling for a box. */
function columnLabel(index: number): string {
  return String.fromCharCode(65 + index);
}

export function BoxMapDialog({
  orgSlug,
  target,
  onClose,
}: {
  orgSlug: string;
  target: { unitId: string; highlight?: string } | null;
  onClose: () => void;
}) {
  const [map, setMap] = React.useState<BoxMap | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [layoutOpen, setLayoutOpen] = React.useState(false);

  const load = React.useCallback(async () => {
    if (!target) return;
    setLoading(true);
    setError(null);
    const result = await getBoxMapAction(orgSlug, target.unitId);
    if ("error" in result) setError(result.error ?? "Could not load the map");
    else setMap(result.data);
    setLoading(false);
  }, [orgSlug, target]);

  React.useEffect(() => {
    if (target) void load();
    else setMap(null);
  }, [target, load]);

  const byPosition = React.useMemo(() => {
    const m = new Map<string, BoxMap["occupied"][number]>();
    for (const o of map?.occupied ?? []) m.set(o.position.toUpperCase(), o);
    return m;
  }, [map]);

  const highlight = target?.highlight?.toUpperCase();

  return (
    <>
      <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-3xl w-[calc(100vw-3rem)] max-h-[88vh] overflow-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <IconGridDots className="h-5 w-5" />
              {map?.unitName ?? "Storage map"}
            </DialogTitle>
            <DialogDescription>
              {map && (
                <span className="flex items-center flex-wrap gap-1">
                  {map.path.map((segment, i) => (
                    <React.Fragment key={segment.id}>
                      {i > 0 && <IconChevronRight className="h-3 w-3 opacity-50" />}
                      <span>{segment.name}</span>
                    </React.Fragment>
                  ))}
                  {map.temperature && <span className="ml-2">· {map.temperature}</span>}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex justify-center py-16">
              <IconLoader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : error ? (
            <p className="text-sm text-destructive py-8 text-center">{error}</p>
          ) : map ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs text-muted-foreground">
                  {map.occupied.length} of {map.rows * map.columns} positions filled
                  {map.unpositioned.length > 0 &&
                    ` · ${map.unpositioned.length} stored without a position`}
                </div>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setLayoutOpen(true)}>
                  <IconSettings className="h-3.5 w-3.5 mr-1.5" />
                  {map.rows} × {map.columns}
                </Button>
              </div>

              <div className="overflow-auto">
                <table className="border-separate border-spacing-1">
                  <thead>
                    <tr>
                      <th className="w-7" />
                      {Array.from({ length: map.columns }).map((_, c) => (
                        <th
                          key={c}
                          className="w-9 text-[10px] font-medium text-muted-foreground"
                        >
                          {c + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: map.rows }).map((_, r) => (
                      <tr key={r}>
                        <td className="text-[10px] font-medium text-muted-foreground text-right pr-1">
                          {columnLabel(r)}
                        </td>
                        {Array.from({ length: map.columns }).map((_, c) => {
                          const position = `${columnLabel(r)}${c + 1}`;
                          const occupant = byPosition.get(position);
                          const isHighlight = highlight === position;

                          return (
                            <td key={c}>
                              <div
                                title={
                                  occupant
                                    ? `${position} — ${occupant.externalId}`
                                    : `${position} — empty`
                                }
                                className={cn(
                                  "h-9 w-9 rounded border text-[9px] flex items-center justify-center overflow-hidden transition-colors",
                                  isHighlight
                                    ? "bg-primary text-primary-foreground border-primary ring-2 ring-primary ring-offset-1"
                                    : occupant
                                      ? "bg-muted border-border font-medium"
                                      : "bg-background border-dashed text-muted-foreground/40",
                                )}
                              >
                                {occupant ? (
                                  <span className="truncate px-0.5">
                                    {occupant.externalId.slice(-4)}
                                  </span>
                                ) : (
                                  position
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {map.unpositioned.length > 0 && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      In this unit, no position recorded
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {map.unpositioned.map((u) => (
                        <Badge key={u.locationId} variant="outline" className="text-[10px]">
                          {u.externalId}
                        </Badge>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      These are somewhere in {map.unitName} but nobody recorded where.
                      Give each a position so it can be found.
                    </p>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {map && (
        <LayoutDialog
          open={layoutOpen}
          onOpenChange={setLayoutOpen}
          orgSlug={orgSlug}
          unitId={map.unitId}
          unitName={map.unitName}
          rows={map.rows}
          columns={map.columns}
          onSaved={() => {
            setLayoutOpen(false);
            void load();
          }}
        />
      )}
    </>
  );
}

function LayoutDialog({
  open,
  onOpenChange,
  orgSlug,
  unitId,
  unitName,
  rows,
  columns,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  unitId: string;
  unitName: string;
  rows: number;
  columns: number;
  onSaved: () => void;
}) {
  const [r, setR] = React.useState(rows);
  const [c, setC] = React.useState(columns);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setR(rows);
      setC(columns);
    }
  }, [open, rows, columns]);

  const save = async () => {
    setSaving(true);
    const result = await setBoxLayoutAction(orgSlug, unitId, r, c);
    setSaving(false);
    if ("error" in result) {
      toast.error(result.error ?? "Could not save the layout");
      return;
    }
    toast.success(`${unitName} set to ${result.data.rows} × ${result.data.columns}`);
    onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Layout of {unitName}</DialogTitle>
          <DialogDescription>
            Match the physical box so its A1 is the A1 you are looking at.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="boxRows" className="text-xs">Rows</Label>
            <Input
              id="boxRows"
              type="number"
              min={1}
              max={26}
              value={r}
              onChange={(e) => setR(Math.min(26, Math.max(1, Number(e.target.value) || 1)))}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="boxCols" className="text-xs">Columns</Label>
            <Input
              id="boxCols"
              type="number"
              min={1}
              max={26}
              value={c}
              onChange={(e) => setC(Math.min(26, Math.max(1, Number(e.target.value) || 1)))}
              className="h-9"
            />
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          A standard cryovial box is 9 × 9. Capacity becomes {r * c} positions.
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save layout
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
