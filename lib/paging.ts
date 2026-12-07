// Paging for the long lists (Dashboard New, both Jobs tabs, Activity): pure helpers behind ?page= and the Pager.

export type Params = Record<string, string | string[] | undefined>;

/** Both Jobs tabs (All jobs, Applied) show this many jobs a page. */
export const LIST_PAGE_SIZE = 20;

/** A param's first value, trimmed. */
export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();

/** A 1-based page number from ?page=; anything that isn't a whole number from 1 means page 1. */
export function parsePage(params: Params): number {
  const raw = first(params.page);
  return raw && /^[1-9]\d*$/.test(raw) ? Number(raw) : 1;
}

export type PageWindow = {
  page: number;
  /** At least 1, even with nothing to show. */
  pageCount: number;
  offset: number;
  /** 1-based positions of the first and last job on this page, for "21–40 of 57" (0 when empty). */
  from: number;
  to: number;
  total: number;
};

/** Which slice of `total` jobs page `requested` shows. A page past the end becomes the last page. */
export function pageWindow(total: number, requested: number, size: number): PageWindow {
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, Math.floor(requested) || 1), pageCount);
  const offset = (page - 1) * size;
  return { page, pageCount, offset, from: total === 0 ? 0 : offset + 1, to: Math.min(offset + size, total), total };
}

/** Link to `page` of the same list, keeping its other params (page 1 has no ?page=). */
export function pageHref(path: string, params: Params, page: number, hash?: string): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    const value = first(v);
    if (k !== "page" && value) q.set(k, value);
  }
  if (page > 1) q.set("page", String(page));
  const query = q.toString();
  return `${path}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}
