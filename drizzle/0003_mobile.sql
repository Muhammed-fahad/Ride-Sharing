CREATE TABLE `mobile_verification` (
	`account` text PRIMARY KEY NOT NULL,
	`challenge` text,
	`phone_hash` text,
	`expires` integer DEFAULT 0 NOT NULL,
	`next_send` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`verified_until` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mobile_phone_cooldown` ON `mobile_verification` (`phone_hash`,`next_send`);