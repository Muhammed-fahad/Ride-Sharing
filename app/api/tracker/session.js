import {access,position} from "../maps/position.js"
import {cleanupReady} from "../maps/cleanup.js"

async function handle(prefix,value){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))
  return prefix+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("")
}

export async function manageDevice(db,user,{id,op,routeConsent},now=Date.now()){
  if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id))return null
  if(op==="disconnect"){
    await db.prepare("DELETE FROM trip_fix WHERE driver=? AND ride=? AND (session LIKE 'phone:%' OR session LIKE 'pair:%')").bind(user,id).run()
    return {connected:false}
  }
  if(op==="deviceStatus"){
    const row=await db.prepare(access+`SELECT f.session,f.sampled,f.expires FROM trip_fix f JOIN allowed a
      ON f.driver=a.driver AND f.rider=a.rider WHERE f.ride=?1 AND f.driver=?2 AND f.expires>?3`).bind(id,user,now).first()
    const connected=!!row?.session.startsWith("phone:")
    return {connected,pairing:!!row?.session.startsWith("pair:"),
      ...(connected?{fresh:row.sampled>0,remaining:row.expires-now}:{})}
  }
  if(op!=="pair")return null
  const code=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>"ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x%32]).join("")
  const session=await handle("pair:",code)
  const result=await position(db,user,{op:"begin",id,routeConsent},now,session)
  return result?{code}:null
}

// A device can only replace its pairing code once, submit a fix or revoke
// itself. It cannot read any location, identity, booking or other board data.
export async function submitDevice(env,input,now=Date.now()){
  const db=env.DB,op=input?.op
  if(!["claim","fix","stop"].includes(op))return null
  const claim=op==="claim",secret=claim?input.code:input.token
  if(typeof secret!=="string"||!(claim?/^[A-HJ-NP-Z2-9]{16}$/:/^[a-f0-9-]{36}$/).test(secret))return null
  const session=await handle(claim?"pair:":"phone:",secret)
  if(op==="stop"){
    await db.prepare("DELETE FROM trip_fix WHERE session=?").bind(session).run()
    return {stopped:true}
  }
  if(env.WAYFOLK_PHONE_TRACKING!=="enabled"||env.WAYFOLK_TRIP_SHARING!=="enabled")return null
  if(!await cleanupReady(db,now)){
    // A paused maintenance worker invalidates this device. A fresh heartbeat
    // must never silently resume the interrupted location session.
    await db.prepare("DELETE FROM trip_fix WHERE session=?").bind(session).run()
    return null
  }
  const row=await db.prepare("SELECT ride,driver FROM trip_fix WHERE session=? AND expires>?").bind(session,now).first()
  if(!row)return null
  if(claim){
    const token=crypto.randomUUID()
    const result=await position(db,row.driver,{id:row.ride,op:"claim",session},now,await handle("phone:",token))
    return result?{token}:null
  }
  if(!Number.isFinite(input.accuracy)||input.accuracy<0||input.accuracy>250)return null
  return position(db,row.driver,{op:"fix",id:row.ride,session,point:input.point,sampled:input.sampled},now)
}
