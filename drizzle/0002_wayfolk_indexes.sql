CREATE INDEX wf_ride_owner
ON community_records (json_extract(payload,'$.owner'))
WHERE id GLOB 'rides/*';
--> statement-breakpoint
CREATE INDEX wf_ride_guest
ON community_records (json_extract(payload,'$.guest'))
WHERE id GLOB 'rides/*';
--> statement-breakpoint
CREATE INDEX wf_pending_until
ON community_records (json_extract(payload,'$.pendingUntil'))
WHERE id GLOB 'rides/*' AND json_extract(payload,'$.status')='Pending';
--> statement-breakpoint
CREATE INDEX wf_receipt_until
ON community_records (json_extract(payload,'$.until'))
WHERE id GLOB 'receipt/*';
--> statement-breakpoint
CREATE INDEX wf_flag_ride
ON community_records (json_extract(payload,'$.rideId'))
WHERE id GLOB 'flags/*';
--> statement-breakpoint
CREATE INDEX wf_link_user
ON community_records (json_extract(payload,'$.user'))
WHERE id GLOB 'links/*';
--> statement-breakpoint
CREATE INDEX wf_private_group
ON community_records (json_extract(payload,'$.p.gid'))
WHERE id GLOB 'rides/*' AND json_extract(payload,'$.limit')=0;
--> statement-breakpoint
CREATE INDEX wf_shared_ride
ON community_records (id)
WHERE id GLOB 'rides/*' AND json_extract(payload,'$.limit') IS NOT 0;
