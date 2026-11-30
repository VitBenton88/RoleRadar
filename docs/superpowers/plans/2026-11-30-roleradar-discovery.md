# RoleRadar Discovery (Phases 1–3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local Next.js app plus a background worker. Together they poll free job sources, keep only frontend/fullstack roles that are remote-US or in South Florida, score each one against Vit's resume with Gemini, and show them on a dashboard with a "New since last visit" view.

**Architecture:** This is one repo. The Next.js 16 App Router serves the UI and API routes. A separate `worker/` process (node-cron, run with `tsx`) does the polling. Both import the same `lib/` (db, sources, pipeline, llm), and the data lives in a local SQLite file at `data/roleradar.db`.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind v4, shadcn/ui, next-themes, Drizzle ORM + `@libsql/client` (SQLite), Vitest, node-cron, tsx, concurrently, `@google/genai`, `unpdf`.

**Spec:** `docs/superpowers/specs/2026-11-30-roleradar-design.md`

**Out of scope (later plans):** Phase 4 (JSearch/Adzuna, self-discovery, Companies page), Phase 5 (manual-apply queue), Phase 6 (auto-apply).

## Global Constraints
- Node is v26.9.0 locally. **Use `@libsql/client` instead of better-sqlite3** because prebuilt binaries for better-sqlite3 lag behind new Node majors. It's still SQLite and still Drizzle. (This differs from the spec, and the reason is the Node version.)
- Only free APIs. No scraping LinkedIn, Indeed, or Glassdoor.
- Eligible = remote open to the US, **or** hybrid/onsite in Miami-Dade, Broward, or Palm Beach counties.
- Dark mode is the default. Light mode is available through a toggle. The look is minimal and developer-focused, with generous whitespace and subtle borders and shadows.
- `data/` and `.env*` are gitignored. The resume never gets committed.
- Env vars: `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash`; confirm at implementation time that this is a current free-tier Flash model), `LLM_PROVIDER` (`gemini` | `ollama`, default `gemini`), `OLLAMA_MODEL` (default `llama3.1`), `DATABASE_URL` (default `file:data/roleradar.db`).
- Poll cadence: ATS sources every 20 min, Remotive/RemoteOK hourly, HN daily.
- Each task ends with `npm test` and `npx tsc --noEmit` passing.

## Review Focus
1. **A company's board returns 404 or the request times out** (for example, the company moved to a different ATS). The other companies in that run still ingest, the `runs` row records the error and the slug, and the company row is kept. → Test in Task 8.
2. **The same job is seen again, either on a later poll or from a second source.** There's still one row, the sources get merged, and `first_seen_at` and `status` are not reset, so the job doesn't show up as "new" again. → Test in Task 5.
3. **Multi-location strings** like `"New York, NY; Remote - US"` or `"Toronto or Miami, FL"`. If any listed location is eligible, the job qualifies. → Test in Task 4.
4. **Gemini returns 429/quota or malformed JSON.** The job stays unscored (`score` null) and is retried next cycle. The worker doesn't crash, and no fake score is written. → Test in Task 9.
5. **No resume uploaded yet.** Scoring is skipped and the dashboard shows "Upload your resume to enable scoring". Nothing crashes and no score of 0 is written. → Tests in Tasks 9 and 10.

---

