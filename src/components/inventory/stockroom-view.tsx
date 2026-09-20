"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  IconSearch,
  IconPackage,
  IconDots,
  IconTrash,
  IconPencil,
  IconPlus,
  IconChevronDown,
  IconChevronRight,
  IconAdjustments,
  IconPackageImport,
  IconQrcode,
  IconTruckDelivery,
  IconAlertTriangle,
  IconX,
  IconCheck,
} from "@tabler/icons-react";
import { StockScanStation } from "./stock-scan-station";
import { ItemLabelsPanel } from "./item-labels-panel";
import { PurchaseOrdersPanel } from "./purchase-orders-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  createStockItemAction,
  updateStockItemAction,
  adjustStockQuantityAction,
  deleteStockItemAction,
  acknowledgeStockAlertAction,
} from "@/src/lib/actions/stockroom";
import type { StockItem, StockTransaction, StockAlert, Supplier } from "@/src/types";

type StockItemWithDetails = StockItem & {
  supplier: Supplier | null;
  transactions: StockTransaction[];
};

type StockAlertWithItem = StockAlert & {
  stockItem?: { id: string; name: string; unit: string; location: string | null } | null;
};

const statusColors: Record<string, string> = {
  IN_STOCK: "bg-green-500/15 text-green-600 border-green-500/30",
  LOW_STOCK: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30",
  OUT_OF_STOCK: "bg-red-500/15 text-red-600 border-red-500/30",
  DISCONTINUED: "bg-muted text-muted-foreground",
};

/** One line describing an alert, for the banner and any per-item listing. */
function describeStockAlert(alert: StockAlertWithItem): string {
  const unit = alert.stockItem?.unit ?? "";
  if (alert.kind === "low_stock") {
    return `↓ ${alert.value} ${unit} left (reorder point: ${alert.threshold})`;
  }
  const date = format(new Date(alert.value), "PP");
  return alert.direction === "passed"
    ? `Expired ${date}`
    : `Expires ${date} (within ${alert.threshold})`;
}

type ItemFormData = {
  name: string; description: string; catalogNumber: string;
  category: string; unit: string; quantity: string; minimumQuantity: string; location: string;
  expiryDate: string; expiryAlertDays: string;
};

const emptyItemForm: ItemFormData = {
  name: "", description: "", catalogNumber: "", category: "",
  unit: "", quantity: "0", minimumQuantity: "0", location: "",
  expiryDate: "", expiryAlertDays: "30",
};

