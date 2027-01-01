import {hasBackgroundLifetime} from "../background.js"
export interface PushConfig {key:JsonWebKey;subject:string;publicKey:string;transport?:typeof fetch}
interface PushEnv {WAYFOLK_PUSH_JWK?:string;WAYFOLK_PUSH_CONTACT?:string}
interface Preferences {categories:number;quietStart:number;quietEnd:number}
type Subscription={op:string;endpoint?:string}&Partial<Preferences>
interface Pending {account:string;endpoint:string;pending:number}
type Schedule=(deliver:()=>Promise<void>)=>Promise<void>
import {digest} from "./protocol.js"
// Payload-free Web Push. The browser always displays the same generic notice.
// Never send a rider, route, booking ID, timestamp or location in the message.
const utf8=new TextEncoder()
const b64=(bytes:Uint8Array|number[])=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
const decode=(s:string)=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0))
const encode=(obj:unknown)=>b64(utf8.encode(JSON.stringify(obj)))

export function pushConfig(env:PushEnv):PushConfig|null{
  if(!env.WAYFOLK_PUSH_JWK||!env.WAYFOLK_PUSH_CONTACT)return null
  try{
    const key=JSON.parse(env.WAYFOLK_PUSH_JWK),subject=env.WAYFOLK_PUSH_CONTACT
    if(key.kty!=="EC"||key.crv!=="P-256"||![key.x,key.y,key.d].every(v=>typeof v==="string"&&/^[\w-]{43}$/.test(v))||
      !/^https:\/\/[a-z0-9.-]+\/[a-z0-9_.\/-]+$/i.test(subject)&&!/^mailto:[^\s@]+@[^\s@]+$/.test(subject))return null
    return {key,subject,publicKey:b64([4,...decode(key.x),...decode(key.y)])}
  }catch{return null}
}

export function validEndpoint(endpoint:unknown):endpoint is string{
  if(typeof endpoint!=="string"||endpoint.length>850)return false
  return /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm|wp)\/|web\.push\.apple\.com\/|updates\.push\.services\.mozilla\.com\/wpush\/)[a-zA-Z0-9_:/=.~-]{16,}$/.test(endpoint)
}

// IST minutes, inclusive start, exclusive end. Equal endpoints disable quiet hours.
export function outsideQuietHours(clock:string){
  const minute="(("+clock+"/60000+330)%1440)"
  return `(quiet_start=quiet_end OR CASE WHEN quiet_start<quiet_end
    THEN ${minute}<quiet_start OR ${minute}>=quiet_end
    ELSE ${minute}>=quiet_end AND ${minute}<quiet_start END)`
}