## File Structure
```
app/layout.tsx, app/globals.css          shell, fonts, ThemeProvider, nav
app/page.tsx                             dashboard
app/jobs/page.tsx, app/jobs/[id]/page.tsx
app/settings/page.tsx                    profile form + resume upload
app/api/profile/route.ts                 GET/PUT profile
app/api/resume/route.ts                  POST multipart PDF
app/api/jobs/[id]/route.ts               PATCH status
app/api/visit/route.ts                   POST mark dashboard visited
components/                              nav.tsx, theme-toggle.tsx, job-row.tsx, score-badge.tsx, loc-chip.tsx, job-shortcuts.tsx
lib/db/schema.ts, lib/db/client.ts       Drizzle schema + getDb()
lib/repo/profile.ts, lib/repo/jobs.ts, lib/repo/runs.ts, lib/repo/settings.ts
lib/resume.ts                            extractResumeText
lib/location.ts                          classifyLocation
lib/titles.ts                            isRelevantTitle
lib/pipeline/normalize.ts                NormalizedJob, dedupeHash, htmlToText
lib/sources/types.ts                     Source interface
lib/sources/{greenhouse,lever,ashby,workable,remotive,remoteok,hn}.ts
lib/llm/index.ts, lib/llm/gemini.ts, lib/llm/ollama.ts, lib/llm/prompts.ts, lib/llm/rateLimit.ts
lib/pipeline/ingest.ts                   runSource → filter → upsert
lib/pipeline/score.ts                    scorePending
worker/index.ts                          cron + --once
data/seed-companies.json                 committed (not gitignored: add !data/seed-companies.json)
tests/**                                 mirrors lib/; fixtures in tests/fixtures/
```

---

### Task 1: Scaffold app shell with theming and test runner

**Files:**
- Create: the project via `create-next-app`, `vitest.config.ts`, `components/nav.tsx`, `components/theme-toggle.tsx`, `tests/smoke.test.ts`
- Modify: `app/layout.tsx`, `app/page.tsx`, `.gitignore`, `package.json`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `test` (`vitest run`), `worker` (`tsx worker/index.ts`), `dev:all` (`concurrently "npm:dev" "npm:worker"`). Vitest resolves the `@/*` path alias.

- [ ] **Step 1:** `git init`, then `npx create-next-app@latest . --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm`. Keep the existing `docs/` folder.
- [ ] **Step 2:** Install `vitest vite-tsconfig-paths tsx concurrently` (dev) and `next-themes`. Run `npx shadcn@latest init`, then `npx shadcn@latest add button card badge input label textarea table tabs`.
- [ ] **Step 3:** Write `tests/smoke.test.ts` asserting `expect(1 + 1).toBe(2)`, plus `vitest.config.ts` with the `tsconfigPaths()` plugin and `environment: 'node'`. Run `npm test`. Expected: 1 passed.
- [ ] **Step 4:** In `layout.tsx`, wrap the app in `<ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>`. Add `Nav` (links: Dashboard `/`, Jobs `/jobs`, Settings `/settings`) and `ThemeToggle` (sun/moon button). Use Geist fonts, a max-w-6xl container, and generous padding.
- [ ] **Step 5:** Add `data/*`, `!data/seed-companies.json`, and `.env*` to `.gitignore`. Add `.env.example` listing the env vars from Global Constraints.
- [ ] **Step 6:** Run `npm run build`. Expected: the build succeeds. Run `npm run dev` and open `/`: it renders dark, and the toggle switches it to light.
- [ ] **Step 7:** Commit: `chore: scaffold Next 16 app shell with theming and vitest`

### Task 2: Database schema and client

**Files:**
- Create: `lib/db/schema.ts`, `lib/db/client.ts`, `drizzle.config.ts`, `tests/db/client.test.ts`

**Interfaces:**
- Produces:
  - `getDb(url?: string): LibSQLDatabase<typeof schema>`, a memoized client per URL that defaults to `process.env.DATABASE_URL ?? 'file:data/roleradar.db'` and creates `data/` if it's missing.
  - `migrate(db)`, which runs `drizzle/` migrations. Tests use `getDb(':memory:')` followed by `await migrate(db)`.
  - Tables (Drizzle `sqliteTable`, timestamps as integer ms):
    - `companies(id pk, name, ats text, slug text, status text default 'active', discoveredVia text, lastCheckedAt int, lastMatchAt int)` with a unique key on (ats, slug)
    - `jobs(id pk, dedupeHash text unique, companyId fk null, company text, title, locationText, locClass text /* 'remote_us'|'south_florida'|'reject'|'unknown' */, remote int bool, description text, applyUrl, ats text, postedAt int null, firstSeenAt int, sources text /* JSON string[] */, status text default 'new' /* new|seen|queued|applied|dismissed */)`
    - `scores(jobId pk fk, score int, reasons text JSON, redFlags text JSON, salary text null, model text, createdAt int)`
    - `profile(id pk =1, fullName, email, phone, location, links text JSON, workAuth text, needsSponsorship int bool, salaryMin int null, resumePath text null, resumeText text null)`
    - `settings(key pk, value text)` used as key/value storage
    - `runs(id pk, source text, startedAt int, finishedAt int, ok int bool, fetched int, kept int, error text null)`

