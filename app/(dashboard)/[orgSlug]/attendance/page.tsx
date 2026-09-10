import { guardLabWide } from "@/src/lib/auth/page-guard";
import {
  getOpenTimeEntry,
  getOpenTimeEntriesForOrg,
  getTimeEntriesForUser,
  getTimeEntriesForOrg,
} from "@/src/lib/db/queries/time-entries";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { AttendanceView } from "@/src/components/attendance/attendance-view";

export default async function AttendancePage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Attendance is the laboratory's own record — a research collaborator is
  // sent back to their project list rather than shown it.
  const ctx = await guardLabWide(orgSlug);
  const isAdmin = ctx.role === "owner" || ctx.role === "admin";

  const [openEntry, myEntries, orgEntries, openOrgEntries, members] = await Promise.all([
    getOpenTimeEntry(ctx.organizationId, ctx.userId),
    getTimeEntriesForUser(ctx.organizationId, ctx.userId, { limit: 50 }),
    isAdmin ? getTimeEntriesForOrg(ctx.organizationId, { limit: 500 }) : Promise.resolve([]),
    isAdmin ? getOpenTimeEntriesForOrg(ctx.organizationId) : Promise.resolve([]),
    isAdmin ? getMembersByOrg(ctx.organizationId) : Promise.resolve([]),
  ]);

  return (
    <AttendanceView
      orgSlug={orgSlug}
      isAdmin={isAdmin}
      currentUser={{ id: ctx.userId, name: ctx.userName, email: ctx.userEmail }}
      initialOpenEntry={openEntry ?? null}
      initialMyEntries={myEntries}
      initialOrgEntries={orgEntries as any}
      initialOpenOrgEntries={openOrgEntries as any}
      members={members as any}
    />
  );
}
