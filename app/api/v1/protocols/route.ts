import { NextRequest, NextResponse } from "next/server";
import { authenticateApiRequest } from "@/app/api/v1/auth";
import { db } from "@/src/lib/db";
import { protocolTemplate } from "@/src/lib/db/schema";
import { eq, or, desc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  const { error, status, org } = await authenticateApiRequest(req, "protocols:read");
  if (error || !org) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const protocols = await db.query.protocolTemplate.findMany({
      where: or(
        eq(protocolTemplate.organizationId, org.id),
        eq(protocolTemplate.isGlobal, true)
      ),
      orderBy: desc(protocolTemplate.updatedAt),
      with: {
        creator: { columns: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json({
      data: protocols,
      meta: { count: protocols.length, orgSlug: org.slug },
    });
  } catch (err) {
    console.error("v1/protocols GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
