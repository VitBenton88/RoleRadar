import { existsSync } from "node:fs";

/**
 * Load .env.local, then .env, into process.env (a variable already set wins). Call it before anything reads the
 * environment: the database path (ROLERADAR_DATA_DIR) and the API keys are read when first used, not on import.
 */
export function loadEnvFiles(): void {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
}
