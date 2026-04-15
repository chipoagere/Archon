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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { createStorageUnitAction } from "@/src/lib/actions/specimen-archive";

type StorageUnitType =
  | "BUILDING"
  | "ROOM"
  | "CABINET"
  | "FRIDGE"
  | "FREEZER"
  | "SHELF"
  | "RACK"
  | "BOX";

const UNIT_TYPES: { value: StorageUnitType; label: string }[] = [
  { value: "BUILDING", label: "Building" },
  { value: "ROOM", label: "Room" },
  { value: "CABINET", label: "Cabinet" },
  { value: "FRIDGE", label: "Fridge" },
  { value: "FREEZER", label: "Freezer" },
  { value: "SHELF", label: "Shelf" },
  { value: "RACK", label: "Rack" },
  { value: "BOX", label: "Box" },
];

interface FlatUnit {
  id: string;
  name: string;
  type: StorageUnitType;
}

interface CreateStorageUnitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  allUnits: FlatUnit[];
  onSuccess: () => void;
}

export function CreateStorageUnitDialog({
  open,
  onOpenChange,
  orgSlug,
  allUnits,
  onSuccess,
}: CreateStorageUnitDialogProps) {
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<StorageUnitType | "">("");
  const [parentId, setParentId] = React.useState("none");
  const [location, setLocation] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [capacity, setCapacity] = React.useState("");
  const [temperature, setTemperature] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName("");
      setType("");
      setParentId("none");
      setLocation("");
      setDescription("");
      setCapacity("");
      setTemperature("");
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { toast.error("Name is required"); return; }
    if (!type) { toast.error("Type is required"); return; }

    setSaving(true);
    try {
      const result = await createStorageUnitAction(orgSlug, {
        name: name.trim(),
        type,
        parentId: parentId === "none" ? null : parentId,
        location: location.trim() || null,
        description: description.trim() || null,
        capacity: capacity ? Number(capacity) : null,
        temperature: temperature.trim() || null,
      });

      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success("Storage unit created");
        onSuccess();
        onOpenChange(false);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create Storage Unit</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="unit-name">Name *</Label>
              <Input
                id="unit-name"
                placeholder="e.g. Freezer A, Shelf 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Type *</Label>
              <Select value={type} onValueChange={(v) => setType(v as StorageUnitType)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {UNIT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Parent Unit</Label>
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger>
                  <SelectValue placeholder="None (top level)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (top level)</SelectItem>
                  {allUnits.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} ({u.type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="unit-location">Location</Label>
              <Input
                id="unit-location"
                placeholder="e.g. Lab B, North Wall"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unit-capacity">Capacity</Label>
              <Input
                id="unit-capacity"
                type="number"
                min={0}
                placeholder="Max specimens"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="unit-temperature">Temperature</Label>
              <Input
                id="unit-temperature"
                placeholder="e.g. -20°C, 4°C"
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
              />
            </div>

            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="unit-description">Description</Label>
              <Textarea
                id="unit-description"
                rows={2}
                placeholder="Optional notes about this unit"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating..." : "Create Unit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
