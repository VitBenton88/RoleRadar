# RoleRadar

A local, single-user job radar. A background worker watches company job boards, aggregators and USAJOBS (federal) for **frontend and fullstack roles** that are either **remote in the US** or **hybrid/onsite in South Florida** (Miami-Dade, Broward, Palm Beach). It scores each new posting against your resume with Gemini, and a dashboard shows you what's new and worth applying to.

It runs entirely on your machine. There's no hosted service and no account, and the data stays in a local SQLite file.

## How it works

```
 sources ──► title + location filter ──► dedupe into SQLite ──► AI fit score ──► dashboard
 (worker)        (lib/titles.ts,            (roleradar.db)         (Gemini, free    (Next.js app)
                  lib/location.ts)                                  tier)
```

**Two processes share one database:**

- **Worker** (`worker/index.ts`): a long-running Node process. On a schedule it fetches jobs, filters them, stores new ones, scores them and writes an activity log. It sends a heartbeat every minute so the dashboard knows it's alive.
- **Web app** (Next.js 16): Dashboard, Jobs, Applied, Activity, Profile and Settings pages. It only reads and updates the database, and it listens on `127.0.0.1` only.

**Sources:**

| Source | What | How often |
|---|---|---|
| Greenhouse, Lever, Ashby, Workable | Every open job at each watched company (`data/seed-companies.json`, plus companies discovered automatically) | Every 20 min |
| Remotive, RemoteOK | Remote software-dev feeds | Hourly |
| Hacker News "Who is hiring?" | Current month's thread | Daily, 9am |
| JSearch (Google for Jobs via RapidAPI) | LinkedIn, Indeed, ZipRecruiter, Glassdoor and more, from 5 searches | Daily, 8am |
| USAJOBS (official API) | Federal IT jobs (series 2210): remote, and within 75 miles of Miami. Off until you turn on Government jobs in Settings | Daily, 7am |

Every source has its own switch in **Settings → Job sources**. All are on by default except Government jobs. Turning one off stops it fetching from its next run; jobs it already found stay. Turning off a company board also stops RoleRadar closing that board's postings when they come down.

**Filtering and scoring:**

- **Titles** must look frontend, fullstack, UI, React, Vue or web, and not manager, staff, intern, mobile or QA. USAJOBS postings may also be "IT Specialist (APPSW)", the federal title for software developers (not supervisory).
- **Locations** are classified as Remote US, South Florida, Unknown (the AI decides) or rejected. A remote posting that names no place ("Anywhere", plain "Remote") is Unknown unless its title says US or names another region: those are often worldwide or nearshore hiring, so the AI checks them while scoring, at no extra quota.
- **Scoring** only covers postings from the last 14 days, freshest first.
- **Companies are discovered automatically.** When a JSearch result links to a company's own Greenhouse, Lever, Ashby or Workable board, that company is added to the watchlist.
- **Closed jobs are retired.** A job that disappears from its company's board is marked closed, and it reopens only if that board lists it again. Aggregators often keep listing filled jobs, so you can also mark a dead posting closed yourself. A job you closed stays closed, whatever the feeds say.

**AI scoring** uses Gemini's free tier through a fallback chain (`gemini-3.8-flash` → … → `gemini-3.1-flash-lite`). Free quotas are per model, so when one model is overloaded or out of today's quota, the next one is tried. A model that has used its daily quota is skipped until midnight Pacific.

## Setup

Requires Node.js 22 or newer (developed on Node 26; `nvm use` picks it up from `.nvmrc`).

```bash
npm install
cp .env.example .env.local   # then fill in the keys below
npm run dev:all              # web app + worker together
```

Open http://127.0.0.1:3000, go to **Profile**, fill in your profile and upload your resume PDF. Jobs appear as each source's schedule comes round (company boards within 20 minutes), and scoring follows each run.

To fill the list straight away, run a source once: `npm run worker -- --once remotive`. `--once all` works too, but it also runs JSearch, which spends 5 of its 200 free monthly requests.

### API keys (all free)

