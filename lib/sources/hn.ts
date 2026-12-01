import { htmlToText } from "@/lib/pipeline/normalize";
import { isRelevantTitle } from "@/lib/titles";
import { getJson, items, SourceError, str, type BoardSource } from "./types";

const API = "https://hn.algolia.com/api/v1";
const HIRING_TITLE = /^Ask HN: Who is hiring\?/i;
const LOCATION_HINT = /\b(?:remote|onsite|on-site|hybrid|in-office)\b/i;
const PLACE = /^[A-Z][\p{L} .'-]*,\s*[A-Z][\p{L} .]*$/u;

const MAX_TITLE = 90; // longer segments are prose, not a role title

type Hit = { objectID: string; title: string };
type Item = { id: number; created_at_i?: number; text?: string | null; children?: Item[] };

/** Parse the conventional first line "Company | Role | Location | ...". */
export function parseHnComment(firstLine: string): { company: string; title: string; locationText: string } | null {
  const [company, ...rest] = firstLine.split("|").map((s) => s.trim());
  const title = rest.find((s) => s.length <= MAX_TITLE && isRelevantTitle(s));
  if (!company || !title) return null;
  const locations = rest.filter((s) => s !== title && (LOCATION_HINT.test(s) || PLACE.test(s)));
  return { company, title, locationText: locations.join("; ") };
}

export const hn: BoardSource = {
  name: "hn",
  async fetchAll(fetchFn) {
    const search = await getJson<{ hits: Hit[] }>(
      `${API}/search_by_date?tags=story,author_whoishiring&query=who%20is%20hiring`,
      "hn",
      fetchFn,
    );
    const thread = items<Hit>(search.hits).find((h) => HIRING_TITLE.test(str(h.title)));
    if (!thread) throw new SourceError("hn", null, "hn: no 'Who is hiring?' thread found");

    const item = await getJson<Item>(`${API}/items/${thread.objectID}`, "hn", fetchFn);
    return items<Item>(item.children).flatMap((c) => {
      if (typeof c.text !== "string" || !c.text) return [];
      const firstLine = htmlToText(c.text.split(/<p>/i)[0]);
      const parsed = parseHnComment(firstLine);
      if (!parsed) return [];
      return [
        {
          source: "hn",
          ats: "other" as const,
          ...parsed,
          remote: false,
          description: htmlToText(c.text.replace(/<p>/gi, " ")),
          applyUrl: `https://news.ycombinator.com/item?id=${c.id}`,
          postedAt: c.created_at_i ? c.created_at_i * 1000 : null,
        },
      ];
    });
  },
};
