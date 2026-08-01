import { notFound } from "next/navigation";
import { db } from "@/src/lib/db";
import { notebook } from "@/src/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { TemplateContentEditor } from "@/src/components/notebooks/template-content-editor";
import { guardResource } from "@/src/lib/auth/page-guard";

export default async function TemplateEditorPage({
  params,
}: {
  params: Promise<{ orgSlug: string; templateId: string }>;
}) {
  const { orgSlug, templateId } = await params;

  // Notebook templates are notebooks, so ownership resolves through the
  // notebook's project to the organization.
  await guardResource("notebook", templateId, orgSlug);

  const [template] = await db
    .select()
    .from(notebook)
    .where(and(eq(notebook.id, templateId), eq(notebook.isTemplate, true)))
    .limit(1);

  if (!template) notFound();

  return (
    <TemplateContentEditor
      template={template}
      orgSlug={orgSlug}
    />
  );
}
