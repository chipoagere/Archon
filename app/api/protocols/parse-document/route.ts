import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession } from "@/src/lib/auth/get-session";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "AI features require ANTHROPIC_API_KEY" }, { status: 503 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) return NextResponse.json({ error: "No file provided" }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "File too large (max 10 MB)" }, { status: 413 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const mimeType = file.type;

    const systemPrompt = `You are a laboratory protocol extraction specialist. Your job is to read a document and extract a structured protocol checklist from it.

Extract all steps from the document and format them as a JSON array. Each step should have:
- id: unique string like "step_1", "step_2", etc.
- order: sequential number
- title: brief step title (max 60 chars)
- instructions: detailed instructions for that step
- fields: array of data fields to record (can be empty [])
- duration: optional time estimate string

For fields, include:
- id: unique string
- name: field name
- type: one of "text", "number", "checkbox", "temperature", "volume", "concentration"
- unit: optional unit string
- required: boolean

Return ONLY valid JSON in this exact format with no markdown:
{
  "name": "detected protocol name",
  "description": "brief description",
  "category": "detected category (e.g. PCR, Cell Culture, Western Blot)",
  "steps": [...]
}`;

    let messageContent: Anthropic.MessageParam["content"];

    if (mimeType === "application/pdf") {
      const base64Data = buffer.toString("base64");
      messageContent = [
        {
          type: "document",
          source: {
            type: "base64",
            media_type: "application/pdf",
            data: base64Data,
          },
        } as any,
        {
          type: "text",
          text: "Extract the protocol steps from this document and return them as structured JSON.",
        },
      ];
    } else {
      // Plain text / docx text extraction
      const text = buffer.toString("utf-8");
      messageContent = [
        {
          type: "text",
          text: `Document content:\n\n${text}\n\nExtract the protocol steps and return them as structured JSON.`,
        },
      ];
    }

    const response = await anthropic.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: "user", content: messageContent }],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      return NextResponse.json({ error: "No response from AI" }, { status: 500 });
    }

    let parsed: { name: string; description: string; category: string; steps: any[] };
    try {
      // Strip any markdown code fences if present
      let raw = textBlock.text.trim();
      if (raw.startsWith("```")) {
        raw = raw.replace(/^```[a-z]*\n?/, "").replace(/\n?```$/, "");
      }
      parsed = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "Failed to parse AI response as JSON" }, { status: 500 });
    }

    return NextResponse.json({ success: true, data: parsed });
  } catch (err) {
    console.error("Parse document error:", err);
    return NextResponse.json({ error: "Failed to process document" }, { status: 500 });
  }
}
