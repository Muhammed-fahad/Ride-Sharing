import {pendingMatches,currentJob,acknowledge} from "./match-jobs.js"
import {deliverMatches} from "../../domain/delivery.ts"
// One opt-in, route watch per verified account. Retain a fingerprint
// and the requested pickup time, never a search history, GPS or stop labels.
import {soon} from "../../schedule.js"
import {seatsLeft} from "../../capacity.js"
import {departure,key,stops} from "../../model.js"
import {privateBoard,segment} from "../../private-board.js"
import {digest} from "./protocol.js"
import {readView} from "./repository.js"
import {flushPush} from "./push.js"

const windowMs=30*60000
const fingerprint=(kind,gid,from,to)=>digest([kind,gid,key(from),key(to)])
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
    rows.push({start:names[i],end:names[j],at,...soon(at,0),hash:await fingerprint(ride.kind,ride.p.gid,names[i],names[j])})
  }
  return rows
}

async function visiblePost(db,user,ride,leg){
  const q={kind:ride.kind,gid:ride.p.gid,from:leg.start,to:leg.end,date:leg.date,time:leg.time}
  const board=await readView(db,user,false,false,q.gid)
  return privateBoard(board,q,true).rides.some(r=>r.id===ride.id&&!r.mine&&!r.joined&&(ride.kind==="request"||r.available>0))
}

