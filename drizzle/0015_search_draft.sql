CREATE TABLE `search_draft` (
	`account` text PRIMARY KEY NOT NULL,
	`gid` text NOT NULL,
	`data` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `draft_expiry` ON `search_draft` (`expires`);