import { NextRequest, NextResponse } from "next/server";
import { authenticateApiRequest } from "@/app/api/v1/auth";
import { db } from "@/src/lib/db";
import { sample, project } from "@/src/lib/db/schema";
import { eq, desc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const { error, status, org } = await authenticateApiRequest(req, "samples:read");
  if (error || !org) {
    return NextResponse.json({ error }, { status });
  }

  try {
    // Get all projects for this org, then samples for each project
    const orgProjects = await db.query.project.findMany({
      where: eq(project.organizationId, org.id),
    });
    const projectIds = orgProjects.map((p) => p.id);

    let samples: unknown[] = [];
    if (projectIds.length > 0) {
      // Fetch samples for all org projects
      const allSamples = await Promise.all(
        projectIds.map((pid) =>
          db.query.sample.findMany({
            where: eq(sample.projectId, pid),
            orderBy: desc(sample.updatedAt),
            with: {
              workflow: { columns: { id: true, name: true } },
              creator: { columns: { id: true, name: true, email: true } },
              assignee: { columns: { id: true, name: true, email: true } },
            },
          })
        )
      );
      samples = allSamples.flat();
    }

    return NextResponse.json({
      data: samples,
      meta: { count: samples.length, orgSlug: org.slug },
    });
  } catch (err) {
    console.error("v1/samples GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { error, status, org } = await authenticateApiRequest(req, "samples:write");
  if (error || !org) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const body = await req.json();
    const { externalId, projectId, workflowId, currentStage, metadata, assignedTo } = body;

    if (!externalId || !projectId || !workflowId || !currentStage) {
      return NextResponse.json(
        { error: "externalId, projectId, workflowId, and currentStage are required" },
        { status: 400 }
      );
    }

    // Verify project belongs to org
    const proj = await db.query.project.findFirst({
      where: eq(project.id, projectId),
    });
    if (!proj || proj.organizationId !== org.id) {
      return NextResponse.json(
        { error: "Project not found in this organization" },
        { status: 404 }
      );
    }

    const [created] = await db
      .insert(sample)
      .values({
        id: crypto.randomUUID(),
        externalId,
        projectId,
        workflowId,
        currentStage,
        status: "IN_PROGRESS",
        metadata: metadata ?? {},
        assignedTo: assignedTo ?? null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return NextResponse.json(
      { data: created, meta: { orgSlug: org.slug } },
      { status: 201 }
    );
  } catch (err) {
    console.error("v1/samples POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
