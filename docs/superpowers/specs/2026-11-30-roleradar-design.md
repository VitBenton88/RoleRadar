# RoleRadar: Design & Build Plan

## Context
Vit is a fullstack developer with a frontend focus, and he's job hunting. His biggest time sink is **finding** relevant roles early enough, not filling out forms. Eligible roles are **remote (US)**, or **hybrid/onsite in South Florida** (Miami-Dade, Broward, Palm Beach). His current sources are LinkedIn, Indeed/Glassdoor, and company career pages. RoleRadar is a single-user, local-first Next.js app. It finds matching postings as early as possible, scores them with AI, auto-applies only when that's safe, and queues everything else for him to apply manually. Paid APIs are out.

The repo (`/Users/vitbenton/Desktop/Repos/RoleRadar`) is empty. This is a greenfield build.

## Decisions (from the conversation)
- **Biggest pain point:** discovery speed. Applying is secondary.
- **Auto-apply policy:** submit automatically only when the fit score is above a threshold **and** the form has no free-text or unknown questions. Everything else goes to a manual queue with answers pre-drafted.
- **Alerts:** dashboard only. No push notifications or email. The dashboard has a prominent "New since last visit" view.
- **Watchlist:** auto-discovered, then curated by Vit (add, remove, mute companies).

## My calls (veto any of these)
- **Database: SQLite** via Drizzle ORM + better-sqlite3. One user, runs locally, no server to maintain.
- **AI: Google Gemini free tier** (current Flash model), called through a small `llm` wrapper so local **Ollama** can be swapped in. The Claude API was left out because it isn't free.
- **Background work:** a separate **worker process** in the same repo (`npm run worker`, using node-cron) that shares the `lib/` code. `npm run dev:all` starts Next and the worker together. Polling from Next API routes would break on hot reload and isn't reliable.
- **LinkedIn/Indeed/Glassdoor are never scraped** (doing that breaks their terms and gets accounts banned). They're covered by the free tiers of **JSearch (RapidAPI)**, which pulls from Google Jobs and so includes LinkedIn, Indeed, and Glassdoor listings, and **Adzuna**. The free quotas are small, so these run a few times a day.
- **UI:** Tailwind v4 + shadcn/ui, next-themes (dark by default), Geist fonts, subtle borders.
- **Runs locally?** Yes. The one limit is that polling only happens while the Mac is awake and the worker is running.

## Architecture
```
app/                    Next.js 16 App Router (SSR pages + API routes)
  (dashboard)/page.tsx  New since last visit, top matches, queue counts
  jobs/                 Filterable list + [id] detail (score reasoning, apply status)
  queue/                Manual-apply queue with drafted answers + "open & prefill"
  applied/              History with submission screenshots
  companies/            Watchlist: add/remove/mute, source, last checked
  settings/             Profile, resume upload, thresholds, API keys status
  api/                  profile, resume upload, job actions, apply triggers
lib/
  db/schema.ts          companies, jobs, scores, applications, profile, settings, runs
  sources/              greenhouse.ts, lever.ts, ashby.ts, workable.ts,
                        remotive.ts, remoteok.ts, hn.ts, jsearch.ts, adzuna.ts
                        (all implement one shared `Source` interface → NormalizedJob[])
  pipeline/             normalize → dedupe → locationFilter → titleFilter → score
  location.ts           remote-US vs South Florida city/county list vs reject
  llm/                  gemini.ts, ollama.ts, prompts (score, location tie-break, draft answers)
  apply/                formInspect.ts (question schema), classify.ts, playwright fillers per ATS
worker/index.ts         cron schedules: ATS every 20 min, remote boards hourly,
                        JSearch/Adzuna ~3x/day, discovery daily
data/                   roleradar.db, resume.pdf, screenshots/ (gitignored)
```

