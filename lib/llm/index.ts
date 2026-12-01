import { createFallbackLlm } from "./fallback";
import { createGemini } from "./gemini";
import { createOllama } from "./ollama";
import { createRateLimiter } from "./rateLimit";

export interface Llm {
  name: string;
  /**
   * Ask for JSON matching `schema` (a JSON Schema object). Throws on transport or parse errors.
   * The reply is unchecked: validate it (e.g. with zod) before use.
   */
  json(prompt: string, schema: object): Promise<unknown>;
}

type Env = Record<string, string | undefined>;

/**
 * Free-tier quotas are per model, so scoring falls through these in order when one is
 * overloaded or out of today's quota. Lite models judge a little less sharply but are fine for ranking.
 */
export const DEFAULT_GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];
export const DEFAULT_GEMINI_MODEL = DEFAULT_GEMINI_MODELS[0];

/** GEMINI_MODELS (comma-separated) replaces the chain; GEMINI_MODEL just moves one model to the front. */
export function geminiModels(env: Env = process.env): string[] {
  const list = env.GEMINI_MODELS?.split(",").map((m) => m.trim()).filter(Boolean);
  if (list?.length) return list;
  const first = env.GEMINI_MODEL?.trim();
  return first ? [first, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== first)] : DEFAULT_GEMINI_MODELS;
}

/** Requests per minute, per model. The free tier allows 5/min for Flash models, so default just under it. */
export function geminiRpm(env: Env = process.env): number {
  const n = Number(env.GEMINI_RPM);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

let cached: Llm | null | undefined;

/** The configured LLM, or null when it can't be used (e.g. Gemini without an API key). */
export function getLlm(): Llm | null {
  if (cached !== undefined) return cached;
  const provider = process.env.LLM_PROVIDER ?? "gemini";
  if (provider === "ollama") {
    cached = createOllama({ model: process.env.OLLAMA_MODEL ?? "llama3.1", host: process.env.OLLAMA_HOST });
  } else {
    const apiKey = process.env.GEMINI_API_KEY;
    cached = apiKey
      ? createFallbackLlm(
          geminiModels().map((model) => createGemini({ apiKey, model, limit: createRateLimiter(geminiRpm()) })),
        )
      : null;
  }
  return cached;
}