function StockItemFormDialog({
  open, onOpenChange, initial, organizationId, orgSlug, suppliers, onSave,
}: {
  open: boolean; onOpenChange: (v: boolean) => void;
  initial?: StockItemWithDetails | null;
  organizationId: string; orgSlug: string;
  suppliers: Supplier[];
  onSave: (item: StockItemWithDetails) => void;
}) {
  const [form, setForm] = React.useState<ItemFormData>(emptyItemForm);
  const [supplierId, setSupplierId] = React.useState("none");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setForm(initial ? {
        name: initial.name, description: initial.description ?? "",
        catalogNumber: initial.catalogNumber ?? "", category: initial.category ?? "",
        unit: initial.unit, quantity: String(initial.quantity),
        minimumQuantity: String(initial.minimumQuantity), location: initial.location ?? "",
        expiryDate: initial.expiryDate ? new Date(initial.expiryDate).toISOString().slice(0, 10) : "",
        expiryAlertDays: String(initial.expiryAlertDays ?? 30),
      } : emptyItemForm);
      setSupplierId(initial?.supplierId ?? "none");
    }
  }, [open, initial]);

  const field = (key: keyof ItemFormData) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((p) => ({ ...p, [key]: e.target.value })),
  });

  const handleSave = async () => {
    if (!form.name.trim() || !form.unit.trim()) { toast.error("Name and unit are required"); return; }
    setLoading(true);
    if (initial) {
      const r = await updateStockItemAction(initial.id, {
        ...form, minimumQuantity: Number(form.minimumQuantity),
        expiryDate: form.expiryDate || null,
        expiryAlertDays: Number(form.expiryAlertDays) || 30,
        supplierId: supplierId === "none" ? undefined : supplierId, orgSlug,
      });
      setLoading(false);
      if (r.success && r.data) { onSave({ ...initial, ...r.data }); toast.success("Updated"); onOpenChange(false); }
      else toast.error(r.error ?? "Failed");
    } else {
      const r = await createStockItemAction({
        ...form, quantity: Number(form.quantity), minimumQuantity: Number(form.minimumQuantity),
        expiryDate: form.expiryDate || null,
        expiryAlertDays: Number(form.expiryAlertDays) || 30,
        supplierId: supplierId === "none" ? undefined : supplierId, organizationId, orgSlug,
      });
      setLoading(false);
      if (r.success && r.data) {
        onSave({ ...r.data, supplier: suppliers.find(s => s.id === r.data!.supplierId) ?? null, transactions: [] });
        toast.success("Added"); onOpenChange(false);
      } else toast.error(r.error ?? "Failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{initial ? "Edit Stock Item" : "Add Stock Item"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="col-span-2 space-y-1"><Label>Name *</Label><Input {...field("name")} placeholder="Item name" /></div>
          <div className="space-y-1"><Label>Catalog #</Label><Input {...field("catalogNumber")} placeholder="CAT-0001" /></div>
          <div className="space-y-1"><Label>Category</Label><Input {...field("category")} placeholder="Reagents..." /></div>
          <div className="space-y-1"><Label>Unit *</Label><Input {...field("unit")} placeholder="mL, mg, units..." /></div>
          <div className="space-y-1"><Label>Location</Label><Input {...field("location")} placeholder="Fridge A, Shelf 2..." /></div>
          <div className="space-y-1"><Label>Quantity</Label><Input type="number" min={0} {...field("quantity")} /></div>
          <div className="space-y-1"><Label>Min Quantity</Label><Input type="number" min={0} {...field("minimumQuantity")} /></div>
          <div className="space-y-1">
            <Label>Expiry Date</Label>
            <Input type="date" {...field("expiryDate")} />
          </div>
          <div className="space-y-1">
            <Label>Alert (days before)</Label>
            <Input type="number" min={0} {...field("expiryAlertDays")} disabled={!form.expiryDate} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label>Supplier</Label>
            <Select value={supplierId} onValueChange={setSupplierId}>
              <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2 space-y-1"><Label>Description</Label><Textarea rows={2} {...field("description")} placeholder="Optional description" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={loading}>{loading ? "Saving..." : initial ? "Save" : "Add Item"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdjustDialog({
  item, open, onOpenChange, orgSlug, onAdjusted,
}: {
  item: StockItemWithDetails | null; open: boolean; onOpenChange: (v: boolean) => void;
  orgSlug: string; onAdjusted: (newQty: number, newStatus: string, tx: StockTransaction) => void;
}) {
  const [type, setType] = React.useState<"ADD" | "REMOVE" | "ADJUST">("ADD");
  const [quantity, setQuantity] = React.useState("1");
  const [notes, setNotes] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => { if (open) { setType("ADD"); setQuantity("1"); setNotes(""); } }, [open]);

  const handleSave = async () => {
    if (!item) return;
    setLoading(true);
    const r = await adjustStockQuantityAction({ stockItemId: item.id, type, quantity: Number(quantity), notes, orgSlug });
    setLoading(false);
    if (r.success) {
      const newQty = type === "ADD" ? item.quantity + Number(quantity)
        : type === "REMOVE" ? Math.max(0, item.quantity - Number(quantity)) : Number(quantity);
      const status = newQty <= 0 ? "OUT_OF_STOCK" : newQty <= item.minimumQuantity ? "LOW_STOCK" : "IN_STOCK";
      onAdjusted(newQty, status, {
        id: crypto.randomUUID(), stockItemId: item.id, type, quantity: Number(quantity),
        notes, performedBy: null, createdAt: new Date(),
      });
      toast.success("Quantity adjusted");
      onOpenChange(false);
    } else toast.error(r.error ?? "Failed");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>Adjust Quantity — {item?.name}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <Label>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ADD">Add</SelectItem>
                <SelectItem value="REMOVE">Remove</SelectItem>
                <SelectItem value="ADJUST">Set Absolute</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Quantity</Label>
            <Input type="number" min={0} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Notes</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Reason for adjustment..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={loading}>{loading ? "Saving..." : "Adjust"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HeaderActions(props: {
  organizationId: string;
  orgSlug: string;
  suppliers: Supplier[];
  onAdded: (i: StockItemWithDetails) => void;
  onReceive: () => void;
  onLabels: () => void;
  onOrders: () => void;
}) {
  const [mounted, setMounted] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;
  return createPortal(
    <>
      {/* Receiving is the only thing done at this screen. Taking stock out
          happens at the shelf, on a phone, so it is recorded by the person who
          actually took it. */}
      <Button size="sm" className="gap-1.5" onClick={props.onReceive}>
        <IconPackageImport className="h-4 w-4" />
        Receive stock
      </Button>
      <Button size="sm" variant="outline" className="gap-1.5" onClick={props.onLabels}>
        <IconQrcode className="h-4 w-4" />
        Shelf labels
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="h-9 w-9 p-0">
            <IconDots className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setOpen(true)}>
            <IconPlus className="h-4 w-4 mr-2" />
            Add item manually
          </DropdownMenuItem>
          <DropdownMenuItem onClick={props.onOrders}>
            <IconTruckDelivery className="h-4 w-4 mr-2" />
            Purchase orders
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <StockItemFormDialog open={open} onOpenChange={setOpen} organizationId={props.organizationId}
        orgSlug={props.orgSlug} suppliers={props.suppliers} onSave={props.onAdded} />
    </>,
    container,
  );
}

export function StockRoomView({
  items: initialItems,
  suppliers,
  organizationId,
  orgSlug,
  members = [],
  alerts: initialAlerts = [],
}: {
  items: StockItemWithDetails[];
  suppliers: Supplier[];
  organizationId: string;
  orgSlug: string;
  members?: { userId: string; name: string; email: string }[];
  alerts?: StockAlertWithItem[];
}) {
  const router = useRouter();
  const [items, setItems] = React.useState(initialItems);
  const [alerts, setAlerts] = React.useState(initialAlerts);
  const [alertBannerDismissed, setAlertBannerDismissed] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [catFilter, setCatFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [editTarget, setEditTarget] = React.useState<StockItemWithDetails | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [adjustTarget, setAdjustTarget] = React.useState<StockItemWithDetails | null>(null);
  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const [deleteId, setDeleteId] = React.useState<string | null>(null);

  const [receiveOpen, setReceiveOpen] = React.useState(false);
  const [labelsOpen, setLabelsOpen] = React.useState(false);
  const [ordersOpen, setOrdersOpen] = React.useState(false);

  // Scanning changes quantities server-side; refresh rather than guess locally.
  const refresh = React.useCallback(() => router.refresh(), [router]);

  React.useEffect(() => setItems(initialItems), [initialItems]);
  React.useEffect(() => setAlerts(initialAlerts), [initialAlerts]);

  const handleAcknowledgeAlert = async (alertId: string) => {
    const r = await acknowledgeStockAlertAction(alertId, orgSlug);
    if (r.success) {
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      toast.success("Alert acknowledged");
    } else {
      toast.error(r.error ?? "Failed");
    }
  };

  const categories = React.useMemo(() => {
    const s = new Set<string>();
    items.forEach(i => { if (i.category) s.add(i.category); });
    return Array.from(s);
  }, [items]);

  const filtered = React.useMemo(() => {
    let r = items;
    if (search) { const l = search.toLowerCase(); r = r.filter(i => i.name.toLowerCase().includes(l) || i.catalogNumber?.toLowerCase().includes(l)); }
    if (catFilter !== "all") r = r.filter(i => i.category === catFilter);
    if (statusFilter !== "all") r = r.filter(i => i.status === statusFilter);
    return r;
  }, [items, search, catFilter, statusFilter]);

  const handleDelete = async () => {
    if (!deleteId) return;
    const r = await deleteStockItemAction(deleteId, orgSlug);
    if (r.success) { setItems(p => p.filter(i => i.id !== deleteId)); toast.success("Deleted"); }
    else toast.error(r.error ?? "Failed");
    setDeleteId(null);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions
        organizationId={organizationId}
        orgSlug={orgSlug}
        suppliers={suppliers}
        onAdded={i => setItems(p => [i, ...p])}
        onReceive={() => setReceiveOpen(true)}
        onLabels={() => setLabelsOpen(true)}
        onOrders={() => setOrdersOpen(true)}
      />

      <StockScanStation
        open={receiveOpen}
        onOpenChange={setReceiveOpen}
        orgSlug={orgSlug}
        suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
        onChanged={refresh}
      />

      <ItemLabelsPanel open={labelsOpen} onOpenChange={setLabelsOpen} orgSlug={orgSlug} />

      <PurchaseOrdersPanel open={ordersOpen} onOpenChange={setOrdersOpen} orgSlug={orgSlug} />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Stock Room</h1>
        <p className="text-sm text-muted-foreground">Lab consumables, reagents, and supplies.</p>
      </div>

      {alerts.length > 0 && !alertBannerDismissed && (
        <div className="flex flex-col gap-2 p-4 rounded-lg border border-destructive/40 bg-destructive/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-destructive font-medium text-sm">
              <IconAlertTriangle className="h-4 w-4" />
              {alerts.length} Stock Alert{alerts.length !== 1 ? "s" : ""}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground"
              onClick={() => setAlertBannerDismissed(true)}
            >
              <IconX className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="space-y-1.5">
            {alerts.slice(0, 5).map((alert) => (
              <div key={alert.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2 text-foreground min-w-0">
                  <span className="font-medium text-muted-foreground shrink-0">
                    {alert.stockItem?.name ?? "—"}
                  </span>
                  <span className="text-muted-foreground shrink-0">·</span>
                  <span className="truncate">{describeStockAlert(alert)}</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 text-xs px-2 shrink-0"
                  onClick={() => handleAcknowledgeAlert(alert.id)}
                >
                  <IconCheck className="h-3 w-3 mr-1" />
                  Acknowledge
                </Button>
              </div>
            ))}
            {alerts.length > 5 && (
              <p className="text-xs text-muted-foreground">and {alerts.length - 5} more…</p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative w-full sm:w-64">
          <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search items or catalog #..." className="pl-9 h-9" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="h-9 w-36"><SelectValue placeholder="All categories" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 w-36"><SelectValue placeholder="All statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="IN_STOCK">In Stock</SelectItem>
            <SelectItem value="LOW_STOCK">Low Stock</SelectItem>
            <SelectItem value="OUT_OF_STOCK">Out of Stock</SelectItem>
            <SelectItem value="DISCONTINUED">Discontinued</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          {items.length === 0 ? "No items in stock room yet. Add your first item to get started." : "No items match your filters."}
        </div>
      ) : (
        <div className="rounded-md border border-muted/60">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map(item => (
                <React.Fragment key={item.id}>
                  <TableRow className="hover:bg-muted/20">
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}>
                        {expandedId === item.id ? <IconChevronDown className="h-3.5 w-3.5" /> : <IconChevronRight className="h-3.5 w-3.5" />}
                      </Button>
                    </TableCell>
                    <TableCell className="font-medium">
                      <div>{item.name}</div>
                      {item.catalogNumber && <div className="text-xs text-muted-foreground">{item.catalogNumber}</div>}
                    </TableCell>
                    <TableCell>{item.category ?? "—"}</TableCell>
                    <TableCell>{item.quantity} {item.unit}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className={`text-xs ${statusColors[item.status]}`}>
                          {item.status.replace("_", " ")}
                        </Badge>
                        {(() => {
                          const count = alerts.filter(a => a.stockItemId === item.id).length;
                          return count > 0 ? (
                            <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-4">
                              {count} alert{count !== 1 ? "s" : ""}
                            </Badge>
                          ) : null;
                        })()}
                      </div>
                    </TableCell>
                    <TableCell>
                      {item.expiryDate ? (
                        (() => {
                          const expiry = new Date(item.expiryDate!);
                          const warnAt = new Date(expiry.getTime() - item.expiryAlertDays * 86400000);
                          const now = new Date();
                          const cls = now >= expiry
                            ? "text-red-600"
                            : now >= warnAt
                              ? "text-amber-600"
                              : "text-muted-foreground";
                          return <span className={`text-sm ${cls}`}>{format(expiry, "PP")}</span>;
                        })()
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{item.supplier?.name ?? "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{item.location ?? "—"}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8"><IconDots className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => { setAdjustTarget(item); setAdjustOpen(true); }}>
                            <IconAdjustments className="h-4 w-4 mr-2" />Adjust Quantity
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { setEditTarget(item); setEditOpen(true); }}>
                            <IconPencil className="h-4 w-4 mr-2" />Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onClick={() => setDeleteId(item.id)}>
                            <IconTrash className="h-4 w-4 mr-2" />Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                  {expandedId === item.id && (
                    <TableRow>
                      <TableCell colSpan={9} className="bg-muted/10 px-4 py-3">
                        <p className="text-xs font-semibold text-muted-foreground mb-2">Transaction History</p>
                        {item.transactions.length === 0 ? (
                          <p className="text-xs text-muted-foreground">No transactions yet.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {item.transactions.map(tx => (
                              <div key={tx.id} className="flex items-center gap-3 text-xs">
                                <Badge variant="outline" className={`text-[10px] ${tx.type === "ADD" ? "text-green-600 border-green-500/30" : tx.type === "REMOVE" ? "text-red-600 border-red-500/30" : "text-blue-600 border-blue-500/30"}`}>
                                  {tx.type}
                                </Badge>
                                <span>{tx.quantity}</span>
                                {tx.notes && <span className="text-muted-foreground">— {tx.notes}</span>}
                                <span className="text-muted-foreground ml-auto">{format(new Date(tx.createdAt), "PP p")}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <StockItemFormDialog open={editOpen} onOpenChange={setEditOpen} initial={editTarget}
        organizationId={organizationId} orgSlug={orgSlug} suppliers={suppliers}
        onSave={updated => setItems(p => p.map(i => i.id === updated.id ? updated : i))} />

      <AdjustDialog item={adjustTarget} open={adjustOpen} onOpenChange={setAdjustOpen} orgSlug={orgSlug}
        onAdjusted={(newQty, newStatus, tx) => {
          setItems(p => p.map(i => i.id === adjustTarget?.id
            ? { ...i, quantity: newQty, status: newStatus as any, transactions: [tx, ...i.transactions] }
            : i
          ));
          // The server may have just raised a low-stock alert; pick it up.
          refresh();
        }} />

      <AlertDialog open={!!deleteId} onOpenChange={o => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Stock Item?</AlertDialogTitle>
            <AlertDialogDescription>This item and all its transaction history will be permanently deleted.</AlertDialogDescription>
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