| Variable | Where to get it | Used for |
|---|---|---|
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/apikey) | Fit scores |
| `RAPIDAPI_KEY` | [JSearch on RapidAPI](https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch): subscribe to the free Basic plan | LinkedIn/Indeed results |
| `USAJOBS_API_KEY`, `USAJOBS_EMAIL` | [USAJOBS API request](https://developer.usajobs.gov/APIRequest/Index). The email is the one you registered with; USAJOBS requires it as the User-Agent | Federal jobs |

Without `GEMINI_API_KEY`, jobs are still found but not scored. Without `RAPIDAPI_KEY`, JSearch is skipped. Government jobs are off by default: turn them on in **Settings → Job sources**, then add the USAJOBS pair. While they're off, USAJOBS never runs and nothing about it is logged. After turning them on, restart the worker to fetch right away; otherwise the first run is at 7am.

### Optional settings (`.env.local`)

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_MODELS` | the 5-model chain | Comma-separated models to try, in order |
| `GEMINI_MODEL` | none | Move one model to the front of the chain |
| `GEMINI_RPM` | `4` | Requests per minute per model (free tier allows 5) |
| `LLM_PROVIDER` | `gemini` | `ollama` to score with a local model instead |
| `OLLAMA_MODEL` / `OLLAMA_HOST` | `llama3.1` / `http://localhost:11434` | Ollama settings |
| `DATABASE_URL` | see **Where your data lives** | SQLite file location |
| `ROLERADAR_DATA_DIR` | see **Where your data lives** | Folder for the database and resume |
| `ROLERADAR_BACKUP_DIR` | `~/Documents/RoleRadar Backups` | Where nightly backups go |

## Using it

**Job statuses:** every job is **new** until you open it, then **seen**. From there you can **queue** it to apply later, mark it **applied**, **dismiss** it (not interested) or mark it **closed** (the posting is gone). The worker also closes jobs that leave their company's board.

- **Dashboard**:
  - The worker status line: last check, next check, jobs waiting for a score, scored today, and source health.
  - **New**: jobs from the last 14 days you haven't acted on, best match first, 10 to a page (Previous / Next below the list), with a count of unread ones. Opening a job marks it read; it stays here until you mark it applied, queue, dismiss or close it.
  - **Queued to apply**, with Mark applied, Remove and Closed buttons.
  - **Top matches**: scored 85+ shown in green, 75+ listed, posted in the last 14 days.
  - A **Mark applied** button on every job (just the box on phones). Once pressed it reads **Applied**, and the job stays in the list for a few seconds (long enough to undo), then leaves lists that don't show applied jobs.
  - A **Preview** button (eye icon) on every job, in every list, opens a quick look without leaving the page: the fit reasons and red flags, the start of the description, and buttons to queue, mark applied, dismiss, close or open the posting. **Full details** goes to the job page. Like opening a job, previewing marks it read.
  - A **Fresh match** chip marks jobs scored 85+ and posted in the last 24 hours. Fresh matches in South Florida also get a violet edge and stand out as top priority.
  - **Unread** (blue, with a bold title) or **Read** shows whether you've opened a job yet.
  - A **Gov** chip marks government jobs: anything from USAJOBS, or with an apply link on a .gov/.mil site, GovernmentJobs.com or Florida's People First.
  - Empty sections shrink to one line, and sources only show up when one has failed or fallen behind.
- **Live updates**: pages update on their own when the worker finds or scores jobs, with no reload. New jobs wait behind a "N new jobs · Show" bar, so the list doesn't shift while you're reading it.
- **Undo**: every dismiss, queue, applied or closed change shows a toast with Undo, and Cmd+Z (Ctrl+Z on Windows and Linux) undoes the last 10. Opening a job, which marks it seen, isn't undoable.
- **Fit score**: the number on each job (0–100) is how well it matches your resume, labelled **Fit** above each list on wider screens. Scores of 85+ are green.
- **Jobs**: two tabs, each with its count, 20 jobs to a page (Previous / Next below the list).
  - **Applied** (the default): a to-do-style record of every job you've marked applied, with the date, most recently applied first. Search by title or company. Press **Applied** again to undo. The old `/applied` address redirects here.
  - **All jobs** (`/jobs?view=all`): everything that passed the filters, best match first, with search, location, score and status filters. By default it shows active jobs (new, seen and queued); choose a status to see dismissed or closed ones, or All.
- **Job page**: the full description and score reasons, with a **Mark applied** button and a **Posting closed** button for dead postings (Reopen undoes it).
- **Activity**: what the worker did, grouped by day (runs, scoring, problems). Kept for 30 days.
- **Profile**: your details and resume PDF, used for fit scoring. Scoring stays off until a resume is uploaded.
- **Settings**: Job sources, one switch per source, grouped into company boards and job boards. All on by default except Government jobs. A source that's off doesn't show under "Sources needing attention".
- **On phones**, the nav links move into a menu button in the header.
- **Keyboard** (dashboard and Jobs):

  | Key | Action |
  |---|---|
  | `j` / `k` | Move |
  | `o` | Open the posting |
  | `x` | Mark applied (again to undo) |
  | `a` | Queue to apply |
  | `d` | Dismiss |
  | `c` | Mark the posting closed |
  | `⌘Z` / `Ctrl+Z` | Undo the last change |

**Adding companies to watch:**

1. Find the company's job board system and slug from a job URL, e.g. `jobs.lever.co/acme/…` is `lever` / `acme`.
2. Add `{ "name": "Acme", "ats": "lever", "slug": "acme" }` to `data/seed-companies.json`.
3. Restart the worker.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev:all` | Web app and worker together (Ctrl+C stops both) |
| `npm run dev` / `npm run worker` | Each one alone |
| `npm run worker -- --once <source\|all>` | Run one source (and scoring) once, then exit, e.g. `--once remotive` |
| `npm test` | Vitest suite (in-memory SQLite, recorded fixtures, jsdom for component tests, no network) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm run db:generate` | Create a migration after changing `lib/db/schema.ts` |
| `npm run db:migrate` | Apply pending migrations without starting the app (saves a copy to the backup folder first) |
| `npm run db:move` | One-time: move a database from the old `data/` folder to the data folder below (stop the app first) |

The worker doesn't reload code changes, so restart it after pulling updates. Migrations apply automatically on start, after a copy of the database is saved to the backup folder (see **Backups** below).

## Where your data lives

- **Database and resume:** `~/Library/Application Support/RoleRadar/` on macOS, `data/` elsewhere. On a Mac they're kept out of the repo because Desktop and Documents are often synced by iCloud, and iCloud syncing a database while it's open can corrupt it.
- **Repo in an iCloud folder:** iCloud also syncs `.next`, and its duplicate files (`… 2.js`) can break the dev server with a `ChunkLoadError`. iCloud skips anything named `*.nosync`, so with `npm run dev:all` stopped, keep `.next` there behind a symlink:

  ```bash
  rm -rf .next && mkdir .next.nosync && ln -s .next.nosync .next
  ```

  Leave `node_modules` a real folder: Turbopack follows a symlink to its real path, stops treating the packages as `node_modules`, and every page fails.
- **Backups:** every night at 3:30am (and when the worker starts, if today's is missing), a checked snapshot goes to `~/Documents/RoleRadar Backups/` as `roleradar-YYYY-MM-DD.db`, with a dated copy of your resume (`resume-YYYY-MM-DD.pdf`). The last 7 of each are kept, readable only by your user account. Before applying new migrations, the app also saves `pre-migrate-<timestamp>-<pid>.db` there (the last 3 are kept). To restore any of them, stop the app and copy it over `roleradar.db`, deleting the `-wal` and `-shm` files next to it.
- **Upkeep:** at 3am the worker prunes old activity and runs, compacts the database's write-ahead log and runs a quick integrity check. A problem with either shows up in the activity log.

## Limits and notes

- **It only runs while your machine is awake** and `npm run dev:all` is running. A missed JSearch run catches up on the next start.
- **Free-tier quotas:**
  - Gemini's daily caps are small, so scoring can pause until midnight Pacific.
  - JSearch allows about 200 requests a month. RoleRadar uses about 155 and stops at 190.
- **Privacy:** scoring sends your resume text and job descriptions to Google. On the free tier, Google may use that data to improve its products. USAJOBS receives your registered email with each request, because its API requires it. The database, resume and `.env.local` are never committed.
- **Security:** the app only answers to `127.0.0.1`/`localhost` (blocking DNS-rebinding tricks), refuses changes sent from other websites or from other apps on your machine (such as another dev server on a different port), can't be framed by another page, and only keeps `http(s)` apply links. Job text is fenced off in the scoring prompt so a posting can't instruct the model.
- **LinkedIn and Indeed are never scraped.** They're reached only through JSearch.
- **Applying is manual for now.** Prefilled applications and auto-apply are designed but not built.

## Project layout

```
app/                Next.js pages and API routes (dashboard, jobs with its Applied tab, activity, profile, settings)
components/         UI components (job list, status line, badges)
lib/sources/        One adapter per job source
lib/pipeline/       Ingest, scoring, normalization, company discovery, the worker's runner
lib/llm/            Gemini/Ollama clients, model fallback, prompts, rate limiting
lib/repo/           Database queries
lib/db/             Drizzle schema and client
worker/index.ts     The scheduler
proxy.ts            Localhost-only guard (Host and cross-site checks)
scripts/            One-off scripts: apply migrations, move the database
drizzle/            SQL migrations
tests/              Vitest tests and recorded fixtures
docs/superpowers/   Original design spec and implementation plan
```
