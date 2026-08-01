import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { db } from "@/src/lib/db";
import { sample, notebook, project, protocolTemplate, member } from "@/src/lib/db/schema";
import { eq, desc, count } from "drizzle-orm";
import { getOrgContext } from "@/src/lib/auth/access";
import { checkRateLimit, LIMITS } from "@/src/lib/security/rate-limit";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { env, isAiEnabled } from "@/src/lib/env";

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const BASE_SYSTEM_PROMPT = `You are Archon Lab Assistant, an intelligent AI assistant for a research laboratory management platform called Archon.

You help lab members with:
- Querying sample status, assignments, and pipeline progress
- Finding and summarizing notebook entries
- Generating protocol templates and SOP checklists
- Lab analytics (who made what, stage distribution, timelines)
- Creating notebook entries
- General lab science questions
- Analysing uploaded documents (protocols, SOPs, research papers) and converting them into structured lab artefacts

You have access to tools to query the live lab database. Use them to give accurate, data-driven answers.

Be concise, professional, and helpful. When showing data, use markdown tables or lists for clarity.
Always specify sample IDs, dates, and names precisely when providing results.`;

function buildSystemPrompt(documentContext?: { text: string; fileName: string }): string {
  if (!documentContext) return BASE_SYSTEM_PROMPT;
  const snippet = documentContext.text.slice(0, 30_000);
  return (
    BASE_SYSTEM_PROMPT +
    `\n\n---\nThe user has uploaded a document: **${documentContext.fileName}**\n\nDocument content:\n${snippet}` +
    (documentContext.text.length > 30_000
      ? `\n\n[Document continues beyond 30,000 characters — only the first portion is shown above.]`
      : "")
  );
}

const tools: Anthropic.Tool[] = [
  {
    name: "get_lab_overview",
    description: "Get a high-level overview of the lab: total samples, notebooks, protocols, and members.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string", description: "Organization slug" },
      },
      required: ["orgSlug"],
    },
  },
  {
    name: "get_samples",
    description: "List samples in the lab with their current stage, status, and assignee. Supports filtering.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string" },
        status: { type: "string", enum: ["IN_PROGRESS", "COMPLETED", "ON_HOLD"], description: "Filter by status" },
        limit: { type: "number", description: "Max results (default 20)" },
      },
      required: ["orgSlug"],
    },
  },
  {
    name: "get_notebooks",
    description: "List recent notebook entries with title, status, project, and author.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string" },
        limit: { type: "number", description: "Max results (default 20)" },
      },
      required: ["orgSlug"],
    },
  },
  {
    name: "get_analytics",
    description: "Get analytics: sample counts by stage, member activity, completion rates.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string" },
      },
      required: ["orgSlug"],
    },
  },
  {
    name: "get_protocols",
    description: "List available protocol templates.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string" },
      },
      required: ["orgSlug"],
    },
  },
  {
    name: "create_notebook_entry",
    description: "Create a new notebook entry in a project.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string" },
        title: { type: "string", description: "Entry title" },
        projectId: { type: "string", description: "Project ID to create entry in" },
        content: { type: "string", description: "Plain text content for the entry" },
      },
      required: ["orgSlug", "title", "projectId"],
    },
  },
  {
    name: "get_projects",
    description: "List projects in the organization.",
    input_schema: {
      type: "object" as const,
      properties: {
        orgSlug: { type: "string" },
      },
      required: ["orgSlug"],
    },
  },
  {
    name: "generate_protocol_from_document",
    description:
      "Generate a structured ProtocolTemplate JSON object from the uploaded document. " +
      "Use the document content that was injected into the system prompt. " +
      "Return a complete protocol with name, description, category, and steps array.",
    input_schema: {
      type: "object" as const,
      properties: {
        name: { type: "string", description: "Protocol name derived from the document" },
        description: { type: "string", description: "Short description of the protocol" },
        category: {
          type: "string",
          description: "Protocol category, e.g. Sample Processing, Safety, Analysis",
        },
        steps: {
          type: "array",
          description: "Ordered list of protocol steps",
          items: {
            type: "object",
            properties: {
              title: { type: "string" },
              description: { type: "string" },
              duration: { type: "string", description: "Estimated duration, e.g. '10 min'" },
              warnings: { type: "string", description: "Safety warnings or notes, if any" },
            },
            required: ["title", "description"],
          },
        },
        materials: {
          type: "array",
          description: "List of required materials / reagents",
          items: { type: "string" },
        },
        safety_notes: { type: "string", description: "Overall safety notes for the protocol" },
      },
      required: ["name", "description", "category", "steps"],
    },
  },
  {
    name: "generate_sop_from_document",
    description:
      "Generate a Standard Operating Procedure (SOP) checklist from the uploaded document. " +
      "Return structured SOP sections with actionable checklist items.",
    input_schema: {
      type: "object" as const,
      properties: {
        title: { type: "string", description: "SOP title" },
        purpose: { type: "string", description: "Purpose / scope of the SOP" },
        sections: {
          type: "array",
          description: "SOP sections, each with a heading and checklist items",
          items: {
            type: "object",
            properties: {
              heading: { type: "string" },
              items: {
                type: "array",
                items: { type: "string" },
                description: "Checklist items for this section",
              },
            },
            required: ["heading", "items"],
          },
        },
        revision_date: { type: "string", description: "ISO date string for the revision date" },
        author: { type: "string", description: "Author or responsible party" },
      },
      required: ["title", "purpose", "sections"],
    },
  },
];

