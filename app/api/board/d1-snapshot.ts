import type {Action,Stored} from "../../domain/board.ts"
// One database statement binds permissions, conflicts, receipt and head to
// the same snapshot. Only post and join have this bounded dependency set.
// Keep rowid order for older duplicate links that use first-match semantics.
const SQL = `WITH
 target AS MATERIALIZED (
   SELECT json_extract(payload,'$.owner') AS owner,
          json_extract(payload,'$.guest') AS guest
   FROM community_records WHERE id='rides/'||?2
 ),
 actors AS (SELECT ?1 AS uid UNION SELECT owner FROM target),
 base AS MATERIALIZED (
   SELECT 'head' UNION ALL SELECT ?3
   UNION ALL SELECT 'users/'||uid FROM actors
   UNION ALL SELECT id FROM community_records WHERE id GLOB 'links/*'
     AND json_extract(payload,'$.user') IN (SELECT uid FROM actors UNION ALL SELECT guest FROM target)
   UNION ALL SELECT 'rides/'||?2
 ),
 candidates AS MATERIALIZED (
   SELECT * FROM base
   UNION ALL SELECT id FROM community_records WHERE id GLOB 'rides/*'
     AND json_extract(payload,'$.owner') IN actors
     AND ( ?2 IS NULL OR json_extract(payload,'$.status')='Confirmed' )
   UNION ALL SELECT id FROM community_records WHERE id GLOB 'rides/*'
     AND json_extract(payload,'$.guest') IN actors AND json_extract(payload,'$.status')='Confirmed'
   UNION ALL SELECT id FROM community_records WHERE id GLOB 'flags/*'
     AND json_extract(payload,'$.rideId')=?2
 ),
 required AS (
   SELECT * FROM candidates
   UNION ALL SELECT 'dir/'||json_extract(payload,'$.gid') FROM community_records
     WHERE id IN candidates AND id GLOB 'links/*'
   UNION ALL SELECT 'dir/'||json_extract(value,'$.parent') FROM community_records,
     json_each(community_records.payload,'$.groups')
     WHERE community_records.id='users/'||?1 AND type='object'
 )
SELECT id,payload FROM (
  SELECT id,payload FROM community_records WHERE id IN required OR
    (id GLOB 'trust/*' AND json_extract(payload,'$.kind') IN ('driver','block','suspension')
      AND json_extract(payload,'$.user') IN actors) ORDER BY rowid
)
UNION ALL SELECT '!sweep','1' WHERE EXISTS (
  SELECT 1 FROM community_records WHERE id GLOB 'rides/*'
    AND json_extract(payload,'$.status')='Pending'
    AND json_extract(payload,'$.pendingUntil') BETWEEN 0 AND ?4
    AND coalesce(json_extract(payload,'$.archived'),0)=0
    AND json_extract(payload,'$.date')||'T'||json_extract(payload,'$.time') > ?5
)`;

// A missing head means the full legacy migration must run. An expired
// pre-departure hold needs a full sweep including private notifications.
export async function commandRows(db:D1Database, userId:string, action:Action, receiptId?:string) {
  const time = Date.now();
  const minute = new Date(time+19800000).toISOString().slice(0,16);
  const ride = action.op === "join" && typeof action.id === "string" ? action.id : null;
  const {results} = await db.prepare(SQL).bind(userId,ride,receiptId??null,time,minute).all<Stored>();
  if (!results.some(row=>row.id==="head") || results.some(row=>row.id==="!sweep")) return null;
  return {results,time};
}