- [ ] **Step 1: Write the failing test** `tests/db/client.test.ts`: test `"migrates and round-trips a job"`. Get an in-memory db and run migrate, insert a job with `dedupeHash: 'h1'`, select it, then expect `title` to match and `status` to be `'new'`.
- [ ] **Step 2:** Run `npm test -- db`. Expected: FAIL (module not found).
- [ ] **Step 3:** Install `drizzle-orm @libsql/client` and `drizzle-kit` (dev). Write the schema, client, and `drizzle.config.ts` (`dialect: 'sqlite'`, `driver` libsql, `out: 'drizzle'`), then run `npx drizzle-kit generate`. Add the script `"db:migrate": "tsx -e \"import('./lib/db/client').then(m=>m.migrate(m.getDb()))\""`.
- [ ] **Step 4:** Run `npm test -- db`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: sqlite schema and drizzle client`

### Task 3: Profile, settings, and resume upload

**Files:**
- Create: `lib/repo/profile.ts`, `lib/repo/settings.ts`, `lib/resume.ts`, `app/api/profile/route.ts`, `app/api/resume/route.ts`, `app/settings/page.tsx`, `tests/resume.test.ts`, `tests/repo/profile.test.ts`, `tests/fixtures/resume.pdf` (a generated dummy PDF with the text "Jane Dev React TypeScript"; it is not Vit's resume)

**Interfaces:**
- Consumes: `getDb`, `migrate` from Task 2.
- Produces:
  - `extractResumeText(buf: Uint8Array): Promise<string>`, which uses `unpdf`'s `extractText` with `mergePages: true` and collapses whitespace.
  - `getProfile(db): Promise<Profile | null>`, `saveProfile(db, p: Partial<Profile>): Promise<Profile>` (upserts id=1).
  - `getSetting(db, key: string): Promise<string | null>`, `setSetting(db, key: string, value: string)`. Keys used later: `lastVisitAt`.
  - `POST /api/resume` takes multipart `file`. It writes `data/resume.pdf` and saves `resumePath` and `resumeText`, and returns 400 if the file isn't a PDF.

- [ ] **Step 1: Write failing tests.**
  - `extractResumeText(fixture)` contains `"React"`.
  - `saveProfile(db, {fullName:'A'})` followed by `saveProfile(db, {email:'a@b.c'})` gives `getProfile` returning both fields (a merge, not a replace).
- [ ] **Step 2:** Run `npm test`. Expected: both FAIL.
- [ ] **Step 3:** Implement them (install `unpdf`). The API routes use `export const runtime = 'nodejs'`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Build the settings page. It's a server component that loads the profile, with a client form (contact, links, work auth, sponsorship, salary min) that PUTs to `/api/profile`. It also has a resume dropzone that POSTs to `/api/resume` and shows the extracted character count plus a short preview.
- [ ] **Step 6:** Manual check: upload `tests/fixtures/resume.pdf` on `/settings` and confirm the preview shows the extracted text.
- [ ] **Step 7:** Commit: `feat: profile settings and resume upload`

### Task 4: Location classifier

**Files:**
- Create: `lib/location.ts`, `tests/location.test.ts`

**Interfaces:**
- Produces: `type LocClass = 'remote_us' | 'south_florida' | 'reject' | 'unknown'` and `classifyLocation(text: string, remoteFlag?: boolean): LocClass`.
  - Split `text` on `;`, `|`, ` or `, ` / `, and newlines. Classify each part and return the best result in the order `south_florida` > `remote_us` > `unknown` > `reject`.
  - **south_florida:** the part contains a city from the tri-county list together with FL or Florida, or one of the county names. The list: Miami, Miami Beach, Doral, Hialeah, Coral Gables, Homestead, Aventura, Kendall, Miami Gardens, North Miami, Fort Lauderdale/Ft. Lauderdale, Hollywood, Pembroke Pines, Miramar, Plantation, Sunrise, Davie, Weston, Coral Springs, Pompano Beach, Deerfield Beach, Dania Beach, West Palm Beach, Boca Raton, Delray Beach, Boynton Beach, Jupiter, Palm Beach Gardens, Wellington, Lake Worth. "Miami" alone with no state also counts.
  - **remote_us:** the part mentions remote/anywhere (or `remoteFlag`) and US/USA/United States/North America, or a bare "Remote" with no other country. It's `reject` if a non-US region is named (EMEA, Europe, EU, UK, LATAM, APAC, Canada-only, India, Germany, and so on).
  - **unknown:** an empty string, or something the rules above can't decide. Task 9 sends these to the LLM.

- [ ] **Step 1: Write failing tests** as a table-driven `it.each`:
  | input | remoteFlag | expected |
  |---|---|---|
  | `Remote - US` | – | remote_us |
  | `Remote (EMEA)` | – | reject |
  | `Fort Lauderdale, FL (Hybrid)` | – | south_florida |
  | `Orlando, FL` | – | reject |
  | `New York, NY; Remote - US` | – | remote_us |
  | `Toronto or Miami, FL` | – | south_florida |
  | `Remote` | – | remote_us |
  | `Remote, Canada` | – | reject |
  | `Boca Raton, Florida` | – | south_florida |
  | `United States` | true | remote_us |
  | `` | – | unknown |
- [ ] **Step 2:** Run `npm test -- location`. Expected: FAIL.
- [ ] **Step 3:** Implement it with lowercase-normalized regexes.
- [ ] **Step 4:** Run `npm test -- location`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: location classifier for remote-US and South Florida`

