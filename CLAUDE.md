# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

RoleRadar is a local, single-user job finder. Its search criteria are deliberately tuned to one person: frontend/fullstack titles, remote US or South Florida. Don't refactor toward configurable criteria unless asked.

## Commands

```bash
npm run dev:all                      # web (127.0.0.1:3000) + worker together
npm run worker -- --once <source|all> # one ingest + scoring pass, then exit (e.g. --once remotive)
npm test                             # full Vitest suite (in-memory SQLite, recorded fixtures, jsdom for component tests, no network)
npx vitest run tests/repo/jobs.test.ts        # one file
npx vitest run tests/repo/jobs.test.ts -t "postedSince"   # one test by name
npm run typecheck && npm run lint
npm run db:generate                  # new migration after editing lib/db/schema.ts (migrations apply on start)
```

The worker doesn't hot-reload: after changing anything it imports, restart `npm run dev:all`.

## Architecture

There are two processes and one SQLite database (Drizzle + `@libsql/client`, WAL mode). Both processes run migrations on startup. `migrate()` in `lib/db/client.ts` retries once on a startup race between them.

- **Worker** (`worker/index.ts`): uses node-cron with schedules from `lib/schedule.ts` (`SOURCE_SCHEDULES`). The runner (`lib/pipeline/runner.ts`) holds a per-source lock. After each run, `afterRun` calls `scorePending`. The worker also handles the heartbeat (the dashboard's "worker running" state), nightly pruning and `maintainDb`, and a daily backup.
- **Web** (Next.js 16 App Router): reads and updates the database through `lib/repo/*`. Status changes go through `PATCH /api/jobs/[id]`.
- **Live updates**: `GET /api/live` is a server-sent events stream. It polls `PRAGMA data_version`, which changes only on commits from other connections (the worker), and sends a `liveSnapshot` (`lib/repo/live.ts`) when that snapshot changes; the minute heartbeat doesn't count. `components/live-updates.tsx`, mounted in the layout, uses `decideUpdate` (`lib/live-state.ts`): worker activity refreshes the page quietly, while job-list changes wait behind a "N new jobs · Show" bar.

The pipeline runs in this order:
1. **Source adapter** (`lib/sources/*`). There are two kinds: `CompanySource`, which fetches each watched company's ATS board, and `BoardSource`, which fetches an aggregator feed. Raw payload fields are typed `unknown` and read through `str()`, `obj()`, `items()`, `toMs()` and `fromUnixSeconds()` in `lib/sources/types.ts`, so one malformed posting (or a wrongly typed field) doesn't sink the batch. The HTTP client (`getJson`, `SourceError`) is in `lib/sources/http.ts`. `PartialFetchError` keeps the jobs fetched before a failure.
2. **`lib/pipeline/ingest.ts`** does these steps in order:
   - mojibake repair (`fixMojibake`)
   - the title filter (`lib/titles.ts`)
   - the location classifier (`lib/location.ts`: `remote_us | south_florida | unknown | reject`)
   - dropping non-http(s) links
   - the upsert, deduped by a hash of company + title + location (`lib/repo/jobs.ts`)
   - company auto-discovery from ATS apply URLs
   - retiring jobs that disappeared from their company's board (status `closed`)
3. **`lib/pipeline/score.ts`** scores unscored jobs from the last 14 days (`lib/freshness.ts`), freshest first. Which jobs are waiting is `awaitingScore()` in `lib/repo/jobs.ts`, shared with the dashboard's count.
   - It goes through `lib/llm/fallback.ts`, a chain of Gemini models with per-model daily quota tracking.
   - A batch stops on `daily_quota`, `rate_limited` or `unavailable`.
   - Any other failure bumps `score_failures`, and a job is skipped after 3.
   - Job text is fenced inside `<posting>` tags in `lib/llm/prompts.ts`.

Job statuses are defined in `lib/statuses.ts`: `new → seen/queued/applied/dismissed`, and `closed`. The worker closes jobs that leave their company's board; you can also mark a dead posting closed (key `c`, the Queued list's "Closed" button, or the job page), which sets `closedByUser`. A job you closed never reopens from a feed. A job the worker closed reopens only when its own company board lists it again (`reopens()` in `lib/repo/jobs.ts`). Applied jobs can't be closed. "New" on the dashboard means fresh and status `new` or `seen` (shown as Unread / Read); opening a job marks it `seen` but keeps it there. `listJobs` orders best match first (unscored last); the Applied page passes `order: "recentlyApplied"` to sort by `appliedAt` instead. There is no user-facing sort option.