export async function routeAlert(db,user,input,now=Date.now()){
  if(input.op==="routeOff"){
    await db.prepare("DELETE FROM route_watch WHERE account=?").bind(user).run()
    return {active:false}
  }
  if(input.op==="routeOn"){
    const q=input.query
    if(!["offer","request"].includes(q?.kind)||![q.from,q.to,q.gid].every(x=>typeof x==="string"&&key(x)&&x.length<=50)||
      key(q.from)===key(q.to)||!/^\d{4}-\d\d-\d\d$/.test(q.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(q.time))return null
    const at=departure(q)
    if(!Number.isFinite(at)||at+windowMs<=now||at-windowMs>=now+86400000)return null
    const board=await readView(db,user,false,false,"")
    if(!board.memberships.some(m=>m.mine&&m.gid===q.gid&&m.status==="Confirmed")||
      !board.directory.some(g=>g.id===q.gid&&g.status==="Approved"))return null
    const result=await db.prepare(`INSERT OR REPLACE INTO route_watch(account,watch_route,watch_at,expires)
      SELECT account,?3,?4,min(verified_until,?1+86400000,?4+1800000) FROM mobile_verification
      WHERE account=?2 AND verified_until>max(?1,?4-1800000) RETURNING expires`)
      .bind(now,user,await fingerprint(q.kind,q.gid,q.from,q.to),at).first()
    return result?{active:true,until:Math.min(at+windowMs,result.expires)}:null
  }
  const watch=await db.prepare(`SELECT watch_hit,watch_route,watch_at,expires FROM route_watch WHERE account=?2 AND ${verified}
    AND watch_at>?1-1800000`).bind(now,user).first()
  if(!watch)return {active:false}
  const until=Math.min(watch.expires,watch.watch_at+windowMs)
  if(!watch.watch_hit)return {active:true,until}
  const row=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind("rides/"+watch.watch_hit).first()
  const ride=row&&JSON.parse(row.payload)
  const leg=["offer","request"].includes(ride?.kind)&&departure(ride)>now&&(await legs(ride)).find(x=>x.hash===watch.watch_route&&Math.abs(x.at-watch.watch_at)<=windowMs)
  if(!leg||!await visiblePost(db,user,ride,leg))return {active:false,gone:true}
  return {active:false,match:{...(ride.kind==="request"?{kind:"request"}:{}),gid:ride.p.gid,start:leg.start,end:leg.end,date:leg.date,time:leg.time}}
}

// Use the same viewer-scoped board, reviewed drivers, capacity and scheduled
// leg checks as search. Never send the counterpart's identity or private point.
function* pairs(board,only,now){
  const responded=new Set(board.rides.filter(r=>r.joined&&!r.past&&r.parentRide).map(r=>r.parentRide))
  const groups=new Set(board.memberships.filter(m=>m.mine&&m.status==="Confirmed").map(m=>m.gid))
  const approved=new Set(board.directory.filter(g=>g.status==="Approved").map(g=>g.id))
  const open=board.rides.filter(r=>!r.parentRide&&!r.joined&&!r.status&&!r.past&&!r.archived&&
    !responded.has(r.id)&&groups.has(r.p.gid)&&approved.has(r.p.gid)&&departure(r)>now&&
    (r.kind==="request"||r.kind==="offer"&&r.reviewed))
  for(const mine of open){
    if(!mine.mine||only&&mine.id!==only)continue
    for(const other of open){
      if(other.mine||mine.kind===other.kind||mine.p.gid!==other.p.gid)continue
      const [offer,request]=mine.kind==="offer"?[mine,other]:[other,mine]
      if(request.vehicle!=="Either"&&request.vehicle!==offer.vehicle)continue
      if(!seatsLeft(request,0,1))continue
      const leg=segment(offer,{kind:"offer",gid:request.p.gid,from:request.start,to:request.end,date:request.date,time:request.time})
      if(leg)yield {mine,other,trip:other.kind==="offer"?leg:request}
    }
  }
}

export async function postMatches(db,user,now=Date.now()){
  const board=await readView(db,user,false,false)
  const matches=[],seen=new Set()
  for(const {mine,other,trip} of pairs(board,null,now)){
    if(seen.has(other.id))continue
    seen.add(other.id)
    matches.push({id:other.id,post:mine.id,kind:other.kind,gid:mine.p.gid,
      start:trip.start,end:trip.end,date:trip.date,time:trip.time})
    if(matches.length===20)break
  }
  return {matches}
}


export async function notifyRoutes(db,posts,push,now=Date.now(),deferred=()=>console.warn("Wayfolk match job deferred")){
  return deliverMatches({
    pending:()=>pendingMatches(db,posts,now),
    async commit(job){
      // An unrelated board write can invalidate the snapshot between matching
      // and commit. Re-read the still-pending job once, never reuse recipients.
      for(let attempt=0;attempt<2;attempt++){
        const ride=job.ride&&JSON.parse(job.ride)
        const at=ride&&departure(ride)
        const active=ride&&["offer","request"].includes(ride.kind)&&!ride.parentRide&&
          !ride.archived&&!ride.guest&&!ride.status&&at>now
        const segments=active?(await legs(ride)).map(({hash,at})=>[hash,at]):[]
        if(!segments.length){
          if((await acknowledge(db,job).run()).meta.changes)return 0
        }else{
          const changed=await commitMatches(db,job,ride,segments,at,push,now)
          if(changed!==null)return changed
        }
        if(attempt===0){
          const [fresh]=await pendingMatches(db,[{id:job.id.slice("receipt/match-".length)}],now)
          if(!fresh)return 0
          job=fresh
        }
      }
      return 0
    }
  },{flush:()=>flushPush(db,push,now)},deferred)
}

async function commitMatches(db,job,ride,segments,at,push,now){
    const hit=db.prepare(`WITH members AS (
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
      AND (?10='request' OR EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'trust/*'
        AND json_extract(payload,'$.kind')='driver' AND json_extract(payload,'$.user')=?5
        AND json_extract(payload,'$.vehicle')=?8 AND json_extract(payload,'$.status')='Approved'
        AND json_extract(payload,'$.expires')>?9))
      AND account NOT IN (SELECT v FROM blocks WHERE u=?5 UNION SELECT u FROM blocks WHERE v=?5)
      AND account NOT IN (SELECT json_extract(payload,'$.guest') FROM community_records
        WHERE id GLOB 'rides/*' AND json_extract(payload,'$.parentRide')=?4
        AND json_extract(payload,'$.status') IN ('Pending','Confirmed') AND NOT coalesce(json_extract(payload,'$.archived'),0))
      AND ${currentJob("?11")}`).bind(now,JSON.stringify(segments),at,ride.id,ride.owner,ride.p.gid,JSON.stringify(ride),
        ride.vehicle,at+(ride.durationMinutes??60)*60000,ride.kind,job.id,job.head)
    const writes=[hit]
    if(push){
      const board=await readView(db,ride.owner,false,false,ride.p.gid)
      const ids=Array.from(pairs(board,ride.id,now),({other})=>"rides/"+other.id)
      writes.push(db.prepare(`UPDATE trip_push SET pending=?1,retry=0
        WHERE (categories & 2)!=0 AND expires>?1 AND account!=?2
        AND EXISTS(SELECT 1 FROM community_records WHERE id='rides/'||?3 AND payload=?4)
        AND EXISTS(SELECT 1 FROM community_records WHERE id='dir/'||?6 AND json_extract(payload,'$.status')='Approved')
        AND 2=(SELECT count(DISTINCT json_extract(payload,'$.user')) FROM community_records
          WHERE id GLOB 'links/*' AND json_extract(payload,'$.user') IN (account,?2)
          AND json_extract(payload,'$.gid')=?6 AND json_extract(payload,'$.status')='Confirmed')
        AND NOT EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind')='block'
          AND ((json_extract(payload,'$.user')=?2 AND json_extract(payload,'$.target')=account)
            OR (json_extract(payload,'$.target')=?2 AND json_extract(payload,'$.user')=account)))
        AND (account IN (SELECT account FROM route_watch WHERE watch_hit=?3 AND expires>?1)
          OR account IN (SELECT json_extract(payload,'$.owner') FROM community_records
            WHERE id IN (SELECT value FROM json_each(?5)) AND NOT coalesce(json_extract(payload,'$.archived'),0)
            AND json_extract(payload,'$.status') IS NULL))
        AND ${currentJob("?7")}`)
        .bind(now,ride.owner,ride.id,JSON.stringify(ride),JSON.stringify(ids),ride.p.gid,job.id,job.head))
    }
    writes.push(acknowledge(db,job))
    const results=await db.batch(writes)
    if(!results.at(-1).meta.changes)return null
    return push?results[1].meta.changes:0
}

// A verified client's existing match refresh can recover a lost post callback.
// Avoid writing a throttle record on empty polls. The short lease only limits
// scans. Per-job guards still protect delivery if a lease expires mid-batch.
export async function recoverMatches(db,push,now=Date.now()){
  const claimed=await db.prepare(`INSERT INTO community_records(id,payload)
    SELECT 'receipt/recover-matches',json_object('until',?1+15000)
    WHERE EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'receipt/match-*'
      AND json_extract(payload,'$.until')>?1)
      OR (?2=1 AND EXISTS(SELECT 1 FROM trip_push
        WHERE pending>?1-300000 AND retry<=?1 AND expires>?1))
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload
    WHERE json_extract(payload,'$.until')<=?1 RETURNING id`).bind(now,push?1:0).first()
  if(!claimed)return 0
  let queued=0
  try{
    queued=await notifyRoutes(db,null,push,now)
    return queued
  }finally{
    // Previously queued device alerts are independent of the matching scan.
    if(!queued&&push)await flushPush(db,push,now)
  }
}