export async function subscription(db:D1Database,user:string,{op,endpoint,categories,quietStart,quietEnd}:Subscription,now=Date.now()){
  if(op==="pushOff"){
    if(endpoint!==undefined){
      if(!validEndpoint(endpoint))return null
      await db.prepare("DELETE FROM trip_push WHERE account=? AND endpoint=?").bind(user,endpoint).run()
    }else await db.prepare("DELETE FROM trip_push WHERE account=?").bind(user).run()
    return {enabled:false}
  }
  if(!validEndpoint(endpoint))return null
  if(op==="pushOn"){
    await db.prepare(`INSERT OR REPLACE INTO trip_push(account,endpoint,expires,categories,quiet_start,quiet_end,pending,retry)
      SELECT ?1,?2,min(m.verified_until,?3+86400000),coalesce(p.categories,15),
        coalesce(p.quiet_start,0),coalesce(p.quiet_end,0),
        CASE WHEN p.endpoint=?2 THEN p.pending ELSE 0 END,
        CASE WHEN p.endpoint=?2 THEN p.retry ELSE 0 END
      FROM mobile_verification m LEFT JOIN trip_push p ON p.account=m.account AND p.expires>?3
      WHERE m.account=?1 AND m.verified_until>?3`).bind(user,endpoint,now).run()
  }
  if(op==="pushPreferences"){
    if(categories===undefined||quietStart===undefined||quietEnd===undefined||!Number.isInteger(categories)||categories<0||categories>15||
      ![quietStart,quietEnd].every(n=>Number.isInteger(n)&&n>=0&&n<1440))return null
    await db.prepare(`UPDATE trip_push SET categories=?,quiet_start=?,quiet_end=?,pending=0,retry=0
      WHERE account=? AND endpoint=? AND expires>?`).bind(categories,quietStart,quietEnd,user,endpoint,now).run()
  }
  const row=await db.prepare("SELECT expires,categories,quiet_start quietStart,quiet_end quietEnd FROM trip_push WHERE account=? AND endpoint=? AND expires>?").bind(user,endpoint,now).first<Preferences & {expires:number}>()
  if(!row)return {enabled:false}
  if(op==="pushStatus"){
    // Limit diagnostics to this device. Keep the existing one-minute throttle.
    const last=await db.prepare(`SELECT json_extract(payload,'$.state') state,
      json_extract(payload,'$.started') started FROM community_records
      WHERE id=?1 AND json_extract(payload,'$.device')=?2
      AND json_extract(payload,'$.until')>?3`)
      .bind("receipt/test-push-"+await digest([user]),await digest([endpoint]),now).first<{state:string;started:number}>()
    if(last)return {enabled:true,...row,test:{state:last.state==="queued"&&now>=last.started+60000?"unknown":last.state,started:last.started}}
  }
  return {enabled:true,...row}
}

async function send(endpoint:string,config:PushConfig,now:number,request:typeof fetch,testing=false){
  if(!validEndpoint(endpoint))return {status:410,until:0}
  const {key,subject,publicKey}=config
  const jwt=encode({typ:"JWT",alg:"ES256"})+"."+encode({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+300,sub:subject})
  const signing=await crypto.subtle.importKey("jwk",key,{name:"ECDSA",namedCurve:"P-256"},false,["sign"])
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},signing,utf8.encode(jwt))
  const response=await request(endpoint,{method:"POST",body:new Uint8Array(0),redirect:"error",signal:AbortSignal.timeout(3000),
    headers:{TTL:"120",Urgency:"high",Topic:testing?"wayfolk-test":"wayfolk-trip",Authorization:"vapid t="+jwt+"."+b64(new Uint8Array(signature))+", k="+publicKey}})
  const raw=response.headers?.get("Retry-After")?.trim()
  const until=raw?(/^\d+$/.test(raw)?now+Number(raw)*1000:Date.parse(raw)):0
  return {status:response.status,until:Number.isNaN(until)?0:Math.min(now+300000,until)}
}

type RetryRuntime={pause:(ms:number)=>Promise<void>;clock:()=>number}
const runtime:RetryRuntime={pause:ms=>new Promise(resolve=>setTimeout(resolve,ms)),clock:Date.now}

