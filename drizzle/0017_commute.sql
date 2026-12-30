CREATE TABLE `app_feedback` (
	`account` text PRIMARY KEY NOT NULL,
	`score` integer NOT NULL,
	`topic` text NOT NULL,
	`updated` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `favourite_route` (
	`id` text PRIMARY KEY NOT NULL,
	`account` text NOT NULL,
	`gid` text NOT NULL,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `route_owner` ON `favourite_route` (`account`,`gid`);