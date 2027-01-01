CREATE INDEX wf_direct_window ON community_records (
  json_extract(payload,'$.p.gid'), json_extract(payload,'$.kind'),
  json_extract(payload,'$.date'), json_extract(payload,'$.time')
) WHERE id GLOB 'rides/*' AND json_extract(payload,'$.limit')=0
  AND json_extract(payload,'$.via') IS NULL AND json_extract(payload,'$.via2') IS NULL
      AND coalesce(json_extract(payload,'$.time') GLOB '[0-2][0-9]:[0-5][0-9]'
        AND json_extract(payload,'$.time')<'24:00'
        AND date(json_extract(payload,'$.date')||'T00:00','+0 days')=json_extract(payload,'$.date'),0);
--> statement-breakpoint
CREATE INDEX wf_via_group ON community_records (json_extract(payload,'$.p.gid'))
WHERE id GLOB 'rides/*' AND json_extract(payload,'$.limit')=0
  AND NOT (json_extract(payload,'$.via') IS NULL AND json_extract(payload,'$.via2') IS NULL
      AND coalesce(json_extract(payload,'$.time') GLOB '[0-2][0-9]:[0-5][0-9]'
        AND json_extract(payload,'$.time')<'24:00'
        AND date(json_extract(payload,'$.date')||'T00:00','+0 days')=json_extract(payload,'$.date'),0));