// Each claim survives a terminated worker. Network calls are outside the
// transaction. Settle only this version of the device's pending notification.
export async function flushPush(db:D1Database,config:PushConfig|null|undefined,now=Date.now(),request=config?.transport??fetch,
  timer:RetryRuntime|null=hasBackgroundLifetime()?runtime:null){
  if(!config)return
  let quick=false, failures=0
  for(let page=0;page<3;page++){
    const at=timer?Math.max(now,timer.clock()):now
    const lease=at+60000
    const {results}=await db.prepare(`UPDATE trip_push SET retry=?2
      WHERE account IN (SELECT p.account FROM trip_push p JOIN mobile_verification m ON m.account=p.account
      WHERE p.expires>?1 AND m.verified_until>?1 AND p.pending>0 AND p.pending>?1-300000 AND p.retry<=?3
      AND ${outsideQuietHours("?1")} AND ${outsideQuietHours("p.pending")}
      ORDER BY p.retry,p.pending,p.account LIMIT 6) RETURNING account,endpoint,pending`).bind(at,lease,now).all<Pending>()
    const updates=await Promise.all(results.map(async row=>{
      const args=[row.account,row.endpoint,row.pending,lease]
      const guard=" WHERE account=? AND endpoint=? AND pending=? AND retry=?"
      let result
      try{result=await send(row.endpoint,config,at,request)}catch{failures++;return}
      const {status,until}=result
      if(status===404||status===410)return db.prepare("DELETE FROM trip_push"+guard).bind(...args)
      if(status>=200&&status<300)return db.prepare("UPDATE trip_push SET pending=0,retry=0"+guard).bind(...args)
      failures++
      // Honor provider backoff. For explicit temporary failures allow a single
      // short retry during waitUntil. Ambiguous timeouts keep the full lease.
      if(until>lease)return db.prepare("UPDATE trip_push SET retry=?"+guard).bind(until,...args)
      if(timer&&status>=500&&status<600&&until<=at){
        quick=true
        return db.prepare("UPDATE trip_push SET retry=?"+guard).bind(timer.clock()+4000,...args)
      }
    }))
    const statements=updates.filter((s):s is D1PreparedStatement=>!!s)
    if(statements.length)await db.batch(statements)
    if(results.length<6)break
  }
  if(failures)console.warn(JSON.stringify({event:"wayfolk.delivery",signal:"provider_deferred",count:failures}))
  if(quick&&timer){
    await timer.pause(4000)
    await flushPush(db,config,timer.clock(),request,null)
  }
}

// Only test the requesting account's current, verified subscription. Never
// accept a destination from the request without checking the stored endpoint.
export async function testPush(db:D1Database,user:string,endpoint:string,config:PushConfig|null,now=Date.now(),schedule?:Schedule,
  pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)),clock=Date.now){
  if(!config||!validEndpoint(endpoint))return null
  const row=await db.prepare(`SELECT p.endpoint FROM trip_push p JOIN mobile_verification m ON m.account=p.account
    WHERE p.account=?1 AND p.endpoint=?2 AND p.expires>?3 AND m.verified_until>?3`).bind(user,endpoint,now).first<{endpoint:string}>()
  if(!row)return {state:"expired"}
  const id="receipt/test-push-"+await digest([user])
  const claim=await db.prepare(`INSERT INTO community_records(id,payload) VALUES(?1,json_object('until',?2+CASE WHEN ?3 IS NULL THEN 60000 ELSE 600000 END,'started',?2,'device',?3,'state','queued'))
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload WHERE coalesce(json_extract(payload,'$.started')+60000,json_extract(payload,'$.until'))<=?2
    RETURNING id`).bind(id,now,schedule?await digest([endpoint]):null).first()
  if(!claim)return {state:"wait"}
  if(schedule){
    // The POST returns before the phone closes. Recheck both the device and
    // verification at send time so a revoked subscription cannot be probed.
    await schedule(async()=>{
      await pause(15000)
      const at=clock()
      if(at<now+15000||at>=now+60000)return
      const current=await db.prepare(`SELECT 1 FROM trip_push p JOIN mobile_verification m ON m.account=p.account
        WHERE p.account=?1 AND p.endpoint=?2 AND p.expires>?3 AND m.verified_until>?3`).bind(user,endpoint,at).first()
      if(!current)return
      const {state}=await deliverTest(db,user,endpoint,config,at)
      // A late provider reply must never overwrite the next attempt.
      await db.prepare(`UPDATE community_records SET payload=json_set(payload,'$.state',?1)
        WHERE id=?2 AND json_extract(payload,'$.started')=?3`).bind(state,id,now).run()
    })
    return {state:"scheduled"}
  }
  return deliverTest(db,user,endpoint,config,now)
}

async function deliverTest(db:D1Database,user:string,endpoint:string,config:PushConfig,now:number){
  try{
    const {status}=await send(endpoint,config,now,config.transport??fetch,true)
    if(status===404||status===410){
      await db.prepare("DELETE FROM trip_push WHERE account=? AND endpoint=?").bind(user,endpoint).run()
      return {state:"expired"}
    }
    if(status>=200&&status<300)return {state:"accepted"}
  }catch{}
  return {state:"failed"}
}
