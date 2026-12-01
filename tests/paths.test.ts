import { describe, expect, it } from "vitest";
import { backupDir, dataDir, defaultDbUrl, resumeFile } from "@/lib/paths";

describe("data locations", () => {
  it("keeps data in Application Support on macOS, outside iCloud-synced folders", () => {
    expect(dataDir({}, "darwin", "/Users/v", "/repo")).toBe("/Users/v/Library/Application Support/RoleRadar");
  });

  it("uses the repo's data folder on other platforms", () => {
    expect(dataDir({}, "linux", "/home/v", "/repo")).toBe("/repo/data");
  });

  it("ROLERADAR_DATA_DIR overrides the default", () => {
    expect(dataDir({ ROLERADAR_DATA_DIR: "/x" }, "darwin", "/Users/v", "/repo")).toBe("/x");
  });

  it("derives the database URL and resume file from the data folder", () => {
    expect(defaultDbUrl("/d")).toBe("file:/d/roleradar.db");
    expect(resumeFile("/d")).toBe("/d/resume.pdf");
  });

  it("backs up to Documents unless ROLERADAR_BACKUP_DIR is set", () => {
    expect(backupDir({}, "/Users/v")).toBe("/Users/v/Documents/RoleRadar Backups");
    expect(backupDir({ ROLERADAR_BACKUP_DIR: "/b" }, "/Users/v")).toBe("/b");
  });
});
