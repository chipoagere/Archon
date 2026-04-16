import { redirect } from "next/navigation";

export default async function ApiKeysPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  redirect(`/${orgSlug}/settings/integrations`);
}