Data lives outside the repo: `~/Library/Application Support/RoleRadar/` on macOS (`lib/paths.ts`, override with `ROLERADAR_DATA_DIR`). Backups go to `~/Documents/RoleRadar Backups/`. The `data/` folder in the repo holds only `seed-companies.json`.

### Next.js 16 specifics used here
- `cacheComponents` is on. Pages read the database inside `<Suspense>`, and `appDb()` / `requestNow()` (`lib/db/app.ts`) call `connection()` so the reads are dynamic.
- `proxy.ts` (formerly middleware) rejects any Host other than localhost (DNS rebinding) and cross-site non-GET requests. The pure logic is in `lib/security.ts`.
- `params` and `searchParams` are Promises. Use the global `PageProps<"/route">` / `RouteContext` types. `error.tsx` receives `retry`.

### Client job list
`components/job-list.tsx` updates statuses optimistically, using the pure helpers in `lib/job-list-state.ts`:
- `applyLocal` applies the change locally.
- `restoreJob` rolls back a failed save, for that job only.
- `mergeFromServer` merges fresh server data but keeps jobs touched during this visit.

After a successful save it calls `router.refresh()` inside `startTransition`. Keyboard shortcuts (j/k/o/a/d/x) only apply when `keyboard` is set.

Undo (Cmd/Ctrl+Z, plus a toast): `components/undo-provider.tsx`, mounted in the layout, keeps the last 10 status changes. Pure helpers live in `lib/undo.ts`. `JobList` and the job page's `AppliedToggle` push an entry after each successful save. The automatic new→seen from opening a job is not undoable. An undo sends `PATCH /api/jobs/[id]` with `{restore: {status, appliedAt}, from}` (`parseStatusPatch` in `lib/statuses.ts`). `restoreJobStatus` applies it only if the job is still `from`; otherwise it returns 409. This is the only way to set `new` from the UI, and `closed` is never restorable.

## Gotchas

- `lib/db/schema.ts` must use **relative imports** (e.g. `../statuses`), because drizzle-kit can't resolve `@/`.
- Scratch scripts that use top-level await must be `.mts` when run with tsx.
- Shared test helpers are in `tests/helpers/` (`testDb`, `makeJob`/`idsByTitle`/`scoreRow`, `tempDirs`, fetch stubs).
- Component tests live in `tests/components/*.test.tsx`. Each file starts with `// @vitest-environment jsdom` (the default is node), mocks `next/navigation` (and `next/link`, `@/lib/job-status-client` as needed), and calls `cleanup()` in `afterEach`, since Vitest globals are off. jsdom has no `scrollIntoView` or `EventSource`: stub them.
- Running `sqlite3` against a database path that doesn't exist creates an empty file. Point it at the Application Support database, and don't use `-readonly` (WAL mode).
- The repo is on the iCloud-synced Desktop, so `* 2.*` duplicate files can appear. They're gitignored and safe to delete once you've checked that the original exists. `.next` is a symlink to `.next.nosync`, which iCloud skips; keep it that way. Don't do the same to `node_modules`: Turbopack resolves the symlink's real path, stops treating packages as `node_modules`, and every page 500s.
- The project doesn't use Prettier. Don't reformat files.
- Free-tier limits: Gemini is about 5 requests a minute with a daily cap per model, and JSearch allows 200 requests a month (it stops at 190). Avoid test runs against the real network that spend quota.

## Rules for this repo

- Never read, print or commit `.env.local`, the database's profile and settings rows, the resume, or the backups. Pass the same rule to any subagent.
- When planning any change, consult the relevant subagents during or after the plan phase, before implementing. For example, use `ui-designer` for UI and copy, `nextjs-developer` or `react-specialist` for client code, and `typescript-pro` for server and data code. Fold their findings into the plan, and say which ones you're not taking.
- Usual workflow:
  1. Work on a feature branch, writing a failing test first.
  2. Run `typecheck`, `lint` and `npm test`.
  3. For UI changes, check the page in the browser (Playwright MCP).
  4. Commit.
- "Commit merge and push" means:
  1. Check README.md against the branch's changes (pages and UI notes, sources table, env vars, setup steps, project layout). Commit any updates on the branch first, or say that none were needed.
  2. Fast-forward `main` to the branch.
  3. Rerun `npm test`.
  4. `git push origin main`.
  5. Delete the branch.
- Parked work: prefilled manual applications and auto-apply (Phase 5/6 in `docs/superpowers/`) are designed but not built.
