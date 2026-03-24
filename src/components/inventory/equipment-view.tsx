"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconSearch,
  IconTool,
  IconDots,
  IconTrash,
  IconPencil,
  IconPlus,
  IconChevronDown,
  IconChevronRight,
  IconClipboardCheck,
} from "@tabler/icons-react";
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
  createEquipmentAction,
  updateEquipmentAction,
  logMaintenanceAction,
  deleteEquipmentAction,
} from "@/src/lib/actions/equipment";
import type { Equipment, MaintenanceRecord } from "@/src/types";

type EquipmentWithRecords = Equipment & { maintenanceRecords: MaintenanceRecord[] };

const statusColors: Record<string, string> = {
  OPERATIONAL: "bg-green-500/15 text-green-600 border-green-500/30",
  MAINTENANCE: "bg-yellow-500/15 text-yellow-600 border-yellow-500/30",
  OUT_OF_SERVICE: "bg-red-500/15 text-red-600 border-red-500/30",
  RETIRED: "bg-muted text-muted-foreground",
};

type EquipmentFormData = {
  name: string; description: string; model: string; serialNumber: string;
  manufacturer: string; category: string; location: string; purchaseDate: string;
};

const emptyEquipForm: EquipmentFormData = {
  name: "", description: "", model: "", serialNumber: "",
  manufacturer: "", category: "", location: "", purchaseDate: "",
};

