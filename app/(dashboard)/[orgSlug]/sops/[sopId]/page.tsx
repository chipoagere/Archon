import { notFound } from "next/navigation";
import { getSop } from "@/src/lib/db/queries/sops";
import { guardResource } from "@/src/lib/auth/page-guard";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { SopReader } from "@/src/components/sops/sop-reader";

/**
 * Read view for a single SOP.
 *
 * Opening a controlled procedure is an auditable event — ISO/IEC 17025 and
 * Part 11 both expect access to controlled records to be traceable — so the
 * view is logged before the document is rendered.
 */
export default async function SopPage({
  params,
}: {
  params: Promise<{ orgSlug: string; sopId: string }>;
}) {
  const { orgSlug, sopId } = await params;

  const ctx = await guardResource("sop", sopId, orgSlug);

  const sop = await getSop(sopId);
  if (!sop) notFound();

  await logAuditEvent({
    action: "VIEW",
    resourceType: "SOP",
    resourceId: sopId,
    organizationId: ctx.organizationId,
    metadata: { title: sop.title, version: sop.version },
  });

  return <SopReader sop={sop} orgSlug={orgSlug} />;
}
