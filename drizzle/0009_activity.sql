CREATE INDEX wf_pending_owner ON community_records(json_extract(payload,'$.owner'))
WHERE id GLOB 'rides/*' AND json_extract(payload,'$.status')='Pending';
--> statement-breakpoint
CREATE INDEX wf_pending_guest ON community_records(json_extract(payload,'$.guest'))
WHERE id GLOB 'rides/*' AND json_extract(payload,'$.status')='Pending';
