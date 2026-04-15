import { NextRequest, NextResponse } from "next/server";
import { authenticateApiRequest } from "@/app/api/v1/auth";
import { db } from "@/src/lib/db";
import { notebook, project } from "@/src/lib/db/schema";
import { eq, desc, and } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const { error, status, org } = await authenticateApiRequest(req, "notebooks:read");
  if (error || !org) {
    return NextResponse.json({ error }, { status });
  }

  try {
    // Get all projects for this org
    const orgProjects = await db.query.project.findMany({
      where: eq(project.organizationId, org.id),
      columns: { id: true },
    });
    const projectIds = orgProjects.map((p) => p.id);

    let notebooks: unknown[] = [];
    if (projectIds.length > 0) {
      const allNotebooks = await Promise.all(
        projectIds.map((pid) =>
          db.query.notebook.findMany({
            where: and(
              eq(notebook.projectId, pid),
              eq(notebook.isArchived, false)
            ),
            orderBy: desc(notebook.updatedAt),
            with: {
              creator: { columns: { id: true, name: true, email: true } },
              project: { columns: { id: true, name: true } },
            },
          })
        )
      );
      notebooks = allNotebooks.flat();
    }

    return NextResponse.json({
      data: notebooks,
      meta: { count: notebooks.length, orgSlug: org.slug },
    });
  } catch (err) {
    console.error("v1/notebooks GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
