import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { getMember } from "@/src/lib/db/queries/members";
import { resolveResourceOrg } from "@/src/lib/auth/access";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const notebookId = req.nextUrl.searchParams.get("notebookId");
  if (!notebookId) return NextResponse.json({ error: "notebookId required" }, { status: 400 });

  // Tenant check first: without it, any signed-in user could list another
  // organization's attachment filenames and storage paths by guessing a
  // notebook id.
  const organizationId = await resolveResourceOrg("notebook", notebookId);
  if (!organizationId) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const membership = await getMember(organizationId, session.user.id);
  if (!membership) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const attachments = await db.query.attachment.findMany({
    where: eq(attachment.notebookId, notebookId),
    orderBy: (a, { asc }) => asc(a.createdAt),
  });

  return NextResponse.json({ attachments });
}
