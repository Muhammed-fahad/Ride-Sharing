// Separate synthetic QA database only. No outbound requests.
import {pushConfig} from "../../app/api/board/push.js"
const fields={trip_fix:"ride",trip_call:"ride",trip_message:"id",search_draft:"account",route_watch:"account",trip_push:"account",event_outbox:"id"}
export async function fixtures(db,seed){
  const now=Date.now()
  if(seed){
    const statements=[]
    for(const [id,end] of [["phase-old",now-1000],["phase-live",now+86400000]]){
      statements.push(
        db.prepare("INSERT OR IGNORE INTO trip_fix(ride,session,driver,rider,sampled,expires) VALUES(?,'s','d','r',0,?)").bind(id,end),
        db.prepare("INSERT OR IGNORE INTO trip_call VALUES(?,'t','d','o',NULL,?)").bind(id,end),
        db.prepare("INSERT OR IGNORE INTO trip_message VALUES(?,'r','d','sample',0,?)").bind(id,end),
        db.prepare("INSERT OR IGNORE INTO search_draft VALUES(?,'g','{}',?)").bind(id,end),
        db.prepare("INSERT OR IGNORE INTO route_watch(account,watch_route,watch_at,expires) VALUES(?,'r',0,?)").bind(id,end),
        db.prepare("INSERT OR IGNORE INTO trip_push(account,endpoint,expires,pending) VALUES(?1,'https://fcm.googleapis.com/wp/synthetic-fixture-'||?1,?2,?3)").bind(id,end,now),
        db.prepare("INSERT OR IGNORE INTO event_outbox(id,kind,created,due,attempts) VALUES(?,'hold',?,0,5)").bind(id,end-604800000))
    }
    statements.push(db.prepare("INSERT OR IGNORE INTO mobile_verification(account,verified_until) VALUES('phase-live',?)").bind(now+86400000))
    await db.batch(statements)
  }
  const rows=await db.batch(Object.entries(fields).map(([table,key])=>db.prepare(
    `SELECT count(*) total,count(CASE WHEN ${key}='phase-live' THEN 1 END) valid FROM ${table} WHERE ${key} IN ('phase-old','phase-live')`)))
  const retry=await db.prepare("SELECT pending,retry FROM trip_push WHERE account='phase-live'").first()
  return {counts:rows.map(r=>r.results[0]),retry}
}
export async function synthetic(db){
  const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"])
  const config=pushConfig({WAYFOLK_PUSH_JWK:JSON.stringify(await crypto.subtle.exportKey("jwk",pair.privateKey)),WAYFOLK_PUSH_CONTACT:"mailto:ops@example.invalid"})
  config.transport=async endpoint=>{
    if(!endpoint.endsWith("synthetic-fixture-phase-live"))return new Response(null,{status:201})
    const first=await db.prepare("INSERT OR IGNORE INTO community_records VALUES('receipt/qa-provider','{}')").run()
    return new Response(null,{status:first.meta.changes?503:201})
  }
  return config
}
