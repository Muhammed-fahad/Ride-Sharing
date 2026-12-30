CREATE TABLE `trip_message` (
	`id` text PRIMARY KEY NOT NULL,
	`ride` text NOT NULL,
	`sender` text NOT NULL,
	`body` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `chat_ride` ON `trip_message` (`ride`,`created`);--> statement-breakpoint
CREATE INDEX `chat_expiry` ON `trip_message` (`expires`);