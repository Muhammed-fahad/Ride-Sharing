import {readState,commitTimed} from "./d1-board.ts"
import {applyTimedNotice,departure} from "../../model.js"

// A receipt outlives dismissal and the entire recovery window. Select at most
// twelve events per tick. A concurrent board change invalidates the whole batch.
export async function timedNotices(db,now=Date.now()){
  const {results}=await db.prepare(`WITH trips AS (
    SELECT payload, json_extract(payload,'$.status') status,
      unixepoch(json_extract(payload,'$.date')||'T'||json_extract(payload,'$.time')||':00+05:30')*1000 start
    FROM community_records WHERE id GLOB 'rides/*' AND NOT coalesce(json_extract(payload,'$.archived'),0)
  ), due AS (
    SELECT payload,start,status,
      CASE WHEN status='Confirmed' THEN start-300000
           WHEN status='Pending' THEN min(start,coalesce(json_extract(payload,'$.pendingUntil'),start))
           ELSE start END at_ms,
      'receipt/timed-'||json_extract(payload,'$.id')||'/'||coalesce(status,'post')||'/'||
      CASE WHEN status='Pending' THEN coalesce(json_extract(payload,'$.revision'),0) ELSE start END receipt
    FROM trips WHERE (status='Pending' OR
      (status='Confirmed' AND coalesce(json_extract(payload,'$.arrivedAt'),json_extract(payload,'$.boardedAt'),
        json_extract(payload,'$.finishedAt'),json_extract(payload,'$.noShowAt')) IS NULL)
      OR (status IS NULL AND json_extract(payload,'$.parentRide') IS NULL
        AND coalesce(json_array_length(payload,'$.occupied'),0)=0))
  ) SELECT json_extract(payload,'$.id') id,payload,receipt,at_ms FROM due
    WHERE at_ms BETWEEN ?1-86400000 AND ?1 AND (status IS NOT 'Confirmed' OR start>?1)
    AND NOT EXISTS(SELECT 1 FROM community_records WHERE id=due.receipt)
    ORDER BY (status IS 'Confirmed') DESC,at_ms DESC LIMIT 12`).bind(now).all()
  if(!results.length)return 0
  const snapshot=await readState(db)
  if(!snapshot.original.has("head"))return 0
  // Another isolate may have committed between selection and reading the head.
  // From here the exact head guard protects us against all later writers.
  const prior=await db.prepare("SELECT id FROM community_records WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(results.map(row=>row.receipt))).all()
  const done=new Set(prior.results.map(row=>row.id))
  const recipients=new Set(),receipts=[]
  let cutoff=Infinity
  const rides=new Map(snapshot.state.rides.map(r=>[r.id,r]))
  for(const row of results){
    if(done.has(row.receipt))continue
    const ride=rides.get(row.id)
    if(!ride||snapshot.original.get('rides/'+row.id)!==row.payload)continue
    if(ride.status==="Confirmed")cutoff=Math.min(cutoff,departure(ride))
    const users=applyTimedNotice(snapshot.state,ride,now,row.at_ms)
    if(now-row.at_ms<300000)for(const id of users)recipients.add(id)
    receipts.push(row.receipt)
  }
  if(!receipts.length)return 0
  return await commitTimed(db,snapshot,receipts,[...recipients],Number.isFinite(cutoff)?cutoff:undefined)?receipts.length:0
}
