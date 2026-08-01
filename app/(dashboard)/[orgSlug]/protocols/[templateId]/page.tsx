import { notFound } from "next/navigation";
import { getProtocolTemplate } from "@/src/lib/db/queries/protocol-templates";
import { TemplateEditor } from "@/src/components/protocols/template-editor";
import { guardOrg, guardResource } from "@/src/lib/auth/page-guard";

export default async function ProtocolTemplatePage({
  params,
}: {
  params: Promise<{ orgSlug: string; templateId: string }>;
}) {
  const { orgSlug, templateId } = await params;

  // "new" is the create route — only organization membership is required.
  if (templateId === "new") {
    const ctx = await guardOrg(orgSlug);
    return <TemplateEditor organizationId={ctx.organizationId} orgSlug={orgSlug} />;
  }

  const ctx = await guardResource("protocolTemplate", templateId, orgSlug);

  const template = await getProtocolTemplate(templateId);
  if (!template) notFound();

  return (
    <TemplateEditor
      template={template}
      organizationId={ctx.organizationId}
      orgSlug={orgSlug}
    />
  );
}
