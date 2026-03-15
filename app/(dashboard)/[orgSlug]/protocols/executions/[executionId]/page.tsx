import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getProtocolExecution } from "@/src/lib/db/queries/protocol-executions";
import { ProtocolExecutionView } from "@/src/components/protocols/protocol-execution";

export default async function ProtocolExecutionPage({
  params,
}: {
  params: Promise<{ orgSlug: string; executionId: string }>;
}) {
  const { orgSlug, executionId } = await params;
  const session = await getSession();

  if (!session) redirect("/login");

  const execution = await getProtocolExecution(executionId);
  if (!execution) notFound();

  return <ProtocolExecutionView execution={execution} orgSlug={orgSlug} />;
}
