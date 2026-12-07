import { getDb, migrate } from "@/lib/db/client";
import { loadEnvFiles } from "@/lib/load-env";
import { backupDir } from "@/lib/paths";

// Same env files as the worker, so this migrates the database the app uses and copies it to the same backup folder.
loadEnvFiles();

// Copies the database to the backup folder first when migrations are pending, as the app does on start.
migrate(getDb(), { safetyCopyDir: backupDir() }).then(() => console.log("migrated"));
