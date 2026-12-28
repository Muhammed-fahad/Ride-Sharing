CREATE TABLE `trip_push` (
	`account` text PRIMARY KEY NOT NULL,
	`endpoint` text NOT NULL,
	`expires` integer NOT NULL,
	`pending` integer DEFAULT 0 NOT NULL,
	`retry` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trip_push_endpoint_unique` ON `trip_push` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_due` ON `trip_push` (`retry`,`pending`);--> statement-breakpoint
CREATE INDEX `trip_session` ON `trip_fix` (`session`);