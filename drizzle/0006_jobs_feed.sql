-- Hand-corrected: drizzle-kit split the coalesce() expression at its comma and quoted each half as a column.
CREATE INDEX `jobs_feed` ON `jobs` (`status`,`loc_class`,coalesce(`posted_at`, `first_seen_at`));
