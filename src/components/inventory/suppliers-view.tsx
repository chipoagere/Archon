"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconSearch,
  IconBuilding,
  IconDots,
  IconTrash,
  IconPencil,
  IconPlus,
  IconMail,
  IconPhone,
  IconWorld,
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
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  createSupplierAction,
  updateSupplierAction,
  deleteSupplierAction,
} from "@/src/lib/actions/suppliers";
import type { Supplier, StockItem, User } from "@/src/types";

type SupplierWithDetails = Supplier & { creator: User | null; stockItems: StockItem[] };

type SupplierFormData = {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  category: string;
  notes: string;
};

const emptyForm: SupplierFormData = {
  name: "", contactName: "", email: "", phone: "",
  website: "", address: "", category: "", notes: "",
};

function SupplierFormDialog({
  open,
  onOpenChange,
  initial,
  onSave,
  organizationId,
  orgSlug,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial?: SupplierWithDetails | null;
  onSave: (s: SupplierWithDetails) => void;
  organizationId: string;
  orgSlug: string;
}) {
  const [form, setForm] = React.useState<SupplierFormData>(emptyForm);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setForm(
        initial
          ? {
              name: initial.name,
              contactName: initial.contactName ?? "",
              email: initial.email ?? "",
              phone: initial.phone ?? "",
              website: initial.website ?? "",
              address: initial.address ?? "",
              category: initial.category ?? "",
              notes: initial.notes ?? "",
            }
          : emptyForm,
      );
    }
  }, [open, initial]);

  const field = (key: keyof SupplierFormData) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((prev) => ({ ...prev, [key]: e.target.value })),
  });

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    setLoading(true);
    if (initial) {
      const result = await updateSupplierAction(initial.id, { ...form, orgSlug });
      setLoading(false);
      if (result.success && result.data) {
        onSave({ ...initial, ...result.data });
        toast.success("Supplier updated");
        onOpenChange(false);
      } else { toast.error(result.error ?? "Failed"); }
    } else {
      const result = await createSupplierAction({ ...form, organizationId, orgSlug });
      setLoading(false);
      if (result.success && result.data) {
        onSave({ ...result.data, creator: null, stockItems: [] });
        toast.success("Supplier added");
        onOpenChange(false);
      } else { toast.error(result.error ?? "Failed"); }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{initial ? "Edit Supplier" : "Add Supplier"}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="col-span-2 space-y-1">
            <Label>Name *</Label>
            <Input placeholder="Supplier name" {...field("name")} />
          </div>
          <div className="space-y-1">
            <Label>Contact Name</Label>
            <Input placeholder="John Smith" {...field("contactName")} />
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <Input placeholder="Reagents, Equipment..." {...field("category")} />
          </div>
          <div className="space-y-1">
            <Label>Email</Label>
            <Input placeholder="contact@supplier.com" type="email" {...field("email")} />
          </div>
          <div className="space-y-1">
            <Label>Phone</Label>
            <Input placeholder="+1 555 000 0000" {...field("phone")} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label>Website</Label>
            <Input placeholder="https://..." {...field("website")} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label>Address</Label>
            <Input placeholder="Street, City, Country" {...field("address")} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label>Notes</Label>
            <Textarea placeholder="Internal notes..." rows={2} {...field("notes")} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={loading}>
            {loading ? "Saving..." : initial ? "Save Changes" : "Add Supplier"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HeaderActions({
  organizationId,
  orgSlug,
  onAdded,
}: {
  organizationId: string;
  orgSlug: string;
  onAdded: (s: SupplierWithDetails) => void;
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
        Add Supplier
      </Button>
      <SupplierFormDialog
        open={open}
        onOpenChange={setOpen}
        organizationId={organizationId}
        orgSlug={orgSlug}
        onSave={onAdded}
      />
    </>,
    container,
  );
}

export function SuppliersView({
  suppliers: initialSuppliers,
  organizationId,
  orgSlug,
}: {
  suppliers: SupplierWithDetails[];
  organizationId: string;
  orgSlug: string;
}) {
  const [suppliers, setSuppliers] = React.useState(initialSuppliers);
  const [search, setSearch] = React.useState("");
  const [editTarget, setEditTarget] = React.useState<SupplierWithDetails | null>(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteId, setDeleteId] = React.useState<string | null>(null);
  const [deleteWarning, setDeleteWarning] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    if (!search) return suppliers;
    const lower = search.toLowerCase();
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(lower) ||
        s.category?.toLowerCase().includes(lower) ||
        s.contactName?.toLowerCase().includes(lower),
    );
  }, [suppliers, search]);

  const handleEdit = (s: SupplierWithDetails) => {
    setEditTarget(s);
    setEditOpen(true);
  };

  const handleDeleteConfirm = (s: SupplierWithDetails) => {
    setDeleteId(s.id);
    setDeleteWarning(
      s.stockItems.length > 0
        ? `This supplier is linked to ${s.stockItems.length} stock item(s). Deletion is blocked.`
        : null,
    );
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const result = await deleteSupplierAction(deleteId, orgSlug);
    if (result.success) {
      setSuppliers((prev) => prev.filter((s) => s.id !== deleteId));
      toast.success("Supplier deleted");
    } else {
      toast.error(result.error ?? "Failed to delete");
    }
    setDeleteId(null);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions
        organizationId={organizationId}
        orgSlug={orgSlug}
        onAdded={(s) => setSuppliers((prev) => [s, ...prev])}
      />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Suppliers</h1>
        <p className="text-sm text-muted-foreground">
          Vendor and supplier directory for your lab.
        </p>
      </div>

      <div className="relative w-full sm:w-64">
        <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search suppliers..."
          className="pl-9 h-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          {suppliers.length === 0
            ? "No suppliers added yet. Add your first supplier to get started."
            : "No suppliers match your search."}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((s) => (
            <Card key={s.id} className="shadow-none border-muted/60 hover:bg-muted/30 transition-colors">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-md bg-muted text-muted-foreground">
                      <IconBuilding className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <CardTitle className="text-sm">{s.name}</CardTitle>
                      {s.contactName && (
                        <CardDescription className="text-xs">{s.contactName}</CardDescription>
                      )}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <IconDots className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleEdit(s)}>
                        <IconPencil className="h-4 w-4 mr-2" />
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => handleDeleteConfirm(s)}
                      >
                        <IconTrash className="h-4 w-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-1.5">
                  {s.category && <Badge variant="secondary" className="text-xs">{s.category}</Badge>}
                  {s.email && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <IconMail className="h-3 w-3" />
                      {s.email}
                    </div>
                  )}
                  {s.phone && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <IconPhone className="h-3 w-3" />
                      {s.phone}
                    </div>
                  )}
                  {s.website && (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <IconWorld className="h-3 w-3" />
                      <span className="truncate max-w-[180px]">{s.website}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-muted-foreground">
                      {s.stockItems.length} stock item{s.stockItems.length !== 1 ? "s" : ""}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {format(new Date(s.createdAt), "PP")}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <SupplierFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        initial={editTarget}
        organizationId={organizationId}
        orgSlug={orgSlug}
        onSave={(updated) =>
          setSuppliers((prev) =>
            prev.map((s) => (s.id === updated.id ? updated : s)),
          )
        }
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Supplier?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteWarning ?? "This supplier will be permanently deleted."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {!deleteWarning && (
              <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
