CREATE INDEX wf_link_projection ON community_records (
  id, json_extract(payload,'$.user'), json_extract(payload,'$.gid'),
  json_object('user',json_extract(payload,'$.user'),'gid',json_extract(payload,'$.gid'),
                     'status',json_extract(payload,'$.status'))
) WHERE id GLOB 'links/*';
--> statement-breakpoint
CREATE INDEX wf_trust_projection ON community_records (
  id, json_extract(payload,'$.kind'), json_extract(payload,'$.user'),
  json_extract(payload,'$.target'), json_extract(payload,'$.rideId')
) WHERE id GLOB 'trust/*';
