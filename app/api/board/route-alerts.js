// One opt-in, route watch per verified account. Retain a fingerprint
// and the requested pickup time, never a search history, GPS or stop labels.
import {soon} from "../../schedule.js"
import {seatsLeft} from "../../capacity.js"
import {departure,key,stops} from "../../model.js"
import {privateBoard} from "../../private-board.js"
import {digest} from "./protocol.js"
import {readView} from "./repository.js"
import {flushPush} from "./push.js"

const windowMs=30*60000
const fingerprint=(gid,from,to)=>digest(["offer",gid,key(from),key(to)])
const verified="expires>?1 AND EXISTS(SELECT 1 FROM mobile_verification m WHERE m.account=route_watch.account AND m.verified_until>?1)"

// At most four stops, hence at most six ordered segments. Never guess an
// intermediate pickup time or expose the rest of the driver's route.
async function legs(ride){
  const names=stops(ride),start=departure(ride)
  const offsets=[0,...(ride.via?[ride.viaMinutes]:[]),...(ride.via2?[ride.via2Minutes]:[]),ride.durationMinutes??60]
  const rows=[]
  for(let i=0;i<names.length-1;i++)for(let j=i+1;j<names.length;j++){
    if(!Number.isInteger(offsets[i])||!Number.isInteger(offsets[j])||!seatsLeft(ride,i,j))continue
    const at=start+offsets[i]*60000
    rows.push({start:names[i],end:names[j],at,...soon(at,0),hash:await fingerprint(ride.p.gid,names[i],names[j])})
  }
  return rows
}

async function visibleOffer(db,user,ride,leg){
  const q={kind:"offer",gid:ride.p.gid,from:leg.start,to:leg.end,date:leg.date,time:leg.time}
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
  const leg=ride?.kind==="offer"&&departure(ride)>now&&(await legs(ride)).find(x=>x.hash===watch.watch_route&&Math.abs(x.at-watch.watch_at)<=windowMs)
  if(!leg||!await visibleOffer(db,user,ride,leg))return {active:false,gone:true}
  return {active:false,match:{gid:ride.p.gid,start:leg.start,end:leg.end,date:leg.date,time:leg.time}}
}

// Claim all eligible watches in one write per new offer. Match the exact
// committed offer so concurrent edits cannot trigger a stale notification.
// Status still checks the full passenger projection before returning details.
export async function notifyRoutes(db,offers,push,now=Date.now()){
  let queued=0
  for(const ride of offers){
    const at=departure(ride)
    if(ride.kind!=="offer"||ride.parentRide||ride.archived||ride.guest||ride.status||at<=now)continue
    const segments=(await legs(ride)).map(({hash,at})=>[hash,at])
    if(!segments.length)continue
    const {results}=await db.prepare(`WITH members AS (
        SELECT json_extract(payload,'$.user') member FROM community_records WHERE id GLOB 'links/*'
        AND json_extract(payload,'$.gid')=?6 AND json_extract(payload,'$.status')='Confirmed'
      ), blocks AS (
        SELECT json_extract(payload,'$.user') u,json_extract(payload,'$.target') v
        FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind')='block'
      )
      UPDATE route_watch SET watch_hit=?4 WHERE ${verified}
      AND watch_hit IS NULL AND watch_at>=?3-1800000
      AND watch_route IN (SELECT json_extract(value,'$[0]') FROM json_each(?2))
      AND EXISTS(SELECT 1 FROM json_each(?2) WHERE json_extract(value,'$[0]')=watch_route
        AND abs(watch_at-json_extract(value,'$[1]'))<=1800000)
      AND account!=?5 AND account IN (SELECT member FROM members) AND ?5 IN (SELECT member FROM members)
      AND EXISTS(SELECT 1 FROM community_records WHERE id='rides/'||?4 AND payload=?7)
      AND EXISTS(SELECT 1 FROM community_records WHERE id='dir/'||?6 AND json_extract(payload,'$.status')='Approved')
      AND EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'trust/*'
        AND json_extract(payload,'$.kind')='driver' AND json_extract(payload,'$.user')=?5
        AND json_extract(payload,'$.vehicle')=?8 AND json_extract(payload,'$.status')='Approved'
        AND json_extract(payload,'$.expires')>?9)
      AND account NOT IN (SELECT v FROM blocks WHERE u=?5 UNION SELECT u FROM blocks WHERE v=?5)
      AND account NOT IN (SELECT json_extract(payload,'$.guest') FROM community_records
        WHERE id GLOB 'rides/*' AND json_extract(payload,'$.parentRide')=?4
        AND json_extract(payload,'$.status') IN ('Pending','Confirmed') AND NOT coalesce(json_extract(payload,'$.archived'),0))
      RETURNING account`).bind(now,JSON.stringify(segments),at,ride.id,ride.owner,ride.p.gid,JSON.stringify(ride),
        ride.vehicle,at+(ride.durationMinutes??60)*60000).all()
    if(push&&results.length){
      const pending=await db.prepare(`UPDATE trip_push SET pending=?1,retry=0 WHERE (categories & 2)!=0 AND expires>?1
        AND account IN (SELECT value FROM json_each(?2))
        AND account IN (SELECT account FROM route_watch WHERE watch_hit=?3 AND expires>?1)`)
        .bind(now,JSON.stringify(results.map(r=>r.account)),ride.id).run()
      queued+=pending.meta.changes
    }
  }
  if(queued)await flushPush(db,push,now)
}
