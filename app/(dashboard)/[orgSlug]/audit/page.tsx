import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getAuditLogs } from "@/src/lib/db/queries/audit";
import { AuditLogView } from "@/src/components/dashboard/audit-log-view";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getMember } from "@/src/lib/db/queries/members";

export default async function AuditPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  // Fetch organization-specific role
  const currentMember = await getMember(organization.id, session.user.id);
  const role = currentMember?.role;

  // Security check: Only admins/owners of this organization can see audit logs
  if (role !== "admin" && role !== "owner") {
    redirect(`/${orgSlug}`);
  }

  const logs = await getAuditLogs(organization.id);

  return (
    <AuditLogView logs={logs} />
  );
}
