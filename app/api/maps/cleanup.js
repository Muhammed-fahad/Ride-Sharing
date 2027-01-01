import {timedNotices} from "../board/timed.js"
import {drain} from "../events.js"

// One missed minute tick plus 30 seconds of scheduling jitter.
export async function cleanupReady(db,now=Date.now()){
  try{
    const completed=await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first("completed")
    return Number.isSafeInteger(completed)&&completed<=now&&now-completed<150000
  }catch{
    return false
  }
}

// Request-driven expiry is a fallback, never a scheduler health signal.
// One short-lived receipt bounds cleanup work across Worker instances.
// Recheck expiry at deletion, so a renewed row survives a delayed request.
export async function expireOnAccess(db,now=Date.now()){
  const claimed=await db.prepare(`INSERT INTO community_records(id,payload)
    VALUES('receipt/expiry-maintenance',json_object('until',?1+60000))
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload
    WHERE json_extract(payload,'$.until')<=?1 RETURNING id`).bind(now).first()
  if(!claimed)return false
  await db.batch([
    db.prepare("DELETE FROM community_records WHERE id GLOB 'receipt/match-*' AND json_extract(payload,'$.until')<=?").bind(now),
    db.prepare("UPDATE trip_push SET pending=0,retry=0 WHERE pending>0 AND pending<=?").bind(now-300000),
    db.prepare("DELETE FROM community_records WHERE id GLOB 'receipt/nearby-*' AND json_extract(payload,'$.until')<=?").bind(now),
    db.prepare("DELETE FROM trip_fix WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM trip_call WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM search_draft WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM trip_message WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM route_watch WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM trip_push WHERE expires<=?").bind(now),
    db.prepare(`DELETE FROM community_records WHERE id GLOB 'trust/*'
      AND json_extract(payload,'$.kind') IN ('contact','signal','share')
      AND json_extract(payload,'$.expires')<=?`).bind(now)
  ])
  // Process at most one leased batch locally. Never claim a scheduled tick.
  await Promise.all([drain(db,now),timedNotices(db,now)])
  return true
}
