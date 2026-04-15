import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/src/lib/auth/get-session";
import { db } from "@/src/lib/db";
import { attachment } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const notebookId = req.nextUrl.searchParams.get("notebookId");
  if (!notebookId) return NextResponse.json({ error: "notebookId required" }, { status: 400 });

  const attachments = await db.query.attachment.findMany({
    where: eq(attachment.notebookId, notebookId),
    orderBy: (a, { asc }) => asc(a.createdAt),
  });

  return NextResponse.json({ attachments });
}