### Task 5: Title filter, normalization, dedupe, and job upsert

**Files:**
- Create: `lib/titles.ts`, `lib/pipeline/normalize.ts`, `lib/repo/jobs.ts`, `tests/titles.test.ts`, `tests/pipeline/normalize.test.ts`, `tests/repo/jobs.test.ts`

**Interfaces:**
- Produces:
  - `isRelevantTitle(title: string): boolean`
    - Include: frontend/front-end/front end, full stack/fullstack/full-stack, UI engineer/developer, React, web developer/engineer, software engineer whose title mentions frontend, web, or UI.
    - Exclude: manager, director, head of, intern, principal, staff, ios, android, mobile-only, QA, designer (unless the title also says engineer).
  - `type NormalizedJob = { source: string; company: string; title: string; locationText: string; remote: boolean; description: string; applyUrl: string; ats: 'greenhouse'|'lever'|'ashby'|'workable'|'other'; postedAt: number | null; companySlug?: string }`
  - `dedupeHash(j: Pick<NormalizedJob,'company'|'title'|'locationText'>): string`, the sha1 of the lowercased, trimmed, whitespace-collapsed `company|title|locationText`. It strips seniority punctuation such as "Sr." → "senior".
  - `htmlToText(html: string): string`, which decodes entities first (Greenhouse returns escaped HTML) and then strips tags.
  - `upsertJobs(db, jobs: (NormalizedJob & { locClass: LocClass })[]): Promise<{ inserted: number; updated: number }>`. On a hash conflict it only adds `source` to `sources` (deduped). It never changes `firstSeenAt` or `status`.
  - `listJobs(db, opts: { status?: string; since?: number; minScore?: number; locClass?: LocClass; q?: string; limit?: number }): Promise<JobWithScore[]>`, which left-joins `scores` and sorts by score desc nulls last, then by `firstSeenAt` desc.
  - `getJob(db, id)`, `setJobStatus(db, id, status)`.

