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
import { Input } from "@/components/ui/input";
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
import { IconCheck, IconChevronDown, IconPackage } from "@tabler/icons-react";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import { logStockUsageAction, getProjectResourcesAction } from "@/src/lib/actions/project-inventory";
import type { StockItem } from "@/src/types";

interface LogStockUsageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  orgSlug: string;
  orgId: string;
  onSuccess?: () => void;
  availableStock?: StockItem[];
}

const statusColors: Record<string, string> = {
  IN_STOCK: "bg-green-500/15 text-green-600 border-green-500/30",
  LOW_STOCK: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30",
  OUT_OF_STOCK: "bg-red-500/15 text-red-600 border-red-500/30",
  DISCONTINUED: "bg-muted text-muted-foreground",
};

export function LogStockUsageDialog({
  open,
  onOpenChange,
  projectId,
  orgSlug,
  orgId,
  onSuccess,
  availableStock: initialStock,
}: LogStockUsageDialogProps) {
  const [stockItems, setStockItems] = React.useState<StockItem[]>(initialStock ?? []);
  const [loadingItems, setLoadingItems] = React.useState(false);
  const [selectedItemId, setSelectedItemId] = React.useState("");
  const [comboOpen, setComboOpen] = React.useState(false);
  const [quantity, setQuantity] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [quantityError, setQuantityError] = React.useState("");

  const selectedItem = stockItems.find((i) => i.id === selectedItemId);

  // Fetch stock items when dialog opens if not pre-supplied
  React.useEffect(() => {
    if (!open) return;
    setSelectedItemId("");
    setQuantity("");
    setNotes("");
    setQuantityError("");

    if (!initialStock) {
      setLoadingItems(true);
      getProjectResourcesAction(projectId, orgId).then((res) => {
        if (res.success && res.data) {
          setStockItems(res.data.availableStock.filter((i) => i.status !== "DISCONTINUED" && i.quantity > 0));
        }
        setLoadingItems(false);
      });
    }
  }, [open, initialStock, projectId, orgId]);

  const validateQuantity = (val: string) => {
    const num = Number(val);
    if (!val || isNaN(num) || num <= 0) {
      setQuantityError("Quantity must be greater than 0");
      return false;
    }
    if (selectedItem && num > selectedItem.quantity) {
      setQuantityError(`Only ${selectedItem.quantity} ${selectedItem.unit} available`);
      return false;
    }
    setQuantityError("");
    return true;
  };

  const handleQuantityChange = (val: string) => {
    setQuantity(val);
    if (val) validateQuantity(val);
  };

  const handleSubmit = async () => {
    if (!selectedItemId) {
      toast.error("Please select a stock item");
      return;
    }
    if (!validateQuantity(quantity)) return;

    setSubmitting(true);
    const res = await logStockUsageAction(orgSlug, projectId, selectedItemId, Number(quantity), notes || undefined);
    setSubmitting(false);

    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success("Stock usage logged successfully");
      onOpenChange(false);
      onSuccess?.();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Log Stock Usage</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Stock item selector */}
          <div className="space-y-1.5">
            <Label>Stock Item *</Label>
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
                    <span className="text-muted-foreground">Loading items...</span>
                  ) : selectedItem ? (
                    <span className="truncate">{selectedItem.name}</span>
                  ) : (
                    <span className="text-muted-foreground">Search stock items...</span>
                  )}
                  <IconChevronDown className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[400px] p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search by name or catalog #..." />
                  <CommandList>
                    <CommandEmpty>No stock items found.</CommandEmpty>
                    <CommandGroup>
                      {stockItems.map((item) => (
                        <CommandItem
                          key={item.id}
                          value={`${item.name} ${item.catalogNumber ?? ""}`}
                          onSelect={() => {
                            setSelectedItemId(item.id);
                            setComboOpen(false);
                            if (quantity) validateQuantity(quantity);
                          }}
                          className="flex items-start gap-3 py-2.5"
                        >
                          <div className="p-1.5 rounded bg-muted mt-0.5">
                            <IconPackage className="h-3.5 w-3.5 text-muted-foreground" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm truncate">{item.name}</span>
                              <Badge
                                variant="outline"
                                className={cn("text-[10px] shrink-0", statusColors[item.status])}
                              >
                                {item.status.replace("_", " ")}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                              {item.catalogNumber && <span>{item.catalogNumber}</span>}
                              <span className="font-medium text-foreground">
                                {item.quantity} {item.unit} available
                              </span>
                            </div>
                          </div>
                          {selectedItemId === item.id && (
                            <IconCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                          )}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>

            {/* Selected item detail strip */}
            {selectedItem && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-muted/50 text-xs text-muted-foreground">
                <IconPackage className="h-3.5 w-3.5" />
                <span>Available: <span className="font-semibold text-foreground">{selectedItem.quantity} {selectedItem.unit}</span></span>
                {selectedItem.location && (
                  <>
                    <span className="text-border">·</span>
                    <span>Location: {selectedItem.location}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Quantity */}
          <div className="space-y-1.5">
            <Label>Quantity Used *</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={1}
                max={selectedItem?.quantity}
                placeholder="0"
                value={quantity}
                onChange={(e) => handleQuantityChange(e.target.value)}
                className={cn("h-9", quantityError && "border-destructive focus-visible:ring-destructive")}
              />
              {selectedItem && (
                <span className="text-sm text-muted-foreground whitespace-nowrap">{selectedItem.unit}</span>
              )}
            </div>
            {quantityError && (
              <p className="text-xs text-destructive">{quantityError}</p>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label>Notes <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Textarea
              placeholder="Purpose of usage, experiment reference..."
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
          <Button onClick={handleSubmit} disabled={submitting || !selectedItemId || !quantity}>
            {submitting ? "Logging..." : "Log Usage"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
