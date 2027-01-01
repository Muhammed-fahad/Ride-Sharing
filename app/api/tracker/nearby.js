import {digest} from "../board/protocol.js"
import {readView} from "../board/repository.js"
import {privateBoard} from "../../private-board.js"
import {overlaps} from "../../model.js"
import {areaPoint,radii} from "../../nearby.js"
import {cleanupReady} from "../maps/cleanup.js"

// One revocable, read-only companion per driver. No coordinates in storage.
// A device receives only a new-match bit. Review requires a fresh browser search.
const prefix="receipt/nearby-"
const eligible=`EXISTS(SELECT 1 FROM mobile_verification WHERE account=?1 AND verified_until>?2)
  AND EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'trust/*'
   AND json_extract(payload,'$.kind')='driver' AND json_extract(payload,'$.user')=?1
   AND json_extract(payload,'$.vehicle')=?3 AND json_extract(payload,'$.status')='Approved'
   AND json_extract(payload,'$.expires')>?2)`
async function allowed(db,user,q,now){
  if(typeof q.gid!=="string"||!q.gid||q.gid.length>100||!radii.includes(q.radius)||!["Bike","Car"].includes(q.vehicle))return false
  return !!await db.prepare("SELECT 1 WHERE "+eligible).bind(user,now,q.vehicle).first()
}
function member(board,gid){
  return board.memberships.some(m=>m.mine&&m.gid===gid&&m.status==="Confirmed")&&
    board.directory.some(g=>g.id===gid&&g.status==="Approved")
}
export async function pairNearby(db,user,input,now=Date.now()){
  const id=prefix+await digest([user])
  if(input.op==="nearbyOff"){
    await db.prepare("DELETE FROM community_records WHERE id=?").bind(id).run()
    return {stopped:true}
  }
  if(input.op!=="nearbyPair"||!await allowed(db,user,input,now))return null
  const {gid,radius,vehicle}=input
  if(!member(await readView(db,user,false,false,gid),gid))return null
  const code="N"+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[n%32]).join("")
  const data={user,gid,radius,vehicle,session:await digest(["nearby",code]),until:now+120000}
  const row=await db.prepare("INSERT OR REPLACE INTO community_records(id,payload) SELECT ?4,?5 WHERE "+eligible+" RETURNING id")
    .bind(user,now,vehicle,id,JSON.stringify(data)).first()
  return row?{code}:null
}
export async function pollNearby(env,input,now=Date.now()){
  const db=env.DB,{op,code,token}=input
  const claim=op==="nearbyClaim"
  if(claim?!/^N[A-HJ-NP-Z2-9]{16}$/.test(code)||typeof code!=="string":
    !["nearbyStop","nearbyFix"].includes(op)||typeof token!=="string"||!/^n-[a-f0-9-]{36}$/.test(token))return null
  const session=await digest(["nearby",claim?code:token])
  const where="id GLOB 'receipt/nearby-*' AND json_extract(payload,'$.session')=?"
  if(op==="nearbyStop"||env.WAYFOLK_PASSIVE_PHONE!=="enabled"||env.WAYFOLK_PHONE_TRACKING!=="enabled"||!await cleanupReady(db,now)){
    await db.prepare("DELETE FROM community_records WHERE "+where).bind(session).run()
    return op==="nearbyStop"?{stopped:true}:null
  }
  const row=await db.prepare("SELECT id,payload FROM community_records WHERE "+where).bind(session).first()
  if(!row)return null
  const data=JSON.parse(row.payload)
  const {user,gid,vehicle,radius}=data
  if(data.until<=now||!await allowed(db,user,data,now))return null
  const replace=async()=>db.prepare("UPDATE community_records SET payload=?4 WHERE id=?5 AND payload=?6 AND "+eligible+" RETURNING id")
    .bind(user,now,vehicle,JSON.stringify(data),row.id,row.payload).first()
  if(claim){
    const next="n-"+crypto.randomUUID()
    Object.assign(data,{session:await digest(["nearby",next]),end:now+1800000,until:now+45000,last:0,seen:[]})
    return await replace()?{token:next}:null
  }
  const {sampled,point,accuracy}=input
  if(!Number.isSafeInteger(sampled)||sampled<now-15000||sampled>now+1000||sampled-data.last<10000||
    !Number.isFinite(accuracy)||accuracy<0||accuracy>250||!Array.isArray(point)||point.length!==2||
    !point.every(Number.isFinite)||Math.abs(point[0])>90||Math.abs(point[1])>180)return null
  const q={gid,vehicle,radius,mode:"nearby",kind:"request",area:areaPoint(point),fixAt:sampled}
  const board=await readView(db,user,false,false,gid)
  if(!member(board,gid))return null
  const {rides}=privateBoard(board,q,true)
  const busy=rides.filter(r=>(r.mine||r.joined)&&r.status==="Confirmed")
  const ids=await Promise.all(rides.filter(r=>r.nearby&&!busy.some(b=>overlaps(b,r))).map(r=>digest([session,r.id,r.revision])))
  const alert=ids.some(id=>!data.seen.includes(id))
  data.seen=ids
  data.last=sampled
  data.until=Math.min(sampled+45000,data.end)
  return await replace()?{expires:data.until,alert}:null
}
