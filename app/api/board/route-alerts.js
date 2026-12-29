// One opt-in, full-route watch per verified account. Retain a fingerprint
// and the requested pickup time, never a search history, GPS or stop labels.
import {departure,key} from "../../model.js"
import {privateBoard} from "../../private-board.js"
import {digest} from "./protocol.js"
import {readView} from "./repository.js"
import {flushPush} from "./push.js"

const windowMs=30*60000
const fingerprint=(gid,from,to)=>digest(["offer",gid,key(from),key(to)])
const verified="expires>?1 AND EXISTS(SELECT 1 FROM mobile_verification m WHERE m.account=route_watch.account AND m.verified_until>?1)"

async function visibleOffer(db,user,ride){
  const q={kind:"offer",gid:ride.p.gid,from:ride.start,to:ride.end,date:ride.date,time:ride.time}
  const board=await readView(db,user,false,false,q.gid)
  return privateBoard(board,q,true).rides.some(r=>r.id===ride.id&&!r.mine&&!r.joined&&r.available>0)
}

export async function routeAlert(db,user,input,now=Date.now()){
  if(input.op==="routeOff"){
    await db.prepare("DELETE FROM route_watch WHERE account=?").bind(user).run()
    return {active:false}
  }
  if(input.op==="routeOn"){
    const q=input.query
    if(q?.kind!=="offer"||![q.from,q.to,q.gid].every(x=>typeof x==="string"&&key(x)&&x.length<=50)||
      key(q.from)===key(q.to)||!/^\d{4}-\d\d-\d\d$/.test(q.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(q.time))return null
    const at=departure(q)
    if(!Number.isFinite(at)||at+windowMs<=now||at-windowMs>=now+86400000)return null
    const board=await readView(db,user,false,false,"")
    if(!board.memberships.some(m=>m.mine&&m.gid===q.gid&&m.status==="Confirmed")||
      !board.directory.some(g=>g.id===q.gid&&g.status==="Approved"))return null
    const result=await db.prepare(`INSERT OR REPLACE INTO route_watch(account,watch_route,watch_at,expires)
      SELECT account,?3,?4,min(verified_until,?1+86400000,?4+1800000) FROM mobile_verification
      WHERE account=?2 AND verified_until>max(?1,?4-1800000) RETURNING expires`)
      .bind(now,user,await fingerprint(q.gid,q.from,q.to),at).first()
    return result?{active:true,until:Math.min(at+windowMs,result.expires)}:null
  }
  const watch=await db.prepare(`SELECT watch_hit,watch_route,watch_at,expires FROM route_watch WHERE account=?2 AND ${verified}
    AND watch_at>?1-1800000`).bind(now,user).first()
  if(!watch)return {active:false}
  const until=Math.min(watch.expires,watch.watch_at+windowMs)
  if(!watch.watch_hit)return {active:true,until}
  const row=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind("rides/"+watch.watch_hit).first()
  const ride=row&&JSON.parse(row.payload)
  if(!ride||ride.kind!=="offer"||departure(ride)<=now||await fingerprint(ride.p.gid,ride.start,ride.end)!==watch.watch_route||
    !await visibleOffer(db,user,ride))return {active:false,gone:true}
  return {active:false,match:{gid:ride.p.gid,start:ride.start,end:ride.end,date:ride.date,time:ride.time}}
}

// Only new committed offers can trigger a signal. Recheck the ordinary
// passenger projection, then claim once even if foreground deliveries race.
export async function notifyRoutes(db,offers,push,now=Date.now()){
  let queued=0
  for(const ride of offers){
    if(ride.kind!=="offer"||ride.parentRide||departure(ride)<=now)continue
    const route=await fingerprint(ride.p.gid,ride.start,ride.end)
    const {results}=await db.prepare(`SELECT account,watch_at FROM route_watch WHERE ${verified}
      AND watch_route=?2 AND watch_hit IS NULL AND watch_at BETWEEN ?3 AND ?4 AND account!=?5
      ORDER BY watch_at LIMIT 10`).bind(now,route,departure(ride)-windowMs,departure(ride)+windowMs,ride.owner).all()
    for(const {account,watch_at} of results){
      if(!await visibleOffer(db,account,ride))continue
      const hit=await db.prepare(`UPDATE route_watch SET watch_hit=?2 WHERE ${verified}
        AND account=?3 AND watch_route=?4 AND watch_at=?5 AND watch_hit IS NULL RETURNING watch_hit`)
        .bind(now,ride.id,account,route,watch_at).first()
      if(hit&&push){
        const pending=await db.prepare(`UPDATE trip_push SET pending=?1,retry=0 WHERE account=?2 AND expires>?1
          AND EXISTS(SELECT 1 FROM route_watch WHERE account=?2 AND watch_hit=?3 AND expires>?1)`).bind(now,account,ride.id).run()
        queued+=pending.meta.changes
      }
    }
  }
  if(queued)await flushPush(db,push,now)
}
