CREATE TABLE `trip_call` (
	`ride` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`caller` text NOT NULL,
	`offer` text NOT NULL,
	`answer` text,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `call_expiry` ON `trip_call` (`expires`);