- [ ] **Step 1: Write failing tests.**
  - Titles: `isRelevantTitle('Senior Frontend Engineer')` is true; `'Full-Stack Developer (React/Node)'` is true; `'Engineering Manager, Frontend'` is false; `'Staff iOS Engineer'` is false; `'Product Designer'` is false.
  - Normalize: `dedupeHash({company:'Acme',title:'Sr. Frontend Engineer',locationText:'Remote'}) === dedupeHash({company:' acme ',title:'Senior  Frontend Engineer',locationText:'remote'})`. Also `htmlToText('&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;') === 'Hi & bye'`.
  - **Review Focus #2** — test `"re-seeing a job merges sources without resetting it"`: upsert a job from `greenhouse`, set its status to `'seen'`, then upsert the same job from `remotive` with a later clock. Expect one row, `sources` equal to `['greenhouse','remotive']`, status `'seen'`, and `firstSeenAt` unchanged. The return value is `{inserted:0, updated:1}`.
- [ ] **Step 2:** Run `npm test`. Expected: these FAIL.
- [ ] **Step 3:** Implement them.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: title filter, normalization, dedupe upsert`

### Task 6: ATS source adapters (Greenhouse, Lever, Ashby, Workable)

**Files:**
- Create: `lib/sources/types.ts`, `lib/sources/{greenhouse,lever,ashby,workable}.ts`, `tests/sources/ats.test.ts`, `tests/fixtures/{greenhouse,lever,ashby,workable}.json` (each holds 2 real-shaped postings captured with curl from a live board, trimmed down)

**Interfaces:**
- Consumes: `NormalizedJob`, `htmlToText` (Task 5).
- Produces:
  - `interface CompanySource { name: 'greenhouse'|'lever'|'ashby'|'workable'; fetchCompany(slug: string, companyName: string, fetchFn?: typeof fetch): Promise<NormalizedJob[]> }`
  - `interface BoardSource { name: string; fetchAll(fetchFn?: typeof fetch): Promise<NormalizedJob[]> }`
  - Endpoints:
    - Greenhouse `https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true` (`location.name`, `absolute_url`, `updated_at`, `content` is escaped HTML)
    - Lever `https://api.lever.co/v0/postings/{slug}?mode=json` (`categories.location`, `workplaceType === 'remote'`, `hostedUrl`, `createdAt` ms, `descriptionPlain`)
    - Ashby `https://api.ashbyhq.com/posting-api/job-board/{slug}` (`jobs[].location`, `isRemote`, `jobUrl`, `publishedAt`, `descriptionPlain`)
    - Workable `https://apply.workable.com/api/v1/widget/accounts/{slug}` (`jobs[].city/state/country`, `telecommuting`, `url`, `published_on`)
  - All of them throw `SourceError(slug, status)` on a non-2xx response, using a 15s timeout via `AbortSignal.timeout(15000)`.

- [ ] **Step 1: Write failing tests.** For each adapter, pass a `fetchFn` stub that returns the fixture. Assert the mapped `title`, `locationText`, `remote`, the `applyUrl` host, the `ats` value, and that `postedAt` is a number. Add one test where the stub returns 404 and expect `rejects.toThrow(SourceError)`.
- [ ] **Step 2:** Run `npm test -- sources`. Expected: FAIL.
- [ ] **Step 3:** Implement the four adapters and `SourceError`.
- [ ] **Step 4:** Run `npm test -- sources`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: greenhouse, lever, ashby, workable adapters`

### Task 7: Remote board adapters (Remotive, RemoteOK, HN Who's Hiring)

**Files:**
- Create: `lib/sources/{remotive,remoteok,hn}.ts`, `tests/sources/boards.test.ts`, `tests/fixtures/{remotive,remoteok,hn-search,hn-items}.json`

**Interfaces:**
- Consumes: `BoardSource`, `NormalizedJob`, `htmlToText`.
- Produces:
  - `remotive`: `https://remotive.com/api/remote-jobs?category=software-dev`. Use `candidate_required_location` as `locationText` and set `remote: true`.
  - `remoteok`: `https://remoteok.com/api`. Skip element 0 (the legal notice) and send a `User-Agent: RoleRadar/1.0` header. Use `location`, or `'Remote'` if it's empty.
  - `hn`: find the latest "Ask HN: Who is hiring?" story with Algolia `https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&query=who%20is%20hiring`, then fetch `https://hn.algolia.com/api/v1/items/{id}` and parse the top-level comments. Each comment's first line follows the convention `Company | Role | Location | ...`. Set `title` to the first segment matching `isRelevantTitle`, or skip the comment. `locationText` is the segment containing REMOTE or a city. `applyUrl` is `https://news.ycombinator.com/item?id={commentId}`.

