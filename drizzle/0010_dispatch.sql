CREATE TABLE `event_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`created` integer NOT NULL,
	`due` integer NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`lease` text
);
--> statement-breakpoint
CREATE INDEX `wf_event_due` ON `event_outbox` (`due`,`created`);--> statement-breakpoint
CREATE TABLE `event_totals` (
	`bucket` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL
);

--> statement-breakpoint
CREATE INDEX wf_nearby_lat ON community_records(
 json_extract(payload,'$.p.gid'),json_extract(payload,'$.pins[0][0]'))
 WHERE id GLOB 'rides/*' AND json_extract(payload,'$.limit')=0
 AND json_extract(payload,'$.kind')='request' AND json_extract(payload,'$.allowNearby')=1;
--> statement-breakpoint
CREATE TRIGGER wf_booking_created AFTER INSERT ON community_records
WHEN CASE WHEN NEW.id GLOB 'rides/*' THEN json_extract(NEW.payload,'$.status')='Pending' ELSE 0 END
BEGIN
 INSERT INTO event_outbox(id,kind,created,due) VALUES(lower(hex(randomblob(16))),'hold',unixepoch()*1000,0);
END;
--> statement-breakpoint
CREATE TRIGGER wf_booking_changed AFTER UPDATE OF payload ON community_records
WHEN CASE WHEN NEW.id GLOB 'rides/*' THEN
 json_extract(OLD.payload,'$.status') IS NOT json_extract(NEW.payload,'$.status') ELSE 0 END
BEGIN
 INSERT INTO event_outbox(id,kind,created,due) VALUES(lower(hex(randomblob(16))),
 CASE json_extract(NEW.payload,'$.status') WHEN 'Confirmed' THEN 'confirmed' WHEN 'Pending' THEN 'hold' ELSE 'released' END,
 unixepoch()*1000,0);
END;
--> statement-breakpoint
CREATE TRIGGER wf_ledger_change AFTER INSERT ON test_settlement_event
BEGIN
 INSERT INTO event_outbox(id,kind,created,due) VALUES(lower(hex(randomblob(16))),'ledger',unixepoch()*1000,0);
END;
--> statement-breakpoint
CREATE INDEX wf_payment_review ON test_settlement(state,updated);
