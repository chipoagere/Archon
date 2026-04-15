import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { db } from "@/src/lib/db";
import { notebook } from "@/src/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { TemplateContentEditor } from "@/src/components/notebooks/template-content-editor";

export default async function TemplateEditorPage({
  params,
}: {
  params: Promise<{ orgSlug: string; templateId: string }>;
}) {
  const { orgSlug, templateId } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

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
