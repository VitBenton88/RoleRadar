import { GoogleGenAI, type HttpOptions } from "@google/genai";
import type { Llm } from "./index";

type Limit = <T>(fn: () => Promise<T>) => Promise<T>;

/**
 * The SDK retries failures up to 5 times with backoff by default (up to a minute per request).
 * We fall back to the next model instead, so fail fast; and never let a request hang.
 */
export const GEMINI_HTTP_OPTIONS = { retryOptions: { attempts: 1 }, timeout: 60_000 } satisfies HttpOptions;

export function createGemini({ apiKey, model, limit }: { apiKey: string; model: string; limit: Limit }): Llm {
  const ai = new GoogleGenAI({ apiKey, httpOptions: GEMINI_HTTP_OPTIONS });
  return {
    name: `gemini:${model}`,
    async json(prompt: string, schema: object): Promise<unknown> {
      const res = await limit(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0.2 },
        }),
      );
      if (!res.text) throw new Error("Gemini returned an empty response");
      return JSON.parse(res.text) as unknown;
    },
  };
}
