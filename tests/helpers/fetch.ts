import { readFileSync } from "node:fs";

export const fixture = (name: string) => JSON.parse(readFileSync(`tests/fixtures/${name}`, "utf8"));

/** A fetch stub that returns `body` as JSON for every call, recording requested URLs. */
export function stubFetch(body: unknown, status = 200) {
  const calls: string[] = [];
  const fn = (async (input: string | URL | Request) => {
    calls.push(String(input instanceof Request ? input.url : input));
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return Object.assign(fn, { calls });
}

/** A fetch stub that routes by URL substring. */
export function routeFetch(routes: Record<string, { body: unknown; status?: number }>) {
  return (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const hit = Object.entries(routes).find(([k]) => url.includes(k));
    if (!hit) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(hit[1].body), { status: hit[1].status ?? 200 });
  }) as typeof fetch;
}