- [ ] **Step 1: Write failing tests** using fixture stubs.
  - Remotive maps one job with `remote: true`.
  - RemoteOK skips the legal element, so the count equals fixture length minus 1.
  - HN: `"Acme | Senior Frontend Engineer | REMOTE (US) | $150k"` maps to title `Senior Frontend Engineer` and location `REMOTE (US)`. A comment with no relevant title is skipped.
- [ ] **Step 2:** Run `npm test -- boards`. Expected: FAIL.
- [ ] **Step 3:** Implement them.
- [ ] **Step 4:** Run `npm test -- boards`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: remotive, remoteok, HN who's hiring adapters`

### Task 8: Ingest pipeline, run log, seed companies, and worker

**Files:**
- Create: `lib/pipeline/ingest.ts`, `lib/repo/runs.ts`, `lib/repo/companies.ts`, `data/seed-companies.json`, `worker/index.ts`, `tests/pipeline/ingest.test.ts`

**Interfaces:**
- Consumes: the adapters (Tasks 6–7), `classifyLocation`, `isRelevantTitle`, `upsertJobs`.
- Produces:
  - `seedCompanies(db, list: {name:string; ats:CompanySource['name']; slug:string}[]): Promise<number>`, which inserts or ignores rows with `discoveredVia: 'seed'`.
  - `filterJobs(jobs: NormalizedJob[]): (NormalizedJob & {locClass: LocClass})[]` keeps jobs where `isRelevantTitle` is true and `locClass !== 'reject'`.
  - `ingestCompanySource(db, src: CompanySource, opts?: { concurrency?: number /* default 5 */ }): Promise<RunResult>` loops over active companies with that `ats`. If one company fails it records `slug: message` in the error list and keeps going. It updates `lastCheckedAt`, plus `lastMatchAt` when it keeps a job.
  - `ingestBoardSource(db, src: BoardSource): Promise<RunResult>`
  - `type RunResult = { source: string; fetched: number; kept: number; errors: string[] }`. Each call writes one `runs` row where `ok` is `errors.length === 0`, and `error` holds the joined errors truncated to 2000 characters.
  - `worker/index.ts`
    - On start it runs migrate and seeds from `data/seed-companies.json`. Then it schedules cron jobs: `*/20 * * * *` for all 4 ATS sources, `0 * * * *` for Remotive/RemoteOK, and `0 9 * * *` for HN. Task 9 adds a `scorePending` call after each job, so leave a clear hook point for it.
    - `--once <name|all>` runs that source (and scoring) and exits.
    - An in-process lock skips a tick if the previous run of the same source is still going.
  - `data/seed-companies.json` has about 150 entries of remote-friendly US tech companies, each with its ATS and slug verified with curl (HTTP 200) when the list is created. Seed only verified slugs.

- [ ] **Step 1: Write failing tests.**
  - `filterJobs` drops `Engineering Manager` and `Remote (EMEA)` and keeps `Frontend Engineer`/`Miami, FL`.
  - **Review Focus #1** — test `"one failing company does not stop the run"`: seed two greenhouse companies, `good` and `gone`. The stub returns the fixture for `good` and 404 for `gone`. Expect `kept > 0`, `errors` to have length 1 and contain `'gone'`, the `runs` row to have `ok: false`, and both companies to still exist.
