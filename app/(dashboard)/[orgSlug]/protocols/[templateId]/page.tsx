import { notFound, redirect } from "next/navigation";
import { getProtocolTemplate } from "@/src/lib/db/queries/protocol-templates";
import { ProtocolReader } from "@/src/components/protocols/protocol-reader";
import { guardResource } from "@/src/lib/auth/page-guard";
import { logAuditEvent } from "@/src/lib/actions/audit";

/**
 * Read view for a protocol. Editing lives at `/protocols/[templateId]/edit`.
 */
export default async function ProtocolTemplatePage({
  params,
}: {
  params: Promise<{ orgSlug: string; templateId: string }>;
}) {
  const { orgSlug, templateId } = await params;

  // "new" was previously handled here; it is now the editor's own route.
  if (templateId === "new") redirect(`/${orgSlug}/protocols/new/edit`);

  const ctx = await guardResource("protocolTemplate", templateId, orgSlug);

  const template = await getProtocolTemplate(templateId);
  if (!template) notFound();

  await logAuditEvent({
    action: "VIEW",
    resourceType: "PROTOCOL_TEMPLATE",
    resourceId: templateId,
    organizationId: ctx.organizationId,
    metadata: { name: template.name },
  });

  return <ProtocolReader template={template} orgSlug={orgSlug} />;
}
