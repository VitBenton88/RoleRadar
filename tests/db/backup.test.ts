import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { afterEach, describe, expect, it } from "vitest";
import { backupDb, BACKUPS_KEPT } from "@/lib/db/backup";
import { getDb, migrate } from "@/lib/db/client";
import { moveDatabase } from "@/lib/db/move";
import { getProfile, saveProfile } from "@/lib/repo/profile";
import { upsertJobs } from "@/lib/repo/jobs";
import { testDb } from "../helpers/db";

const DAY = 86_400_000;
const NOV_30 = new Date(2026, 10, 30, 3, 30).getTime();
const dirs: string[] = [];
/** Temp folder with a space in its name, like "Application Support"; removed after each test. */
const tempDir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "role radar-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const job = {
  source: "t",
  company: "Acme",
  title: "Frontend Engineer",
  locationText: "Remote - US",
  remote: true,
  description: "",
  applyUrl: "https://x",
  ats: "other" as const,
  postedAt: null,
  locClass: "remote_us" as const,
};

async function countJobs(file: string) {
  const client = createClient({ url: `file:${file}` });
  const res = await client.execute("SELECT count(*) AS n FROM jobs");
  client.close();
  return Number(res.rows[0].n);
}

describe("backupDb", () => {
  it("writes a dated, verified snapshot and a copy of the resume", async () => {
    const db = await testDb();
    await upsertJobs(db, [job]);
    const dir = tempDir();
    const resume = path.join(tempDir(), "resume.pdf");
    writeFileSync(resume, "%PDF-1.4 test");

    const file = await backupDb(db, { dir, resumeFile: resume, now: NOV_30 });
    expect(path.basename(file!)).toBe("roleradar-2026-11-30.db");
    expect(await countJobs(file!)).toBe(1);
    expect(readFileSync(path.join(dir, "resume-2026-11-30.pdf"), "utf8")).toBe("%PDF-1.4 test");
  });

  it("makes the backups readable only by you", async () => {
    const db = await testDb();
    const dir = path.join(tempDir(), "RoleRadar Backups"); // created by backupDb
    const resume = path.join(tempDir(), "resume.pdf");
    writeFileSync(resume, "%PDF-1.4 test");
    const file = await backupDb(db, { dir, resumeFile: resume, now: NOV_30 });
    const mode = (p: string) => statSync(p).mode & 0o777;
    expect(mode(dir)).toBe(0o700);
    expect(mode(file!)).toBe(0o600);
    expect(mode(path.join(dir, "resume-2026-11-30.pdf"))).toBe(0o600);
  });

  it("skips when today's snapshot already exists", async () => {
    const db = await testDb();
    const dir = tempDir();
    await backupDb(db, { dir, now: NOV_30 });
    expect(await backupDb(db, { dir, now: NOV_30 + 60_000 })).toBeNull();
  });

  it(`keeps only the newest ${BACKUPS_KEPT} snapshots and resume copies`, async () => {
    const db = await testDb();
    const dir = tempDir();
    const resume = path.join(tempDir(), "resume.pdf");
    writeFileSync(resume, "%PDF-1.4 test");
    for (let d = 0; d < BACKUPS_KEPT + 3; d++) await backupDb(db, { dir, resumeFile: resume, now: NOV_30 + d * DAY });

    const files = readdirSync(dir).filter((f) => f.endsWith(".db")).sort();
    expect(files).toHaveLength(BACKUPS_KEPT);
    expect(files[0]).toBe("roleradar-2026-12-03.db");
    expect(files.at(-1)).toBe("roleradar-2026-12-09.db");
    const resumes = readdirSync(dir).filter((f) => f.endsWith(".pdf")).sort();
    expect(resumes).toHaveLength(BACKUPS_KEPT);
    expect(resumes[0]).toBe("resume-2026-12-03.pdf");
  });
});

describe("backupDb leftovers", () => {
  it("removes half-written files a crash left on earlier days", async () => {
    const db = await testDb();
    const dir = tempDir();
    for (const f of ["roleradar-2026-11-01.db.partial", "resume-2026-11-01.pdf.partial", "notes.txt"]) writeFileSync(path.join(dir, f), "x");
    await backupDb(db, { dir, now: NOV_30 });
    expect(readdirSync(dir).sort()).toEqual(["notes.txt", "roleradar-2026-11-30.db"]);
  });
});

describe("moveDatabase", () => {
  async function oldSetup() {
    const from = path.join(tempDir(), "roleradar.db");
    const db = getDb(`file:${from}`);
    await migrate(db);
    await upsertJobs(db, [job]);
    const oldResume = path.join(path.dirname(from), "resume.pdf");
    writeFileSync(oldResume, "%PDF-1.4 mine");
    await saveProfile(db, { resumePath: "data/resume.pdf", resumeText: "React" });
    return { from, oldResume };
  }

  it("copies the database and resume to the new folder and points the profile at the new resume", async () => {
    const { from, oldResume } = await oldSetup();
    const toDir = path.join(tempDir(), "Application Support", "RoleRadar");

    await moveDatabase({ fromUrl: `file:${from}`, fromResume: oldResume, toDir });

    const to = path.join(toDir, "roleradar.db");
    expect(await countJobs(to)).toBe(1);
    expect(readFileSync(path.join(toDir, "resume.pdf"), "utf8")).toBe("%PDF-1.4 mine");
    const moved = getDb(`file:${to}`);
    expect((await getProfile(moved))?.resumePath).toBe(path.join(toDir, "resume.pdf"));
    expect(existsSync(from)).toBe(true); // the original is left in place until you delete it
  });

  it("refuses to overwrite an existing database at the destination", async () => {
    const { from, oldResume } = await oldSetup();
    const toDir = tempDir();
    writeFileSync(path.join(toDir, "roleradar.db"), "");
    await expect(moveDatabase({ fromUrl: `file:${from}`, fromResume: oldResume, toDir })).rejects.toThrow(
      /already exists/,
    );
  });
});
