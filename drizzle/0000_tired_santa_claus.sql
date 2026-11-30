CREATE TABLE `attempts` (
	`key` text PRIMARY KEY NOT NULL,
	`failures` integer NOT NULL,
	`window_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`shares_a` integer NOT NULL,
	`shares_b` integer NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`name_mode` text DEFAULT 'custom' NOT NULL,
	CONSTRAINT "shares_a_nonnegative" CHECK("categories"."shares_a">=0),
	CONSTRAINT "shares_b_nonnegative" CHECK("categories"."shares_b">=0),
	CONSTRAINT "positive_total_shares" CHECK("categories"."shares_a"+"categories"."shares_b">0),
	CONSTRAINT "category_name_mode" CHECK("categories"."name_mode" IN ('custom','participant_a_full','participant_b_full'))
);
--> statement-breakpoint
CREATE TABLE `currencies` (
	`code` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`rate` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`rate_source` text,
	`rate_date` text,
	`rate_fetched_at` text
);
--> statement-breakpoint
CREATE TABLE `entries` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`payer` text NOT NULL,
	`amount` text NOT NULL,
	`currency` text NOT NULL,
	`rate` text NOT NULL,
	`category_id` integer NOT NULL,
	`category_name` text NOT NULL,
	`shares_a` integer NOT NULL,
	`shares_b` integer NOT NULL,
	`total_cents` integer NOT NULL,
	`a_cents` integer NOT NULL,
	`b_cents` integer NOT NULL,
	`impact_cents` integer NOT NULL,
	`memo` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "valid_payer" CHECK("entries"."payer" IN ('A','B')),
	CONSTRAINT "conserved_amount" CHECK("entries"."a_cents"+"entries"."b_cents"="entries"."total_cents")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entries_request_id_unique` ON `entries` (`request_id`);--> statement-breakpoint
CREATE INDEX `entries_created` ON `entries` (`created_at`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`password_version` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`name_a` text NOT NULL,
	`name_b` text NOT NULL,
	`opening_cents` integer DEFAULT 0 NOT NULL,
	`opening_at` text NOT NULL,
	CONSTRAINT "single_settings" CHECK("settings"."id"=1)
);
