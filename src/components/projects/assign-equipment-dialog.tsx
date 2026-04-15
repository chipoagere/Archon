"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { IconCheck, IconChevronDown, IconTool } from "@tabler/icons-react";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import { assignEquipmentAction, getProjectResourcesAction } from "@/src/lib/actions/project-inventory";
import type { Equipment } from "@/src/types";

interface AssignEquipmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  orgSlug: string;
  orgId: string;
  onSuccess?: () => void;
  availableEquipment?: Equipment[];
}

export function AssignEquipmentDialog({
  open,
  onOpenChange,
  projectId,
  orgSlug,
  orgId,
  onSuccess,
  availableEquipment: initialEquipment,
}: AssignEquipmentDialogProps) {
  const [equipmentList, setEquipmentList] = React.useState<Equipment[]>(initialEquipment ?? []);
  const [loadingItems, setLoadingItems] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState("");
  const [comboOpen, setComboOpen] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const selectedEquipment = equipmentList.find((e) => e.id === selectedId);

  React.useEffect(() => {
    if (!open) return;
    setSelectedId("");
    setNotes("");

    if (!initialEquipment) {
      setLoadingItems(true);
      getProjectResourcesAction(projectId, orgId).then((res) => {
        if (res.success && res.data) {
          setEquipmentList(res.data.availableEquipment.filter((e) => e.status === "OPERATIONAL"));
        }
        setLoadingItems(false);
      });
    }
  }, [open, initialEquipment, projectId, orgId]);

  const handleSubmit = async () => {
    if (!selectedId) {
      toast.error("Please select equipment to assign");
      return;
    }

    setSubmitting(true);
    const res = await assignEquipmentAction(orgSlug, projectId, selectedId, notes || undefined);
    setSubmitting(false);

    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success("Equipment assigned to project");
      onOpenChange(false);
      onSuccess?.();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign Equipment</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Equipment selector */}
          <div className="space-y-1.5">
            <Label>Equipment *</Label>
            <Popover open={comboOpen} onOpenChange={setComboOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={comboOpen}
                  className="w-full justify-between font-normal h-9"
                  disabled={loadingItems}
                >
                  {loadingItems ? (
                    <span className="text-muted-foreground">Loading equipment...</span>
                  ) : selectedEquipment ? (
                    <span className="truncate">{selectedEquipment.name}</span>
                  ) : (
                    <span className="text-muted-foreground">Search operational equipment...</span>
                  )}
                  <IconChevronDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[400px] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search by name or model..." />
                  <CommandList>
                    <CommandEmpty>No operational equipment found.</CommandEmpty>
                    <CommandGroup>
                      {equipmentList.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={`${item.name} ${item.model ?? ""}`}
                          onSelect={() => {
                            setSelectedId(item.id);
                            setComboOpen(false);
                          }}
                          className="flex items-start gap-3 py-2.5"
                        >
                          <div className="p-1.5 rounded bg-muted mt-0.5">
                            <IconTool className="h-3.5 w-3.5 text-muted-foreground" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm truncate">{item.name}</span>
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-green-500/15 text-green-600 border-green-500/30 shrink-0"
                              >
                                Operational
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                              {item.model && <span>{item.model}</span>}
                              {item.location && (
                                <>
                                  {item.model && <span className="text-border">·</span>}
                                  <span>{item.location}</span>
                                </>
                              )}
                            </div>
                          </div>
                          {selectedId === item.id && (
                            <IconCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                          )}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>

            {/* Selected equipment detail strip */}
            {selectedEquipment && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-muted/50 text-xs text-muted-foreground">
                <IconTool className="h-3.5 w-3.5" />
                {selectedEquipment.manufacturer && (
                  <span>Manufacturer: <span className="font-medium text-foreground">{selectedEquipment.manufacturer}</span></span>
                )}
                {selectedEquipment.serialNumber && (
                  <>
                    {selectedEquipment.manufacturer && <span className="text-border">·</span>}
                    <span>S/N: {selectedEquipment.serialNumber}</span>
                  </>
                )}
                {!selectedEquipment.manufacturer && !selectedEquipment.serialNumber && (
                  <span>No additional details available</span>
                )}
              </div>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label>Notes <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Textarea
              placeholder="Usage context, experiment reference..."
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="resize-none"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={submitting || !selectedId}>
            {submitting ? "Assigning..." : "Assign Equipment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
