import { getDb, migrate } from "@/lib/db/client";

migrate(getDb()).then(() => console.log("migrated"));
