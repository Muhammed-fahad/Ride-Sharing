CREATE TABLE `trip_fix` (
	`ride` text PRIMARY KEY NOT NULL,
	`session` text NOT NULL,
	`driver` text NOT NULL,
	`rider` text NOT NULL,
	`lat` integer,
	`lng` integer,
	`sampled` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `trip_fix_expiry` ON `trip_fix` (`expires`);