- [ ] **Step 2:** Run `npm test -- ingest`. Expected: FAIL.
- [ ] **Step 3:** Implement it (install `node-cron`). Build the seed list with a short throwaway script in the scratchpad that curls each candidate slug. Don't commit that script.
- [ ] **Step 4:** Run `npm test -- ingest`. Expected: PASS.
- [ ] **Step 5:** Run `npm run worker -- --once greenhouse`, then `sqlite3 data/roleradar.db "select count(*), locClass from jobs group by locClass; select * from runs order by id desc limit 1;"`. Expected: some jobs exist and no row has `locClass = 'reject'`. Repeat the check for `remotive` and `hn`.
- [ ] **Step 6:** Commit: `feat: ingest pipeline, run log, seed companies, worker`

### Task 9: LLM wrapper and fit scoring

**Files:**
- Create: `lib/llm/{index,gemini,ollama,prompts,rateLimit}.ts`, `lib/pipeline/score.ts`, `tests/llm/score.test.ts`

**Interfaces:**
- Consumes: `getProfile`, `listJobs`, and the `scores` and `jobs` tables.
- Produces:
  - `interface Llm { name: string; json<T>(prompt: string, schema: object): Promise<T> }`. The Gemini version uses `@google/genai` with `responseMimeType: 'application/json'` and `responseSchema`. The Ollama version POSTs to `http://localhost:11434/api/generate` with `format: schema` and `stream: false`.
  - `getLlm(): Llm`, chosen by `LLM_PROVIDER`.
  - `createRateLimiter(rpm: number)` returns `<T>(fn: () => Promise<T>) => Promise<T>`, which spaces calls at least `60000/rpm` ms apart. The default is 10 rpm to stay well under the Gemini free tier.
  - `type FitScore = { score: number /* 0–100 int */; reasons: string[] /* 2–3 */; redFlags: string[]; salary: string | null; locClass?: 'remote_us'|'south_florida'|'reject' /* only when asked */ }`
  - `buildScorePrompt(resumeText: string, profile: Profile, job: Job, askLocation: boolean): string`. The prompt states the eligibility rule from Global Constraints. It also states that Vit is a fullstack developer with a frontend focus.
  - `scorePending(db, llm?: Llm, opts?: { limit?: number /* 25 */ }): Promise<{ scored: number; skipped: 'no_resume' | null; failed: number }>`
    - It selects unscored jobs where `locClass` is not `reject`. If there's no `resumeText`, it returns `skipped: 'no_resume'` and makes no LLM calls.
    - It validates the score as an integer from 0 to 100 and clamps it.
    - For `unknown` jobs it passes `askLocation`, writes back the returned `locClass`, and doesn't save a score when the result is `reject`.
    - When a call throws or validation fails it counts as `failed`, writes no row, and the job is retried next cycle.

- [ ] **Step 1: Write failing tests** using a fake `Llm`.
  - Happy path: the fake returns `{score: 91, reasons:['a','b'], redFlags:[], salary:null}`. A `scores` row exists with `score 91` and `model` set to the fake's name.
  - **Review Focus #4** — test `"429 or bad JSON leaves job unscored"`: the fake throws `new Error('429 RESOURCE_EXHAUSTED')` for job A and returns `{score:'high'}` for job B. The result is `{scored:0, failed:2}`, there are no `scores` rows, and a second call with a good fake scores both.
  - **Review Focus #5** — test `"no resume skips scoring"`: with an empty profile, the result is `skipped:'no_resume'` and the fake is never called.
  - Unknown location: the fake returns `locClass:'reject'`, so the job's `locClass` is updated to `reject` and no score row is written.
  - Rate limiter: with fake timers and `rpm: 60`, three calls take at least 2000 ms.
