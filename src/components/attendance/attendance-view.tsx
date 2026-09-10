"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  IconClock,
  IconClockPlay,
  IconClockPause,
  IconDownload,
  IconPlus,
  IconPencil,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import {
  clockInAction,
  clockOutAction,
  deleteTimeEntryAction,
  exportTimeEntriesAction,
} from "@/src/lib/actions/time-entries";
import { TimeEntryDialog } from "./time-entry-dialog";
import type { TimeEntry } from "@/src/types";

// ─── Types ────────────────────────────────────────────────────────────────────

type EntryUser = { id: string; name: string; email: string; image?: string | null };
type TimeEntryWithUserRow = TimeEntry & { user: EntryUser };
type OrgMember = { user: EntryUser };

interface AttendanceViewProps {
  orgSlug: string;
  isAdmin: boolean;
  currentUser: { id: string; name: string; email: string };
  initialOpenEntry: TimeEntry | null;
  initialMyEntries: TimeEntry[];
  initialOrgEntries: TimeEntryWithUserRow[];
  initialOpenOrgEntries: TimeEntryWithUserRow[];
  members: OrgMember[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || "?";
}

// ─── Clock widget ─────────────────────────────────────────────────────────────

function ClockWidget({
  orgSlug,
  openEntry,
  onClockedIn,
  onClockedOut,
}: {
  orgSlug: string;
  openEntry: TimeEntry | null;
  onClockedIn: (entry: TimeEntry) => void;
  onClockedOut: (entry: TimeEntry) => void;
}) {
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [nowTick, setNowTick] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!openEntry) return;
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [openEntry]);

  const elapsedMinutes = openEntry
    ? Math.max(0, Math.floor((nowTick - new Date(openEntry.clockInAt).getTime()) / 60_000))
    : 0;

  async function handleClockIn() {
    setBusy(true);
    const result = await clockInAction(orgSlug, note.trim() || undefined);
    setBusy(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    setNote("");
    onClockedIn(result.data as TimeEntry);
    toast.success("Clocked in");
  }

  async function handleClockOut() {
    setBusy(true);
    const result = await clockOutAction(orgSlug, note.trim() || undefined);
    setBusy(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    setNote("");
    onClockedOut(result.data as TimeEntry);
    toast.success("Clocked out");
  }

  return (
    <Card className="shadow-none border-muted/60">
      <CardContent className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 py-5">
        <div className="flex items-center gap-4">
          <div
            className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
              openEntry ? "bg-green-500/10 text-green-600" : "bg-muted text-muted-foreground"
            }`}
          >
            {openEntry ? <IconClockPlay className="size-5" /> : <IconClock className="size-5" />}
          </div>
          <div>
            {openEntry ? (
              <>
                <p className="text-sm font-semibold text-foreground">
                  Clocked in since {format(new Date(openEntry.clockInAt), "HH:mm")}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {formatDuration(elapsedMinutes)} on the clock today
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-foreground">You&apos;re clocked out</p>
                <p className="text-xs text-muted-foreground">Clock in to start recording your shift.</p>
              </>
            )}
          </div>
        </div>

        <div className="flex w-full md:w-auto items-center gap-2">
          <Input
            placeholder={openEntry ? "Note (optional)" : "Note, e.g. on-site / remote"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="h-9 text-sm w-full md:w-56"
          />
          {openEntry ? (
            <Button onClick={handleClockOut} disabled={busy} variant="destructive" className="h-9 gap-2 shrink-0">
              <IconClockPause className="size-4" />
              {busy ? "Clocking out..." : "Clock Out"}
            </Button>
          ) : (
            <Button onClick={handleClockIn} disabled={busy} className="h-9 gap-2 shrink-0">
              <IconClockPlay className="size-4" />
              {busy ? "Clocking in..." : "Clock In"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ─── My timesheet table ───────────────────────────────────────────────────────

function MyTimesheetTable({ entries }: { entries: TimeEntry[] }) {
  return (
    <div className="rounded-md border border-muted/60 bg-background overflow-hidden shadow-none">
      <Table>
        <TableHeader className="bg-muted/30">
          <TableRow className="hover:bg-transparent border-muted/60">
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Date</TableHead>
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Clock In</TableHead>
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Clock Out</TableHead>
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Duration</TableHead>
            <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Note</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.length ? (
            entries.map((e) => (
              <TableRow key={e.id} className="hover:bg-muted/20 border-muted/60">
                <TableCell className="py-2.5 text-xs font-medium">
                  {format(new Date(e.clockInAt), "MMM d, yyyy")}
                </TableCell>
                <TableCell className="py-2.5 text-xs tabular-nums">
                  {format(new Date(e.clockInAt), "HH:mm")}
                </TableCell>
                <TableCell className="py-2.5 text-xs tabular-nums">
                  {e.clockOutAt ? (
                    format(new Date(e.clockOutAt), "HH:mm")
                  ) : (
                    <Badge variant="secondary" className="text-[9px] font-bold uppercase">
                      Open
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="py-2.5 text-xs tabular-nums">{formatDuration(e.durationMinutes)}</TableCell>
                <TableCell className="py-2.5 text-xs text-muted-foreground truncate max-w-[220px]">
                  {e.clockInNote || e.clockOutNote || "—"}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center text-sm text-muted-foreground italic">
                No shifts recorded yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

// ─── Team attendance (admin) ──────────────────────────────────────────────────

function TeamAttendanceTable({
  orgSlug,
  entries,
  members,
  onChanged,
}: {
  orgSlug: string;
  entries: TimeEntryWithUserRow[];
  members: OrgMember[];
  onChanged: (entries: TimeEntryWithUserRow[]) => void;
}) {
  const [memberFilter, setMemberFilter] = React.useState<string>("all");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TimeEntryWithUserRow | null>(null);
  const [isExporting, setIsExporting] = React.useState(false);

  const filtered = React.useMemo(
    () => (memberFilter === "all" ? entries : entries.filter((e) => e.userId === memberFilter)),
    [entries, memberFilter],
  );

  async function handleDelete(id: string) {
    const result = await deleteTimeEntryAction(id, orgSlug);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    onChanged(entries.filter((e) => e.id !== id));
    toast.success("Entry deleted");
  }

  async function handleExport() {
    setIsExporting(true);
    const result = await exportTimeEntriesAction(orgSlug);
    setIsExporting(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    const blob = new Blob([result.data], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${format(new Date(), "yyyy-MM-dd")}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    toast.success("Attendance exported");
  }

  function handleSaved(entry: TimeEntryWithUserRow) {
    const exists = entries.some((e) => e.id === entry.id);
    onChanged(exists ? entries.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...entries]);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <Select value={memberFilter} onValueChange={setMemberFilter}>
          <SelectTrigger className="h-8 w-[200px] text-xs shadow-none border-muted/60">
            <IconUsers className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
            <SelectValue placeholder="All staff" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All staff</SelectItem>
            {members.map((m) => (
              <SelectItem key={m.user.id} value={m.user.id} className="text-xs">
                {m.user.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 shadow-none text-xs"
            onClick={handleExport}
            disabled={isExporting}
          >
            <IconDownload className="size-3.5" />
            {isExporting ? "Exporting..." : "Export CSV"}
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1.5 shadow-none text-xs"
            onClick={() => {
              setEditing(null);
              setDialogOpen(true);
            }}
          >
            <IconPlus className="size-3.5" />
            Add Entry
          </Button>
        </div>
      </div>

      <div className="rounded-md border border-muted/60 bg-background overflow-hidden shadow-none">
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow className="hover:bg-transparent border-muted/60">
              <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Employee</TableHead>
              <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Clock In</TableHead>
              <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Clock Out</TableHead>
              <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Duration</TableHead>
              <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">Note</TableHead>
              <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length ? (
              filtered.map((e) => (
                <TableRow key={e.id} className="hover:bg-muted/20 border-muted/60">
                  <TableCell className="py-2.5">
                    <div className="flex items-center gap-2">
                      <Avatar className="h-6 w-6 rounded-md">
                        <AvatarImage src={e.user.image || undefined} />
                        <AvatarFallback className="text-[9px] rounded-md">{initials(e.user.name)}</AvatarFallback>
                      </Avatar>
                      <span className="text-xs font-medium truncate max-w-[140px]">{e.user.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="py-2.5 text-xs tabular-nums">
                    {format(new Date(e.clockInAt), "MMM d, HH:mm")}
                  </TableCell>
                  <TableCell className="py-2.5 text-xs tabular-nums">
                    {e.clockOutAt ? (
                      format(new Date(e.clockOutAt), "MMM d, HH:mm")
                    ) : (
                      <Badge variant="secondary" className="text-[9px] font-bold uppercase">
                        Open
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="py-2.5 text-xs tabular-nums">{formatDuration(e.durationMinutes)}</TableCell>
                  <TableCell className="py-2.5 text-xs text-muted-foreground truncate max-w-[180px]">
                    {e.clockInNote || e.clockOutNote || "—"}
                  </TableCell>
                  <TableCell className="py-2.5 text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => {
                          setEditing(e);
                          setDialogOpen(true);
                        }}
                      >
                        <IconPencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-destructive hover:text-destructive"
                        onClick={() => handleDelete(e.id)}
                      >
                        <IconTrash className="size-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="h-24 text-center text-sm text-muted-foreground italic">
                  No attendance recorded yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <TimeEntryDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        orgSlug={orgSlug}
        members={members}
        initial={editing}
        onSave={handleSaved}
      />
    </div>
  );
}

// ─── Main view ────────────────────────────────────────────────────────────────

export function AttendanceView({
  orgSlug,
  isAdmin,
  currentUser,
  initialOpenEntry,
  initialMyEntries,
  initialOrgEntries,
  initialOpenOrgEntries,
  members,
}: AttendanceViewProps) {
  const [openEntry, setOpenEntry] = React.useState(initialOpenEntry);
  const [myEntries, setMyEntries] = React.useState(initialMyEntries);
  const [orgEntries, setOrgEntries] = React.useState(initialOrgEntries);
  const [openOrgEntries, setOpenOrgEntries] = React.useState(initialOpenOrgEntries);

  function handleClockedIn(entry: TimeEntry) {
    setOpenEntry(entry);
    setMyEntries((prev) => [entry, ...prev]);
    if (isAdmin) {
      const row: TimeEntryWithUserRow = { ...entry, user: currentUser };
      setOrgEntries((prev) => [row, ...prev]);
      setOpenOrgEntries((prev) => [row, ...prev]);
    }
  }

  function handleClockedOut(entry: TimeEntry) {
    setOpenEntry(null);
    setMyEntries((prev) => prev.map((e) => (e.id === entry.id ? entry : e)));
    if (isAdmin) {
      setOrgEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, ...entry } : e)));
      setOpenOrgEntries((prev) => prev.filter((e) => e.id !== entry.id));
    }
  }

  function handleOrgEntriesChanged(next: TimeEntryWithUserRow[]) {
    setOrgEntries(next);
    setOpenOrgEntries(next.filter((e) => !e.clockOutAt));
    if (currentUser) {
      const mine = next.find((e) => e.userId === currentUser.id && !e.clockOutAt);
      // Reflects an admin correction made to the caller's own open entry.
      if (!mine && openEntry) setOpenEntry(null);
    }
  }

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Attendance</h1>
        <p className="text-xs text-muted-foreground">
          Clock in and out for the day, and keep an auditable record of hours worked.
        </p>
      </div>

      <ClockWidget
        orgSlug={orgSlug}
        openEntry={openEntry}
        onClockedIn={handleClockedIn}
        onClockedOut={handleClockedOut}
      />

      {isAdmin && openOrgEntries.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            On the clock now
          </span>
          {openOrgEntries.map((e) => (
            <Badge key={e.id} variant="secondary" className="gap-1.5 font-normal">
              <span className="size-1.5 rounded-full bg-green-500" />
              {e.user.name} · since {format(new Date(e.clockInAt), "HH:mm")}
            </Badge>
          ))}
        </div>
      )}

      {isAdmin ? (
        <Tabs defaultValue="mine">
          <TabsList>
            <TabsTrigger value="mine">My Timesheet</TabsTrigger>
            <TabsTrigger value="team">Team Attendance</TabsTrigger>
          </TabsList>
          <TabsContent value="mine" className="mt-4">
            <MyTimesheetTable entries={myEntries} />
          </TabsContent>
          <TabsContent value="team" className="mt-4">
            <TeamAttendanceTable
              orgSlug={orgSlug}
              entries={orgEntries}
              members={members}
              onChanged={handleOrgEntriesChanged}
            />
          </TabsContent>
        </Tabs>
      ) : (
        <MyTimesheetTable entries={myEntries} />
      )}
    </div>
  );
}
