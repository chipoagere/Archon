import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProtocolTemplate } from "@/src/lib/db/queries/protocol-templates";
import { TemplateEditor } from "@/src/components/protocols/template-editor";

export default async function ProtocolTemplatePage({
  params,
}: {
  params: Promise<{ orgSlug: string; templateId: string }>;
}) {
  const { orgSlug, templateId } = await params;
  const session = await getSession();

  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  // "new" means create new template
  if (templateId === "new") {
    return (
      <TemplateEditor
        organizationId={organization.id}
        orgSlug={orgSlug}
      />
    );
  }

  const template = await getProtocolTemplate(templateId);
  if (!template) notFound();

  return (
    <TemplateEditor
      template={template}
      organizationId={organization.id}
      orgSlug={orgSlug}
    />
  );
}