- [ ] **Step 2:** Run `npm test -- llm`. Expected: FAIL.
- [ ] **Step 3:** Implement it (install `@google/genai`). Hook `scorePending` into the worker after every ingest.
- [ ] **Step 4:** Run `npm test -- llm`. Expected: PASS.
- [ ] **Step 5:** With `GEMINI_API_KEY` set and a resume uploaded, run `npm run worker -- --once greenhouse` and check `sqlite3 data/roleradar.db "select score, reasons from scores limit 5"`. Expected: plausible scores with readable reasons.
- [ ] **Step 6:** Commit: `feat: gemini/ollama llm wrapper and fit scoring`

### Task 10: Dashboard, jobs list, and job detail

**Files:**
- Create: `app/page.tsx` (replacing the placeholder), `app/jobs/page.tsx`, `app/jobs/[id]/page.tsx`, `app/api/jobs/[id]/route.ts`, `app/api/visit/route.ts`, `components/{job-row,score-badge,loc-chip,job-shortcuts,source-health}.tsx`, `lib/repo/dashboard.ts`, `tests/repo/dashboard.test.ts`

**Interfaces:**
- Consumes: `listJobs`, `getJob`, `setJobStatus`, `getSetting`/`setSetting`, `getProfile`, the `runs` table.
- Produces:
  - `getDashboard(db): Promise<{ newSinceVisit: JobWithScore[]; topMatches: JobWithScore[]; counts: { new: number; unscored: number; scoredToday: number }; sourceHealth: { source: string; lastRunAt: number; ok: boolean; error: string | null }[]; needsResume: boolean; lastVisitAt: number | null }>`
    - `newSinceVisit` holds jobs with `firstSeenAt > lastVisitAt` (or all jobs if there's no visit yet) that aren't dismissed, sorted by score.
    - `topMatches` holds jobs scoring 75 or more with status `new` or `seen`, limit 10.
  - `PATCH /api/jobs/[id]` with `{status}` accepts only `seen|dismissed|queued|applied` and returns 400 otherwise.
  - `POST /api/visit` sets `lastVisitAt = Date.now()`. A client component on the dashboard calls it **on unmount or page hide**, so the current visit's "new" list doesn't empty out while Vit is reading it.

- [ ] **Step 1: Write failing tests.**
  - With `lastVisitAt = T`, a job first seen at T−1 is not in `newSinceVisit` and a job seen at T+1 is.
  - A dismissed job is excluded from both lists.
  - `needsResume` is true when the profile has no `resumeText`.
  - `sourceHealth` returns the latest run per source.
- [ ] **Step 2:** Run `npm test -- dashboard`. Expected: FAIL.
- [ ] **Step 3:** Implement `getDashboard` and the API routes.
- [ ] **Step 4:** Run `npm test -- dashboard`. Expected: PASS.
- [ ] **Step 5:** Build the UI (server components plus small client islands).
  - Dashboard: a "Upload your resume to enable scoring" banner that links to `/settings` when `needsResume` is true. A "New since last visit (N)" section first, then Top matches, then a strip of count cards, then a source-health strip with a dot per source (green if ok, red if not, with the error in a tooltip).
  - `JobRow`: title, company, `LocChip` (Remote US / South FL / Unknown), `ScoreBadge` (≥85 green, ≥70 amber, below that muted, "—" if unscored), relative posted/first-seen age, and the source list.
  - `/jobs`: filters as URL search params (`q`, `loc`, `minScore`, `status`).
  - `/jobs/[id]`: the description, score reasons, red flags, salary, and an "Open posting" link. Opening it PATCHes the job to `seen`.
  - `JobShortcuts`: `j`/`k` move the focused row, `o` opens the apply URL in a new tab and marks it seen, `d` dismisses, and `a` marks it queued. (The full apply flow comes in Phase 5. For now `a` only queues and opens the URL.)
- [ ] **Step 6:** Verify end to end. Run `npm run dev:all`, open `http://localhost:3000`, and with Playwright MCP check that dark mode is the default and the light toggle works, the new list renders with location chips and scores, `d` removes a row, and leaving and coming back resets the "new" count. Check a phone-width layout too.
- [ ] **Step 7:** Commit: `feat: dashboard, jobs list and detail with keyboard triage`
