ALTER TABLE `mobile_verification` ADD `linked_hash` text;--> statement-breakpoint
ALTER TABLE `mobile_verification` ADD `sessions` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `mobile_verification` ADD `send_window` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `mobile_verification` ADD `send_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE mobile_verification SET linked_hash=CASE WHEN verified_until>0 AND challenge IS NULL THEN phone_hash END, verified_until=0, challenge=NULL, expires=0;
