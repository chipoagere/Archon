import { db } from "..";
import { sample, sampleStage } from "../schema";
import { eq, desc, and, ilike, or, isNull } from "drizzle-orm";
import { NewSample, NewSampleStage } from "@/src/types";

/**
 * Every sample in a research, or only those in one folder.
 *
 * `folderId` is a three-state argument on purpose: `undefined` means "do not
 * filter", `null` means "the unfiled ones", and a string means that folder.
 * Collapsing the first two would make it impossible to ask for the samples that
 * still need filing, which is the question a laboratory adopting folders asks
 * most.
 */
export async function getProjectSamples(
  projectId: string,
  folderId?: string | null,
) {
  return await db.query.sample.findMany({
    where:
      folderId === undefined
        ? eq(sample.projectId, projectId)
        : and(
            eq(sample.projectId, projectId),
            folderId === null ? isNull(sample.folderId) : eq(sample.folderId, folderId),
          ),
    orderBy: desc(sample.updatedAt),
    with: {
      workflow: true,
      creator: true,
      assignee: true,
      stages: true,
      folder: true,
    },
  });
}

export async function getSampleWithStages(sampleId: string) {
  return await db.query.sample.findFirst({
    where: eq(sample.id, sampleId),
    with: {
      workflow: true,
      creator: true,
      stages: {
        with: {
          attachments: true,
          starter: true,
          completer: true,
          protocolExecutions: {
            with: {
              template: true,
              executor: true,
            },
          },
          sopCompletions: {
            with: {
              sop: true,
              user: true,
            },
          },
        },
      },
    },
  });
}

export async function getSamplesByStage(projectId: string, stageKey: string) {
  return await db.query.sample.findMany({
    where: and(
      eq(sample.projectId, projectId),
      eq(sample.currentStage, stageKey),
    ),
    orderBy: desc(sample.updatedAt),
    with: {
      workflow: true,
      creator: true,
      assignee: true,
      stages: true,
    },
  });
}

export async function searchSamples(projectId: string, query: string) {
  return await db.query.sample.findMany({
    where: and(
      eq(sample.projectId, projectId),
      or(
        ilike(sample.externalId, `%${query}%`),
      ),
    ),
    orderBy: desc(sample.updatedAt),
    with: {
      workflow: true,
      creator: true,
      assignee: true,
      stages: true,
    },
  });
}

export async function createSample(data: NewSample) {
  const [newSample] = await db.insert(sample).values(data).returning();
  return newSample;
}

export async function createSampleStages(data: NewSampleStage[]) {
  return await db.insert(sampleStage).values(data).returning();
}

export async function updateSample(
  id: string,
  data: Partial<Pick<NewSample, "currentStage" | "status" | "metadata" | "assignedTo">>,
) {
  const [updated] = await db
    .update(sample)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(sample.id, id))
    .returning();
  return updated;
}

export async function updateSampleStage(
  id: string,
  data: Partial<
    Pick<NewSampleStage, "status" | "data" | "notes" | "startedBy" | "startedAt" | "completedBy" | "completedAt">
  >,
) {
  const [updated] = await db
    .update(sampleStage)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(sampleStage.id, id))
    .returning();
  return updated;
}

export async function getSampleStage(sampleId: string, stageKey: string) {
  return await db.query.sampleStage.findFirst({
    where: and(
      eq(sampleStage.sampleId, sampleId),
      eq(sampleStage.stageKey, stageKey),
    ),
    with: {
      attachments: true,
      starter: true,
      completer: true,
    },
  });
}

export async function deleteSample(id: string) {
  return await db.delete(sample).where(eq(sample.id, id));
}