async function executeTool(name: string, input: Record<string, any>, sessionUserId: string): Promise<string> {
  const { orgSlug } = input;

  try {
    const org = await getOrganizationBySlug(orgSlug);
    if (!org) return JSON.stringify({ error: "Organization not found" });

    // Verify the calling user is a member of this org
    const membership = await db.query.member.findFirst({
      where: (m, { and, eq }) => and(eq(m.organizationId, org.id), eq(m.userId, sessionUserId)),
    });
    if (!membership) return JSON.stringify({ error: "Access denied" });

    switch (name) {
      case "get_lab_overview": {
        const [sampleCount, notebookCount, protocolCount, memberCount] = await Promise.all([
          db.select({ c: count() }).from(sample).then(r => r[0]?.c ?? 0),
          db.select({ c: count() }).from(notebook).where(eq(notebook.isTemplate, false)).then(r => r[0]?.c ?? 0),
          db.select({ c: count() }).from(protocolTemplate).where(eq(protocolTemplate.organizationId, org.id)).then(r => r[0]?.c ?? 0),
          db.select({ c: count() }).from(member).where(eq(member.organizationId, org.id)).then(r => r[0]?.c ?? 0),
        ]);
        return JSON.stringify({ samples: sampleCount, notebooks: notebookCount, protocols: protocolCount, members: memberCount });
      }

      case "get_samples": {
        const limit = input.limit ?? 20;
        // Get org project IDs first
        const orgProjects = await db.select({ id: project.id }).from(project).where(eq(project.organizationId, org.id));
        const orgProjectIds = orgProjects.map(p => p.id);
        if (!orgProjectIds.length) return JSON.stringify([]);

        const rows = await db.query.sample.findMany({
          orderBy: desc(sample.updatedAt),
          limit: limit * 2,
          with: {
            creator: { columns: { name: true } },
            assignee: { columns: { name: true } },
            workflow: { columns: { name: true } },
          },
        });
        const orgSamples = rows.filter(s => orgProjectIds.includes(s.projectId));
        const statusFilter = input.status as string | undefined;
        const result = (statusFilter ? orgSamples.filter(s => s.status === statusFilter) : orgSamples).slice(0, limit);
        return JSON.stringify(result.map(s => ({
          id: s.externalId,
          status: s.status,
          currentStage: s.currentStage,
          createdBy: (s as any).creator?.name ?? "Unknown",
          assignedTo: (s as any).assignee?.name ?? "Unassigned",
          workflow: (s as any).workflow?.name ?? "-",
          updatedAt: s.updatedAt,
        })));
      }

      case "get_notebooks": {
        const limit = input.limit ?? 20;
        const rows = await db.query.notebook.findMany({
          where: eq(notebook.isTemplate, false),
          orderBy: desc(notebook.updatedAt),
          limit: limit * 3, // fetch more to filter
          with: {
            project: { columns: { name: true, organizationId: true } },
          },
        });
        // Filter to org
        const filtered = rows.filter(n => (n as any).project?.organizationId === org.id).slice(0, limit);
        return JSON.stringify(filtered.map(n => ({
          id: n.id,
          title: n.title,
          status: n.status,
          type: n.type,
          project: (n as any).project?.name ?? "-",
          updatedAt: n.updatedAt,
        })));
      }

      case "get_analytics": {
        const orgProjects = await db.select({ id: project.id, name: project.name }).from(project).where(eq(project.organizationId, org.id));
        const orgProjectIds = orgProjects.map(p => p.id);

        const samples = orgProjectIds.length
          ? await db.query.sample.findMany({
              with: { creator: { columns: { name: true } } },
            })
          : [];
        const orgSamples = samples.filter(s => orgProjectIds.includes(s.projectId));

        // Stage distribution
        const stageMap: Record<string, number> = {};
        orgSamples.forEach(s => { stageMap[s.currentStage] = (stageMap[s.currentStage] ?? 0) + 1; });

        // Status distribution
        const statusMap: Record<string, number> = {};
        orgSamples.forEach(s => { statusMap[s.status] = (statusMap[s.status] ?? 0) + 1; });

        // Creator leaderboard
        const creatorMap: Record<string, number> = {};
        orgSamples.forEach(s => {
          const name = (s as any).creator?.name ?? "Unknown";
          creatorMap[name] = (creatorMap[name] ?? 0) + 1;
        });

        return JSON.stringify({
          totalSamples: orgSamples.length,
          stageDistribution: stageMap,
          statusDistribution: statusMap,
          samplesByCreator: creatorMap,
          projectCount: orgProjects.length,
          projects: orgProjects.map(p => p.name),
        });
      }

      case "get_protocols": {
        const protocols = await db.select({
          id: protocolTemplate.id,
          name: protocolTemplate.name,
          description: protocolTemplate.description,
          category: protocolTemplate.category,
          steps: protocolTemplate.steps,
          createdAt: protocolTemplate.createdAt,
        }).from(protocolTemplate).where(eq(protocolTemplate.organizationId, org.id)).orderBy(desc(protocolTemplate.updatedAt));
        return JSON.stringify(protocols.map(p => ({
          id: p.id,
          name: p.name,
          description: p.description,
          category: p.category,
          stepCount: (p.steps as any[]).length,
          createdAt: p.createdAt,
        })));
      }

      case "get_projects": {
        const projects = await db.select().from(project).where(eq(project.organizationId, org.id));
        return JSON.stringify(projects.map(p => ({ id: p.id, name: p.name, status: p.status })));
      }

      case "create_notebook_entry": {
        const { title, projectId, content } = input;
        const id = crypto.randomUUID();
        await db.insert(notebook).values({
          id,
          title,
          type: "ENTRY",
          projectId,
          status: "DRAFT",
          isTemplate: false,
          content: content ?? "",
          createdBy: sessionUserId,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
        return JSON.stringify({ success: true, id, message: `Notebook entry "${title}" created successfully.` });
      }

      case "generate_protocol_from_document": {
        // The AI fills in the structured protocol; we just pass it back as JSON
        // so the UI can render a "Save as Protocol" action card.
        return JSON.stringify({
          type: "protocol",
          data: input,
          actionable: true,
          message: `Protocol "${input.name}" generated successfully. Click "Save as Protocol" to add it to your lab.`,
        });
      }

      case "generate_sop_from_document": {
        return JSON.stringify({
          type: "sop",
          data: input,
          actionable: true,
          message: `SOP "${input.title}" generated successfully. Click "Save as SOP" to add it to your protocols.`,
        });
      }

      default:
        return JSON.stringify({ error: `Unknown tool: ${name}` });
    }
  } catch (err) {
    console.error(`Tool ${name} error:`, err);
    return JSON.stringify({ error: String(err) });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // The assistant is opt-in. In cloud mode it transmits laboratory data to an
  // external API, so a deployment sold on data sovereignty leaves it off.
  if (!isAiEnabled()) {
    return NextResponse.json(
      { error: "The AI assistant is disabled on this deployment." },
      { status: 503 },
    );
  }

  const { messages, orgSlug, documentContext } = await req.json() as {
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    orgSlug: string;
    documentContext?: { text: string; fileName: string };
  };

  if (!messages || !orgSlug) {
    return NextResponse.json({ error: "messages and orgSlug required" }, { status: 400 });
  }

  // The assistant's tools read the database for `orgSlug`. Without this check a
  // member of any organization could name another tenant's slug and have the
  // model read their samples, notebooks and protocols back to them.
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Each turn costs real money, so it is metered per user.
  const limit = await checkRateLimit(`assistant:${session.user.id}`, LIMITS.ASSISTANT);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${limit.retryAfterSeconds} seconds.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  await logAuditEvent({
    action: "VIEW",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: {
      surface: "AI_ASSISTANT",
      mode: env.AI_MODE,
      externalTransmission: env.AI_MODE === "cloud",
      hasDocumentContext: !!documentContext,
    },
  });

  // Build Anthropic messages — inject orgSlug into user messages as context
  const anthropicMessages: Anthropic.MessageParam[] = messages.map((m, i) => ({
    role: m.role,
    content: i === messages.length - 1 && m.role === "user"
      ? `[orgSlug: ${orgSlug}]\n${m.content}`
      : m.content,
  }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: chunk })}\n\n`));
      };

      try {
        let currentMessages = [...anthropicMessages];
        let iterations = 0;
        const MAX_ITERATIONS = 5;

        while (iterations < MAX_ITERATIONS) {
          iterations++;
          const response = await anthropic.messages.create({
            model: "claude-opus-4-6",
            max_tokens: 4096,
            system: buildSystemPrompt(documentContext),
            tools,
            messages: currentMessages,
          });

          // Collect text content and tool calls
          let textOutput = "";
          const toolCalls: Array<{ id: string; name: string; input: Record<string, any> }> = [];

          for (const block of response.content) {
            if (block.type === "text") {
              textOutput += block.text;
            } else if (block.type === "tool_use") {
              toolCalls.push({ id: block.id, name: block.name, input: block.input as Record<string, any> });
            }
          }

          if (textOutput) send(textOutput);

          if (response.stop_reason === "end_turn" || toolCalls.length === 0) break;

          // Execute tools
          const toolResults: Anthropic.ToolResultBlockParam[] = [];
          for (const tc of toolCalls) {
            const result = await executeTool(tc.name, tc.input, session.user.id);

            // For document generation tools, stream the actionable result to the client
            if (
              tc.name === "generate_protocol_from_document" ||
              tc.name === "generate_sop_from_document"
            ) {
              try {
                const parsed = JSON.parse(result);
                if (parsed.actionable) {
                  controller.enqueue(
                    encoder.encode(
                      `data: ${JSON.stringify({ toolResult: parsed })}\n\n`
                    )
                  );
                }
              } catch {
                // ignore parse errors
              }
            }

            toolResults.push({
              type: "tool_result",
              tool_use_id: tc.id,
              content: result,
            });
          }

          // Continue conversation with tool results
          currentMessages = [
            ...currentMessages,
            { role: "assistant", content: response.content },
            { role: "user", content: toolResults },
          ];
        }

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch (err) {
        console.error("Chat error:", err);
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: "AI error" })}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}