### Sources (all free)
| Source | Endpoint | Cadence |
|---|---|---|
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true` | 20 min |
| Lever | `api.lever.co/v0/postings/{slug}?mode=json` | 20 min |
| Ashby | `api.ashbyhq.com/posting-api/job-board/{slug}` | 20 min |
| Workable | `apply.workable.com/api/v1/widget/accounts/{slug}` | 20 min |
| Remotive, RemoteOK | public JSON APIs | hourly |
| HN "Who's Hiring" | Algolia HN API, monthly thread | daily |
| JSearch (LinkedIn/Indeed/Glassdoor via Google Jobs) | RapidAPI free tier | ~3x/day |
| Adzuna | free API key | ~3x/day |

### Watchlist discovery
1. Start from a bundled seed list of known Greenhouse, Lever, and Ashby company slugs (`data/seed-companies.json`).
2. **Self-growing:** when a JSearch, Adzuna, or remote-board result links to a `greenhouse.io`, `lever.co`, `ashbyhq.com`, or `workable.com` apply URL, pull out the company slug and add it to the watchlist automatically. From then on that company is polled directly, which is fast.
3. Companies that go 60 days without a matching role are polled less often. Muted companies are skipped.

### Matching pipeline
1. **Normalize** each posting to a common shape: title, company, location text, remote flag, description, apply URL, ATS type, and posted date.
2. **Dedupe** using a hash of company + normalized title + location. Each match keeps all of its sources, and the earliest-seen source is preferred.
3. **Cheap filters** (no AI): titles must match frontend, fullstack, UI, React, or web engineer at mid-to-senior level, and exclude titles like staff manager or iOS-only.
4. **Location classification:** remote-US (reject remote roles limited to the EU or other non-US regions), South Florida (a city list for Miami, Fort Lauderdale, Boca, West Palm, Doral, and so on), or reject. Ambiguous cases go to Gemini.
5. **AI fit score** (0–100), comparing the posting with the resume and profile. It returns the score, 2–3 reasons, any red flags, and a salary guess if one is listed. Only jobs that pass steps 3–4 are scored, to stay inside the free-tier limits. Calls go through a rate-limited queue.

### Apply flow
- **Inspect the form:** Greenhouse publishes its question schema (`.../jobs/{id}?questions=true`), and Lever and Ashby forms are parsed from the posting page. Each question is mapped to a profile field (name, email, phone, links, work authorization, sponsorship, location, salary expectation, EEO answers defaulting to "decline").
- **Auto-eligible** means the ATS is Greenhouse, Lever, or Ashby, every required question maps to a profile field, there are no free-text essay questions, and the score is at least the threshold (default **85**, configurable).
- **Auto-submit:** Playwright fills the form, uploads the resume, takes a screenshot, and submits. If it hits a CAPTCHA or any field it can't fill, it falls back to the manual queue. Safety guards: **dry-run mode is ON by default** (it fills the form and takes a screenshot but doesn't submit) until Vit turns it off, there's a daily cap (default 10), and a company is never applied to twice for the same role.
- **Manual queue:** shows the job with Gemini-drafted answers for the free-text questions (editable and copyable) and an "Open & prefill" button that opens a headed Playwright browser with the known fields already filled. Workday, LinkedIn, and Indeed jobs always land here with a direct link.

### Data model (SQLite / Drizzle)
`companies(id, name, ats, slug, status[active|muted], discovered_via, last_checked_at, last_match_at)`
`jobs(id, dedupe_hash, company_id, title, location_text, loc_class, remote, description, apply_url, ats, posted_at, first_seen_at, sources_json, status[new|seen|queued|applied|dismissed])`
`scores(job_id, score, reasons_json, red_flags_json, model, created_at)`
`applications(id, job_id, mode[auto|manual|dry_run], status, answers_json, screenshot_path, submitted_at, error)`
`profile(single row: contact, links, work_auth, salary, resume_path, resume_text, eeo_json)`
`settings(threshold, dry_run, daily_cap, poll intervals)` · `runs(source, started_at, ok, counts, error)`

### UI
Minimal and developer-focused, dark mode by default with a light toggle, generous whitespace, subtle borders and shadows. The dashboard shows a "New since last visit" list (score badge, location chip, posted age, source) above counts (queued, auto-applied today, sources healthy) and a source-health strip built from `runs`. Each job row has keyboard shortcuts: `a` apply, `d` dismiss, `o` open.

## Build phases
1. **Scaffold:** `create-next-app` (Next 16, TS, Tailwind), shadcn/ui, next-themes, Drizzle + SQLite schema and migrations, app shell, settings/profile page, resume upload with PDF text extraction (`unpdf`).
2. **Ingestion:** the `Source` interface; Greenhouse, Lever, Ashby, and Workable adapters; Remotive, RemoteOK, and HN; normalize and dedupe; the worker with node-cron; the `runs` log; a seed company list.
3. **Matching:** title and location filters (unit-tested with real location strings), the Gemini wrapper with rate limiting, scoring, and the dashboard and jobs pages.
4. **Wider coverage:** JSearch and Adzuna adapters, plus watchlist self-discovery from apply URLs and the Companies page.
5. **Manual apply:** form inspection, mapping questions to profile fields, AI-drafted answers, the queue page, and "Open & prefill" with Playwright.
6. **Auto-apply:** the eligibility classifier, Playwright submitters for Greenhouse, Lever, and Ashby, dry-run on by default, the daily cap, screenshots, and the Applied page.

Phases 1–3 deliver the core value (fast discovery). Phases 4–6 build on it.

## Env / keys (all free)
`GEMINI_API_KEY` (Google AI Studio) · `RAPIDAPI_KEY` (JSearch) · `ADZUNA_APP_ID` / `ADZUNA_APP_KEY`. Ollama is optional and needs no key.

## Verification
- **Unit tests (Vitest):** location classifier (for example "Remote - US", "Remote (EMEA)", "Fort Lauderdale, FL (Hybrid)", "Orlando, FL"), title filter, dedupe hashing, and question-to-profile mapping.
- **Adapter tests:** run each source once against real public boards (for example a known Greenhouse slug) through `npm run worker -- --once <source>` and check the rows in SQLite.
- **End to end:** run `npm run dev:all`, upload a resume, and confirm that within one cycle the dashboard shows scored jobs with correct location chips. Check the jobs pages in the browser through Playwright MCP.
- **Auto-apply:** leave dry-run on and trigger it on a real Greenhouse posting. Confirm every field gets filled and a screenshot is saved without submitting. Only then turn dry-run off, and do that yourself.
