import { GoogleGenAI } from "@google/genai";
import type { Llm } from "./index";

type Limit = <T>(fn: () => Promise<T>) => Promise<T>;

export function createGemini({ apiKey, model, limit }: { apiKey: string; model: string; limit: Limit }): Llm {
  const ai = new GoogleGenAI({ apiKey });
  return {
    name: `gemini:${model}`,
    async json<T>(prompt: string, schema: object): Promise<T> {
      const res = await limit(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: { responseMimeType: "application/json", responseJsonSchema: schema, temperature: 0.2 },
        }),
      );
      if (!res.text) throw new Error("Gemini returned an empty response");
      return JSON.parse(res.text) as T;
    },
  };
}
