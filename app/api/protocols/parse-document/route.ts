import { NextRequest, NextResponse } from "next/server";
import type OpenAI from "openai";
import { getSession } from "@/src/lib/auth/get-session";
import { isAiEnabled } from "@/src/lib/env";
import {
  getAiClient,
  modelFor,
  stripCodeFence,
  describeAiError,
} from "@/src/lib/ai/openrouter";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!isAiEnabled()) {
    return NextResponse.json(
      { error: "AI features are not configured. Set AI_MODE and OPENROUTER_API_KEY." },
      { status: 503 },
    );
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

    let userContent: OpenAI.Chat.Completions.ChatCompletionContentPart[];

    if (mimeType === "application/pdf") {
      // OpenRouter accepts a PDF as a `file` part carrying a data URL, and
      // handles extraction for models that cannot read PDFs natively.
      userContent = [
        {
          type: "file",
          file: {
            filename: file.name || "document.pdf",
            file_data: `data:application/pdf;base64,${buffer.toString("base64")}`,
          },
        } as OpenAI.Chat.Completions.ChatCompletionContentPart,
        {
          type: "text",
          text: "Extract the protocol steps from this document and return them as structured JSON.",
        },
      ];
    } else if (mimeType.startsWith("image/")) {
      userContent = [
        {
          type: "image_url",
          image_url: { url: `data:${mimeType};base64,${buffer.toString("base64")}` },
        },
        {
          type: "text",
          text: "Extract the protocol steps from this image and return them as structured JSON.",
        },
      ];
    } else {
      const text = buffer.toString("utf-8");
      userContent = [
        {
          type: "text",
          text: `Document content:\n\n${text}\n\nExtract the protocol steps and return them as structured JSON.`,
        },
      ];
    }

    const client = getAiClient();
    const response = await client.chat.completions.create({
      model: modelFor("extraction"),
      max_tokens: 4096,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
    });

    const raw = response.choices[0]?.message?.content;
    if (!raw) {
      return NextResponse.json({ error: "No response from the model" }, { status: 502 });
    }

    let parsed: { name: string; description: string; category: string; steps: any[] };
    try {
      parsed = JSON.parse(stripCodeFence(raw));
    } catch {
      return NextResponse.json(
        { error: "The model's response was not valid JSON. Try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ success: true, data: parsed });
  } catch (err) {
    console.error("Parse document error:", err);
    const { status, message } = describeAiError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
