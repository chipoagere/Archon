import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getAuditLogs } from "@/src/lib/db/queries/audit";
import { getMembersByOrg, getMember } from "@/src/lib/db/queries/members";
import { AuditLogView } from "@/src/components/dashboard/audit-log-view";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";

export default async function AuditPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  const ctx = await guardLabWide(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const currentMember = await getMember(organization.id, ctx.userId);
  const role = currentMember?.role;

  if (role !== "admin" && role !== "owner") {
    redirect(`/${orgSlug}`);
  }

  const [logs, members] = await Promise.all([
    getAuditLogs(organization.id),
    getMembersByOrg(organization.id),
  ]);

  return (
    <AuditLogView logs={logs as any} members={members as any} />
  );
}
