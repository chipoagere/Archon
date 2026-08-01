import { notFound } from "next/navigation";
import { getProtocolExecution } from "@/src/lib/db/queries/protocol-executions";
import { ProtocolExecutionView } from "@/src/components/protocols/protocol-execution";
import { guardResource } from "@/src/lib/auth/page-guard";

export default async function ProtocolExecutionPage({
  params,
}: {
  params: Promise<{ orgSlug: string; executionId: string }>;
}) {
  const { orgSlug, executionId } = await params;

  // Protocol executions carry raw experimental results; ownership must be
  // proven, not inferred from possession of the id.
  await guardResource("protocolExecution", executionId, orgSlug);

  const execution = await getProtocolExecution(executionId);
  if (!execution) notFound();

  return <ProtocolExecutionView execution={execution} orgSlug={orgSlug} />;
}
