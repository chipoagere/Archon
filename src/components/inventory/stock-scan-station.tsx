"use client";

import * as React from "react";
import {
  IconPackageImport,
  IconLoader2,
  IconCheck,
  IconAlertTriangle,
  IconTruckDelivery,
  IconPlus,
} from "@tabler/icons-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/src/lib/utils";
import { ScannerInput } from "./scanner-input";
import {
  lookupBarcodeAction,
  receiveStockAction,
  type ScannedItem,
} from "@/src/lib/actions/stock-scanning";

interface SupplierOption {
  id: string;
  name: string;
}

/**
 * Receiving stock.
 *
 * Built for someone standing at a bench with a USB scanner in one hand and a
 * delivery box in the other. Each step advances on the scan itself rather than
 * on a button press, the last receipt stays on screen as confirmation, and the
 * field re-arms automatically for the next item.
 *
 * Taking stock *out* deliberately does not happen here — that is a QR label on
 * the shelf and a phone, so it is recorded by the person actually taking it
 * rather than by whoever happens to be at the stockroom computer.
 */
export function StockScanStation({
  open,
  onOpenChange,
  orgSlug,
  suppliers,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  suppliers: SupplierOption[];
  onChanged: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl w-[calc(100vw-3rem)] max-h-[88vh] overflow-hidden flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <IconPackageImport className="h-5 w-5" />
            Receive stock
          </DialogTitle>
          <DialogDescription>
            Scan the barcode on the packaging with your USB scanner. A barcode Archon has
            not seen before asks for the item and supplier details once.
          </DialogDescription>
        </DialogHeader>

        <Separator />

        <ScrollArea className="flex-1 min-h-0">
          <div className="px-6 py-5">
            <ReceivePanel orgSlug={orgSlug} suppliers={suppliers} onChanged={onChanged} />
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Receiving
// ──────────────────────────────────────────────────────────────────────────────

interface ReceiptLine {
  name: string;
  quantity: number;
  unit: string;
  newQuantity: number;
  created: boolean;
}

function ReceivePanel({
  orgSlug,
  suppliers,
  onChanged,
}: {
  orgSlug: string;
  suppliers: SupplierOption[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [known, setKnown] = React.useState<{ barcode: string; item: ScannedItem } | null>(null);
  const [unknown, setUnknown] = React.useState<string | null>(null);
  const [quantity, setQuantity] = React.useState(1);
  const [log, setLog] = React.useState<ReceiptLine[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const handleScan = async (code: string) => {
    setBusy(true);
    setError(null);
    const result = await lookupBarcodeAction(orgSlug, code);
    setBusy(false);

    if ("error" in result) {
      setError(result.error ?? "Lookup failed");
      return;
    }

    if (result.data.item) {
      setKnown({ barcode: result.data.barcode, item: result.data.item });
      setUnknown(null);
      setQuantity(1);
    } else {
      setUnknown(result.data.barcode);
      setKnown(null);
    }
  };

  const confirmKnown = async () => {
    if (!known) return;
    setBusy(true);
    const result = await receiveStockAction({
      orgSlug,
      barcode: known.barcode,
      quantity,
    });
    setBusy(false);

    if ("error" in result) {
      setError(result.error ?? "Could not receive");
      return;
    }

    setLog((prev) => [
      {
        name: result.data.name,
        quantity,
        unit: result.data.unit,
        newQuantity: result.data.newQuantity,
        created: result.data.created,
      },
      ...prev,
    ]);
    setKnown(null);
    setQuantity(1);
    onChanged();
    toast.success(`${quantity} × ${result.data.name} received`);
  };

  return (
    <div className="space-y-5">
      <ScannerInput
        label="Item barcode"
        onScan={(code) => void handleScan(code)}
        disabled={busy}
        placeholder="Scan the barcode on the box…"
      />

      {busy && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
          Working…
        </div>
      )}

      {error && <ErrorNote message={error} />}

      {known && (
        <div className="rounded-lg border p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">{known.item.name}</div>
              <div className="text-xs text-muted-foreground">
                {known.item.quantity} {known.item.unit} in stock
                {known.item.supplierName ? ` · ${known.item.supplierName}` : ""}
              </div>
            </div>
            <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
              {known.barcode}
            </Badge>
          </div>

          <div className="flex items-end gap-3">
            <div className="space-y-1.5 w-32">
              <Label htmlFor="rcvQty" className="text-xs">
                Quantity received
              </Label>
              <Input
                id="rcvQty"
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                className="h-9"
              />
            </div>
            <Button onClick={() => void confirmKnown()} disabled={busy} className="h-9">
              Add to stock
            </Button>
            <Button variant="ghost" onClick={() => setKnown(null)} className="h-9">
              Cancel
            </Button>
          </div>
        </div>
      )}

      {unknown && (
        <NewItemForm
          barcode={unknown}
          orgSlug={orgSlug}
          suppliers={suppliers}
          onCancel={() => setUnknown(null)}
          onCreated={(line) => {
            setLog((prev) => [line, ...prev]);
            setUnknown(null);
            onChanged();
          }}
        />
      )}

      {log.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Received this session
          </div>
          <div className="rounded-lg border divide-y">
            {log.map((line, i) => (
              <div key={i} className="px-3 py-2 flex items-center gap-2 text-sm">
                <IconCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="min-w-0 truncate">
                  {line.quantity} × {line.name}
                </span>
                <span className="ml-auto text-xs text-muted-foreground shrink-0">
                  now {line.newQuantity} {line.unit}
                  {line.created && " · new item"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * First-receipt form.
 *
 * This is the one moment the operator is asked for detail, and it is where the
 * supplier is captured — so every later reorder for this item has somebody to
 * send to. Asking here rather than in a separate suppliers screen means the
 * information is entered when it is actually to hand, off the delivery note.
 */
function NewItemForm({
  barcode,
  orgSlug,
  suppliers,
  onCancel,
  onCreated,
}: {
  barcode: string;
  orgSlug: string;
  suppliers: SupplierOption[];
  onCancel: () => void;
  onCreated: (line: ReceiptLine) => void;
}) {
  const [name, setName] = React.useState("");
  const [unit, setUnit] = React.useState("units");
  const [category, setCategory] = React.useState("");
  const [catalogNumber, setCatalogNumber] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [quantity, setQuantity] = React.useState(1);
  const [minimumQuantity, setMinimumQuantity] = React.useState(20);
  const [autoReorder, setAutoReorder] = React.useState(false);
  const [reorderQuantity, setReorderQuantity] = React.useState<number | "">("");

  const [supplierMode, setSupplierMode] = React.useState<"existing" | "new">(
    suppliers.length > 0 ? "existing" : "new",
  );
  const [supplierId, setSupplierId] = React.useState(suppliers[0]?.id ?? "");
  const [supplierName, setSupplierName] = React.useState("");
  const [supplierEmail, setSupplierEmail] = React.useState("");
  const [supplierContact, setSupplierContact] = React.useState("");
  const [supplierPhone, setSupplierPhone] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const canAutoReorder =
    supplierMode === "new" ? supplierEmail.trim().length > 0 : supplierId.length > 0;

  const submit = async () => {
    setSaving(true);
    setError(null);

    const result = await receiveStockAction({
      orgSlug,
      barcode,
      quantity,
      newItem: {
        name,
        unit,
        category: category || undefined,
        catalogNumber: catalogNumber || undefined,
        location: location || undefined,
        minimumQuantity,
        autoReorder,
        reorderQuantity: reorderQuantity === "" ? undefined : Number(reorderQuantity),
        supplierId: supplierMode === "existing" ? supplierId || undefined : undefined,
        newSupplier:
          supplierMode === "new" && supplierName.trim()
            ? {
                name: supplierName,
                email: supplierEmail || undefined,
                contactName: supplierContact || undefined,
                phone: supplierPhone || undefined,
              }
            : undefined,
      },
    });

    setSaving(false);

    if ("error" in result) {
      setError(result.error === "UNKNOWN_BARCODE" ? "Item details are required." : (result.error ?? "Failed"));
      return;
    }

    toast.success(`${result.data.name} added to the stockroom`);
    onCreated({
      name: result.data.name,
      quantity,
      unit: result.data.unit,
      newQuantity: result.data.newQuantity,
      created: true,
    });
  };

  return (
    <div className="rounded-lg border p-4 space-y-4">
      <div className="flex items-center gap-2">
        <IconPlus className="h-4 w-4 text-primary" />
        <span className="text-sm font-medium">New item</span>
        <Badge variant="secondary" className="font-mono text-[10px]">
          {barcode}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Archon has not seen this barcode. Enter the details once — scanning it again
        later just adds stock.
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5 col-span-2">
          <Label htmlFor="niName" className="text-xs">Item name</Label>
          <Input id="niName" value={name} onChange={(e) => setName(e.target.value)} className="h-9" placeholder="Ethanol 96%" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="niUnit" className="text-xs">Unit</Label>
          <Input id="niUnit" value={unit} onChange={(e) => setUnit(e.target.value)} className="h-9" placeholder="bottles" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="niCat" className="text-xs">Category</Label>
          <Input id="niCat" value={category} onChange={(e) => setCategory(e.target.value)} className="h-9" placeholder="Solvents" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="niCatNo" className="text-xs">Catalogue number</Label>
          <Input id="niCatNo" value={catalogNumber} onChange={(e) => setCatalogNumber(e.target.value)} className="h-9" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="niLoc" className="text-xs">Location</Label>
          <Input id="niLoc" value={location} onChange={(e) => setLocation(e.target.value)} className="h-9" placeholder="Shelf B3" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="niQty" className="text-xs">Quantity received</Label>
          <Input id="niQty" type="number" min={1} value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))} className="h-9" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="niMin" className="text-xs">Reorder point</Label>
          <Input id="niMin" type="number" min={0} value={minimumQuantity} onChange={(e) => setMinimumQuantity(Math.max(0, Number(e.target.value) || 0))} className="h-9" />
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <IconTruckDelivery className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-medium">Supplier</span>
        </div>

        <div className="flex gap-2">
          <ModeChip active={supplierMode === "existing"} onClick={() => setSupplierMode("existing")} disabled={suppliers.length === 0}>
            Existing
          </ModeChip>
          <ModeChip active={supplierMode === "new"} onClick={() => setSupplierMode("new")}>
            New supplier
          </ModeChip>
        </div>

        {supplierMode === "existing" ? (
          <Select value={supplierId} onValueChange={setSupplierId}>
            <SelectTrigger className="h-9">
              <SelectValue placeholder="Choose a supplier" />
            </SelectTrigger>
            <SelectContent>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2">
              <Label htmlFor="spName" className="text-xs">Supplier name</Label>
              <Input id="spName" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label htmlFor="spEmail" className="text-xs">
                Order email
                <span className="text-muted-foreground font-normal"> — required for automatic reordering</span>
              </Label>
              <Input id="spEmail" type="email" value={supplierEmail} onChange={(e) => setSupplierEmail(e.target.value)} className="h-9" placeholder="orders@supplier.com" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="spContact" className="text-xs">Contact name</Label>
              <Input id="spContact" value={supplierContact} onChange={(e) => setSupplierContact(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="spPhone" className="text-xs">Phone</Label>
              <Input id="spPhone" value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} className="h-9" />
            </div>
          </div>
        )}
      </div>

      <Separator />

      <div className="space-y-3">
        <label className="flex items-start gap-2.5 cursor-pointer">
          <Checkbox
            checked={autoReorder}
            onCheckedChange={(v) => setAutoReorder(v === true)}
            disabled={!canAutoReorder}
            className="mt-0.5"
          />
          <span className="text-sm">
            Reorder automatically at the reorder point
            <span className="block text-xs text-muted-foreground mt-0.5">
              {canAutoReorder
                ? "When stock reaches the reorder point, Archon emails the supplier a purchase order. This commits money without anyone approving it — leave it off if you would rather approve orders yourself."
                : "Add a supplier with an order email to enable this."}
            </span>
          </span>
        </label>

        {autoReorder && (
          <div className="space-y-1.5 w-40">
            <Label htmlFor="niRoQty" className="text-xs">Order quantity</Label>
            <Input
              id="niRoQty"
              type="number"
              min={1}
              value={reorderQuantity}
              onChange={(e) => setReorderQuantity(e.target.value === "" ? "" : Math.max(1, Number(e.target.value)))}
              className="h-9"
              placeholder="Auto"
            />
          </div>
        )}
      </div>

      {error && <ErrorNote message={error} />}

      <div className="flex gap-2 justify-end">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button onClick={() => void submit()} disabled={saving || !name.trim() || !unit.trim()}>
          {saving && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
          Add item and receive
        </Button>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Withdrawal
// ──────────────────────────────────────────────────────────────────────────────

function StepDot({ active, done, label }: { active: boolean; done: boolean; label: string }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 whitespace-nowrap",
        done
          ? "bg-emerald-500/10 text-emerald-600"
          : active
            ? "bg-primary text-primary-foreground"
            : "text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}

function ModeChip({
  active,
  onClick,
  disabled,
  children,
}: {
  active: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-50",
        active
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-background hover:bg-muted text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
      <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
      <p className="text-xs text-destructive">{message}</p>
    </div>
  );
}

