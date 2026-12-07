import { existsSync } from "node:fs";
import { getDb, migrate } from "@/lib/db/client";
import { backupDir } from "@/lib/paths";

// Same env files as the worker, so this migrates the database the app uses and copies it to the same backup folder.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

// Copies the database to the backup folder first when migrations are pending, as the app does on start.
migrate(getDb(), { safetyCopyDir: backupDir() }).then(() => console.log("migrated"));
