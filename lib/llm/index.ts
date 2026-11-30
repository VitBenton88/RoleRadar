import { createGemini } from "./gemini";
import { createOllama } from "./ollama";
import { createRateLimiter } from "./rateLimit";

export interface Llm {
  name: string;
  /** Ask for JSON matching `schema` (a JSON Schema object). Throws on transport or parse errors. */
  json<T>(prompt: string, schema: object): Promise<T>;
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
/** Requests per minute. The free tier allows 5/min for Flash models, so default just under it. */
export function geminiRpm(env: Record<string, string | undefined> = process.env): number {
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
      ? createGemini({
          apiKey,
          model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
          limit: createRateLimiter(geminiRpm()),
        })
      : null;
  }
  return cached;
}
