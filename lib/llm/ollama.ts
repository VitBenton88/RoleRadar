import type { Llm } from "./index";

export function createOllama({ model, host = "http://localhost:11434" }: { model: string; host?: string }): Llm {
  return {
    name: `ollama:${model}`,
    async json(prompt: string, schema: object): Promise<unknown> {
      const res = await fetch(`${host}/api/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, prompt, format: schema, stream: false, options: { temperature: 0.2 } }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const { response } = (await res.json()) as { response: string };
      return JSON.parse(response) as unknown;
    },
  };
}
