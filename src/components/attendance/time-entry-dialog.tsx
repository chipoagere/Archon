"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { updateTimeEntryAction, createTimeEntryForUserAction } from "@/src/lib/actions/time-entries";
import type { TimeEntry } from "@/src/types";

type EntryUser = { id: string; name: string; email: string; image?: string | null };
type TimeEntryWithUserRow = TimeEntry & { user: EntryUser };
type OrgMember = { user: EntryUser };

function toLocalInput(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

interface TimeEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  members: OrgMember[];
  initial: TimeEntryWithUserRow | null;
  onSave: (entry: TimeEntryWithUserRow) => void;
}

export function TimeEntryDialog({
  open,
  onOpenChange,
  orgSlug,
  members,
  initial,
  onSave,
}: TimeEntryDialogProps) {
  const isEdit = !!initial;

  const [userId, setUserId] = React.useState("");
  const [clockInAt, setClockInAt] = React.useState("");
  const [clockOutAt, setClockOutAt] = React.useState("");
  const [note, setNote] = React.useState("");
  const [clockOutNote, setClockOutNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setUserId(initial?.userId ?? members[0]?.user.id ?? "");
    setClockInAt(toLocalInput(initial ? new Date(initial.clockInAt) : new Date()));
    setClockOutAt(initial?.clockOutAt ? toLocalInput(new Date(initial.clockOutAt)) : "");
    setNote(initial?.clockInNote ?? "");
    setClockOutNote(initial?.clockOutNote ?? "");
  }, [open, initial, members]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!clockInAt) {
      toast.error("Clock-in time is required");
      return;
    }
    if (!isEdit && !userId) {
      toast.error("Select an employee");
      return;
    }
    if (clockOutAt && new Date(clockOutAt) <= new Date(clockInAt)) {
      toast.error("Clock-out must be after clock-in");
      return;
    }

    setSaving(true);
    try {
      if (isEdit && initial) {
        const result = await updateTimeEntryAction(initial.id, orgSlug, {
          clockInAt: new Date(clockInAt).toISOString(),
          clockOutAt: clockOutAt ? new Date(clockOutAt).toISOString() : null,
          note,
          clockOutNote,
        });
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        onSave({ ...(result.data as TimeEntry), user: initial.user });
        toast.success("Entry updated");
      } else {
        const result = await createTimeEntryForUserAction(orgSlug, {
          userId,
          clockInAt: new Date(clockInAt).toISOString(),
          clockOutAt: clockOutAt ? new Date(clockOutAt).toISOString() : undefined,
          note,
        });
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        const user = members.find((m) => m.user.id === userId)?.user;
        if (user) onSave({ ...(result.data as TimeEntry), user });
        toast.success("Entry added");
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Attendance Entry" : "Add Attendance Entry"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Corrects the record for this shift. The change is written to the audit trail."
              : "Backfill a shift someone forgot to clock — for example a missed clock-in."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isEdit && (
            <div className="space-y-1.5">
              <Label htmlFor="entry-user">Employee *</Label>
              <Select value={userId} onValueChange={setUserId}>
                <SelectTrigger id="entry-user">
                  <SelectValue placeholder="Select an employee" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.user.id} value={m.user.id}>
                      {m.user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="entry-clockin">Clock In *</Label>
              <Input
                id="entry-clockin"
                type="datetime-local"
                value={clockInAt}
                onChange={(e) => setClockInAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="entry-clockout">Clock Out</Label>
              <Input
                id="entry-clockout"
                type="datetime-local"
                value={clockOutAt}
                onChange={(e) => setClockOutAt(e.target.value)}
              />
              <p className="text-[10px] text-muted-foreground">Leave blank to keep the shift open.</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="entry-note">Note</Label>
            <Input
              id="entry-note"
              placeholder="e.g. forgot to clock in, added by admin"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save Changes" : "Add Entry"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
