CREATE TABLE `route_watch` (
	`account` text PRIMARY KEY NOT NULL,
	`watch_route` text NOT NULL,
	`watch_at` integer NOT NULL,
	`watch_hit` text,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `route_alerts` ON `route_watch` (`watch_route`,`watch_at`);--> statement-breakpoint
CREATE INDEX `route_expiry` ON `route_watch` (`expires`);