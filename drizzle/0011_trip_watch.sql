-- Shared active-trip projection. SQLite refreshes and evicts entries in the
-- booking transaction. No location, phone or serialized trip in the index.
CREATE INDEX wf_trip_watch ON community_records(
 id,json_extract(payload,'$.p.gid'),json_extract(payload,'$.owner'),json_extract(payload,'$.guest'),
 json_extract(payload,'$.revision'),json_extract(payload,'$.status'))
 WHERE id GLOB 'rides/*'
 AND json_extract(payload,'$.status') IN ('Pending','Confirmed')
 AND NOT coalesce(json_extract(payload,'$.archived'),0)
 AND json_extract(payload,'$.finishedAt') IS NULL;