function EquipmentFormDialog({
  open, onOpenChange, initial, organizationId, orgSlug, onSave,
}: {
  open: boolean; onOpenChange: (v: boolean) => void;
  initial?: EquipmentWithRecords | null;
  organizationId: string; orgSlug: string;
  onSave: (e: EquipmentWithRecords) => void;
}) {
  const [form, setForm] = React.useState<EquipmentFormData>(emptyEquipForm);
  const [status, setStatus] = React.useState<string>("OPERATIONAL");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setForm(initial ? {
        name: initial.name, description: initial.description ?? "",
        model: initial.model ?? "", serialNumber: initial.serialNumber ?? "",
        manufacturer: initial.manufacturer ?? "", category: initial.category ?? "",
        location: initial.location ?? "",
        purchaseDate: initial.purchaseDate ? format(new Date(initial.purchaseDate), "yyyy-MM-dd") : "",
      } : emptyEquipForm);
      setStatus(initial?.status ?? "OPERATIONAL");
    }
  }, [open, initial]);

  const field = (key: keyof EquipmentFormData) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm(p => ({ ...p, [key]: e.target.value })),
  });

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    setLoading(true);
    if (initial) {
      const r = await updateEquipmentAction(initial.id, {
        ...form, status: status as any, orgSlug,
      });
      setLoading(false);
      if (r.success && r.data) { onSave({ ...initial, ...r.data }); toast.success("Updated"); onOpenChange(false); }
      else toast.error(r.error ?? "Failed");
    } else {
      const r = await createEquipmentAction({ ...form, organizationId, orgSlug });
      setLoading(false);
      if (r.success && r.data) {
        onSave({ ...r.data, maintenanceRecords: [] });
        toast.success("Equipment added"); onOpenChange(false);
      } else toast.error(r.error ?? "Failed");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{initial ? "Edit Equipment" : "Add Equipment"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="col-span-2 space-y-1"><Label>Name *</Label><Input {...field("name")} placeholder="Equipment name" /></div>
          <div className="space-y-1"><Label>Model</Label><Input {...field("model")} placeholder="Model number" /></div>
          <div className="space-y-1"><Label>Serial Number</Label><Input {...field("serialNumber")} placeholder="S/N" /></div>
          <div className="space-y-1"><Label>Manufacturer</Label><Input {...field("manufacturer")} placeholder="Manufacturer" /></div>
          <div className="space-y-1"><Label>Category</Label><Input {...field("category")} placeholder="Centrifuge, PCR..." /></div>
          <div className="space-y-1"><Label>Location</Label><Input {...field("location")} placeholder="Lab A, Room 101..." /></div>
          <div className="space-y-1"><Label>Purchase Date</Label><Input type="date" {...field("purchaseDate")} /></div>
          {initial && (
            <div className="col-span-2 space-y-1">
              <Label>Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="OPERATIONAL">Operational</SelectItem>
                  <SelectItem value="MAINTENANCE">Maintenance</SelectItem>
                  <SelectItem value="OUT_OF_SERVICE">Out of Service</SelectItem>
                  <SelectItem value="RETIRED">Retired</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="col-span-2 space-y-1"><Label>Description</Label><Textarea rows={2} {...field("description")} placeholder="Optional notes" /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={loading}>{loading ? "Saving..." : initial ? "Save" : "Add Equipment"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MaintenanceDialog({
  equipment: eq, open, onOpenChange, orgSlug, onLogged,
}: {
  equipment: EquipmentWithRecords | null; open: boolean; onOpenChange: (v: boolean) => void;
  orgSlug: string; onLogged: (record: MaintenanceRecord, lastDate: Date, nextDate: Date | null) => void;
}) {
  const [type, setType] = React.useState("ROUTINE");
  const [notes, setNotes] = React.useState("");
  const [performedAt, setPerformedAt] = React.useState(format(new Date(), "yyyy-MM-dd"));
  const [nextScheduledAt, setNextScheduledAt] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => { if (open) { setType("ROUTINE"); setNotes(""); setPerformedAt(format(new Date(), "yyyy-MM-dd")); setNextScheduledAt(""); } }, [open]);

  const handleSave = async () => {
    if (!eq) return;
    setLoading(true);
    const r = await logMaintenanceAction({
      equipmentId: eq.id, type, notes, performedAt,
      nextScheduledAt: nextScheduledAt || undefined, orgSlug,
    });
    setLoading(false);
    if (r.success && r.data) {
      onLogged(r.data, new Date(performedAt), nextScheduledAt ? new Date(nextScheduledAt) : null);
      toast.success("Maintenance logged"); onOpenChange(false);
    } else toast.error(r.error ?? "Failed");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>Log Maintenance — {eq?.name}</DialogTitle></DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ROUTINE">Routine</SelectItem>
                <SelectItem value="REPAIR">Repair</SelectItem>
                <SelectItem value="CALIBRATION">Calibration</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Date Performed</Label><Input type="date" value={performedAt} onChange={e => setPerformedAt(e.target.value)} /></div>
          <div className="space-y-1"><Label>Next Scheduled</Label><Input type="date" value={nextScheduledAt} onChange={e => setNextScheduledAt(e.target.value)} /></div>
          <div className="space-y-1"><Label>Notes</Label><Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="What was done..." /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={loading}>{loading ? "Saving..." : "Log Maintenance"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HeaderActions(props: { organizationId: string; orgSlug: string; onAdded: (e: EquipmentWithRecords) => void }) {
  const [mounted, setMounted] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;
  return createPortal(
    <>
      <Button size="sm" onClick={() => setOpen(true)}><IconPlus className="h-4 w-4 mr-1" />Add Equipment</Button>
      <EquipmentFormDialog open={open} onOpenChange={setOpen} organizationId={props.organizationId} orgSlug={props.orgSlug} onSave={props.onAdded} />
    </>,
    container,
  );
}

export function EquipmentView({
  equipment: initialEquipment,
  organizationId,
  orgSlug,
}: {
  equipment: EquipmentWithRecords[];
  organizationId: string;
  orgSlug: string;
}) {
  const [equipment, setEquipment] = React.useState(initialEquipment);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [catFilter, setCatFilter] = React.useState("all");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [editTarget, setEditTarget] = React.useState<EquipmentWithRecords | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [maintTarget, setMaintTarget] = React.useState<EquipmentWithRecords | null>(null);
  const [maintOpen, setMaintOpen] = React.useState(false);
  const [deleteId, setDeleteId] = React.useState<string | null>(null);

  const categories = React.useMemo(() => {
    const s = new Set<string>();
    equipment.forEach(e => { if (e.category) s.add(e.category); });
    return Array.from(s);
  }, [equipment]);

  const filtered = React.useMemo(() => {
    let r = equipment;
    if (search) {
      const l = search.toLowerCase();
      r = r.filter(e => e.name.toLowerCase().includes(l) || e.model?.toLowerCase().includes(l) || e.serialNumber?.toLowerCase().includes(l));
    }
    if (statusFilter !== "all") r = r.filter(e => e.status === statusFilter);
    if (catFilter !== "all") r = r.filter(e => e.category === catFilter);
    return r;
  }, [equipment, search, statusFilter, catFilter]);

  const handleDelete = async () => {
    if (!deleteId) return;
    const r = await deleteEquipmentAction(deleteId, orgSlug);
    if (r.success) { setEquipment(p => p.filter(e => e.id !== deleteId)); toast.success("Deleted"); }
    else toast.error(r.error ?? "Failed");
    setDeleteId(null);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions organizationId={organizationId} orgSlug={orgSlug} onAdded={e => setEquipment(p => [e, ...p])} />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Equipment</h1>
        <p className="text-sm text-muted-foreground">Lab instruments, equipment registry, and maintenance records.</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative w-full sm:w-72">
          <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search name, model, serial..." className="pl-9 h-9" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-9 w-40"><SelectValue placeholder="All statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="OPERATIONAL">Operational</SelectItem>
            <SelectItem value="MAINTENANCE">Maintenance</SelectItem>
            <SelectItem value="OUT_OF_SERVICE">Out of Service</SelectItem>
            <SelectItem value="RETIRED">Retired</SelectItem>
          </SelectContent>
        </Select>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="h-9 w-36"><SelectValue placeholder="All categories" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          {equipment.length === 0 ? "No equipment registered yet. Add your first piece of equipment to get started." : "No equipment matches your filters."}
        </div>
      ) : (
        <div className="rounded-md border border-muted/60">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>Name</TableHead>
                <TableHead>Model / Serial</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last Maintenance</TableHead>
                <TableHead>Next Maintenance</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map(eq => (
                <React.Fragment key={eq.id}>
                  <TableRow className="hover:bg-muted/20">
                    <TableCell>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setExpandedId(expandedId === eq.id ? null : eq.id)}>
                        {expandedId === eq.id ? <IconChevronDown className="h-3.5 w-3.5" /> : <IconChevronRight className="h-3.5 w-3.5" />}
                      </Button>
                    </TableCell>
                    <TableCell className="font-medium">
                      <div>{eq.name}</div>
                      {eq.manufacturer && <div className="text-xs text-muted-foreground">{eq.manufacturer}</div>}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {eq.model && <div>{eq.model}</div>}
                      {eq.serialNumber && <div className="text-xs">{eq.serialNumber}</div>}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-xs ${statusColors[eq.status]}`}>
                        {eq.status.replace(/_/g, " ")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {eq.lastMaintenanceDate ? format(new Date(eq.lastMaintenanceDate), "PP") : "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {eq.nextMaintenanceDate ? format(new Date(eq.nextMaintenanceDate), "PP") : "—"}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{eq.location ?? "—"}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8"><IconDots className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => { setMaintTarget(eq); setMaintOpen(true); }}>
                            <IconClipboardCheck className="h-4 w-4 mr-2" />Log Maintenance
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => { setEditTarget(eq); setEditOpen(true); }}>
                            <IconPencil className="h-4 w-4 mr-2" />Edit
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onClick={() => setDeleteId(eq.id)}>
                            <IconTrash className="h-4 w-4 mr-2" />Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                  {expandedId === eq.id && (
                    <TableRow>
                      <TableCell colSpan={8} className="bg-muted/10 px-4 py-3">
                        <p className="text-xs font-semibold text-muted-foreground mb-2">Maintenance History</p>
                        {eq.maintenanceRecords.length === 0 ? (
                          <p className="text-xs text-muted-foreground">No maintenance records yet.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {eq.maintenanceRecords.map(r => (
                              <div key={r.id} className="flex items-center gap-3 text-xs">
                                <Badge variant="outline" className="text-[10px]">{r.type}</Badge>
                                <span className="text-muted-foreground">{format(new Date(r.performedAt), "PP")}</span>
                                {r.notes && <span className="text-muted-foreground">— {r.notes}</span>}
                                {r.nextScheduledAt && (
                                  <span className="text-muted-foreground ml-auto">Next: {format(new Date(r.nextScheduledAt), "PP")}</span>
                                )}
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

      <EquipmentFormDialog open={editOpen} onOpenChange={setEditOpen} initial={editTarget}
        organizationId={organizationId} orgSlug={orgSlug}
        onSave={updated => setEquipment(p => p.map(e => e.id === updated.id ? updated : e))} />

      <MaintenanceDialog equipment={maintTarget} open={maintOpen} onOpenChange={setMaintOpen} orgSlug={orgSlug}
        onLogged={(record, lastDate, nextDate) => {
          setEquipment(p => p.map(e => e.id === maintTarget?.id
            ? { ...e, lastMaintenanceDate: lastDate, nextMaintenanceDate: nextDate, maintenanceRecords: [record, ...e.maintenanceRecords] }
            : e
          ));
        }} />

      <AlertDialog open={!!deleteId} onOpenChange={o => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Equipment?</AlertDialogTitle>
            <AlertDialogDescription>This equipment and all its maintenance records will be permanently deleted.</AlertDialogDescription>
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
