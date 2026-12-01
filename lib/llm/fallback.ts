import type { Llm } from "./index";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The model's free daily allowance is used up (resets at midnight Pacific). */
export const isDailyQuota = (err: unknown) => /PerDay/i.test(message(err));
/** Momentary: overloaded (503) or a per-minute limit. Another model may answer right now. */
const isMomentary = (err: unknown) =>
  !isDailyQuota(err) && /\b(?:429|503|504)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED|high demand|overloaded|rate limit|timed? ?out/i.test(message(err));

/** Google resets free-tier daily quotas at midnight Pacific time. */
export function nextPacificMidnight(now: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1) - offsetHours(parts.timeZoneName) * 3_600_000;
}

/** "GMT-8" (PST) / "GMT-7" (PDT) → hours; anything unreadable is treated as PST rather than crashing. */
export function offsetHours(name: string | undefined): number {
  const m = name?.match(/^GMT([+-]\d{1,2})?(?::(\d{2}))?$/);
  if (!m) return -8;
  return m[1] ? Number(m[1]) : 0;
}

/**
 * Tries models in order. Free-tier quotas are per model, so when one is overloaded or out of
 * today's quota, the next one usually still answers. Models out of daily quota are skipped
 * until midnight Pacific. `name` reports the model that answered last.
 */
export function createFallbackLlm(models: Llm[], clock: () => number = Date.now): Llm {
  const outUntil = new Map<string, number>();
  let lastName = models[0]?.name ?? "none";

  return {
    get name() {
      return lastName;
    },
    async json(prompt: string, schema: object): Promise<unknown> {
      const now = clock();
      const available = models.filter((m) => (outUntil.get(m.name) ?? 0) <= now);
      if (available.length === 0) {
        throw new Error("All Gemini models used up today's free quota (PerDay); resumes after midnight Pacific");
      }
      let lastErr: unknown;
      for (const m of available) {
        try {
          const out = await m.json(prompt, schema);
          lastName = m.name;
          return out;
        } catch (err) {
          lastErr = err;
          if (isDailyQuota(err)) outUntil.set(m.name, nextPacificMidnight(now));
          else if (!isMomentary(err)) throw err;
        }
      }
      if (models.every((m) => (outUntil.get(m.name) ?? 0) > now)) {
        throw new Error("All Gemini models used up today's free quota (PerDay); resumes after midnight Pacific");
      }
      throw lastErr;
    },
  };
}
