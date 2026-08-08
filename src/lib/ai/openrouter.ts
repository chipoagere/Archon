import OpenAI from "openai";
import { env } from "@/src/lib/env";

/**
 * OpenRouter client.
 *
 * OpenRouter speaks the OpenAI chat-completions protocol, so the OpenAI SDK is
 * the client — pointed at OpenRouter's base URL rather than OpenAI's. Routing
 * through one gateway means the model behind each feature is a configuration
 * value rather than an SDK dependency: switching from Claude to Gemini for the
 * compliance scan becomes an environment change, not a code change.
 *
 * `AI_MODE=local` keeps working: any OpenAI-compatible endpoint (Ollama, vLLM,
 * LM Studio) is reached through the same client with a different base URL,
 * which is what a deployment under data-residency rules will use.
 */

export class AiNotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiNotConfiguredError";
  }
}

const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

/**
 * Build the client for the configured mode.
 *
 * Throws rather than returning a half-configured client, so a route that
 * forgets to check `isAiEnabled()` fails loudly at the call site instead of
 * sending an unauthenticated request and reporting a confusing 401.
 */
export function getAiClient(): OpenAI {
  if (env.AI_MODE === "off") {
    throw new AiNotConfiguredError(
      "The AI assistant is disabled. Set AI_MODE to 'cloud' or 'local' to enable it.",
    );
  }

  if (env.AI_MODE === "local") {
    if (!env.LOCAL_AI_BASE_URL) {
      throw new AiNotConfiguredError(
        "AI_MODE is 'local' but LOCAL_AI_BASE_URL is not set.",
      );
    }
    return new OpenAI({
      baseURL: env.LOCAL_AI_BASE_URL,
      // Local runtimes ignore the key but the SDK requires a non-empty string.
      apiKey: env.LOCAL_AI_API_KEY || "local",
    });
  }

  if (!env.OPENROUTER_API_KEY) {
    throw new AiNotConfiguredError(
      "AI_MODE is 'cloud' but OPENROUTER_API_KEY is not set.",
    );
  }

  return new OpenAI({
    baseURL: OPENROUTER_BASE_URL,
    apiKey: env.OPENROUTER_API_KEY,
    defaultHeaders: {
      // OpenRouter uses these for attribution on its dashboards. Neither is
      // required, and neither carries laboratory data.
      "HTTP-Referer": env.APP_URL,
      "X-Title": "Archon ELN",
    },
  });
}

/**
 * Which model serves which feature.
 *
 * In local mode every task falls back to the single configured local model —
 * a self-hosted runtime usually serves one.
 */
export function modelFor(task: "assistant" | "extraction" | "classification"): string {
  if (env.AI_MODE === "local") return env.LOCAL_AI_MODEL;

  switch (task) {
    case "assistant":
      return env.OPENROUTER_MODEL_ASSISTANT;
    case "extraction":
      return env.OPENROUTER_MODEL_EXTRACTION;
    case "classification":
      return env.OPENROUTER_MODEL_CLASSIFICATION;
  }
}

/**
 * Strip a markdown code fence from a model's reply.
 *
 * Models wrap JSON in ```json fences even when told not to, and every caller
 * that parses JSON needs the same defence.
 */
export function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  return trimmed
    .replace(/^```[a-zA-Z]*\s*\n?/, "")
    .replace(/\n?```$/, "")
    .trim();
}

/**
 * Turn a provider error into something safe to show a user.
 *
 * Upstream errors can quote the request body, which for Archon means sample
 * and notebook contents. Only the status and the provider's own short message
 * are surfaced; the full error goes to the server log.
 */
export function describeAiError(error: unknown): { status: number; message: string } {
  if (error instanceof AiNotConfiguredError) {
    return { status: 503, message: error.message };
  }

  if (error instanceof OpenAI.APIError) {
    if (error.status === 401 || error.status === 403) {
      return { status: 502, message: "The AI provider rejected the API key." };
    }
    if (error.status === 402) {
      return {
        status: 502,
        message: "The AI provider reported insufficient credit for this request.",
      };
    }
    if (error.status === 429) {
      return { status: 429, message: "The AI provider is rate limiting requests. Try again shortly." };
    }
    if (error.status && error.status >= 500) {
      return { status: 502, message: "The AI provider is unavailable. Try again shortly." };
    }
    return { status: 502, message: "The AI provider rejected this request." };
  }

  return { status: 500, message: "The AI request failed." };
}
