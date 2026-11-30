CREATE TABLE `companies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`ats` text NOT NULL,
	`slug` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`discovered_via` text DEFAULT 'manual' NOT NULL,
	`last_checked_at` integer,
	`last_match_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `companies_ats_slug` ON `companies` (`ats`,`slug`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`dedupe_hash` text NOT NULL,
	`company_id` integer,
	`company` text NOT NULL,
	`title` text NOT NULL,
	`location_text` text NOT NULL,
	`loc_class` text NOT NULL,
	`remote` integer DEFAULT false NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`apply_url` text NOT NULL,
	`ats` text NOT NULL,
	`posted_at` integer,
	`first_seen_at` integer NOT NULL,
	`sources` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_dedupe_hash_unique` ON `jobs` (`dedupe_hash`);--> statement-breakpoint
CREATE TABLE `profile` (
	`id` integer PRIMARY KEY NOT NULL,
	`full_name` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`links` text DEFAULT '{}' NOT NULL,
	`work_auth` text DEFAULT '' NOT NULL,
	`needs_sponsorship` integer DEFAULT false NOT NULL,
	`salary_min` integer,
	`resume_path` text,
	`resume_text` text
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer NOT NULL,
	`ok` integer NOT NULL,
	`fetched` integer NOT NULL,
	`kept` integer NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `scores` (
	`job_id` integer PRIMARY KEY NOT NULL,
	`score` integer NOT NULL,
	`reasons` text NOT NULL,
	`red_flags` text NOT NULL,
	`salary` text,
	`model` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
