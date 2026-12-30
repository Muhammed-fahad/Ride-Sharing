ALTER TABLE `trip_push` ADD `categories` integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE `trip_push` ADD `quiet_start` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `trip_push` ADD `quiet_end` integer DEFAULT 0 NOT NULL;