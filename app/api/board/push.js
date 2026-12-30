import {digest} from "./protocol.js"
// Payload-free Web Push. The browser always displays the same generic notice.
// Never send a rider, route, booking ID, timestamp or location in the message.
const utf8=new TextEncoder()
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
const decode=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0))
const encode=obj=>b64(utf8.encode(JSON.stringify(obj)))

export function pushConfig(env){
  try{
    const key=JSON.parse(env.WAYFOLK_PUSH_JWK),subject=env.WAYFOLK_PUSH_CONTACT
    if(key.kty!=="EC"||key.crv!=="P-256"||![key.x,key.y,key.d].every(v=>typeof v==="string"&&/^[\w-]{43}$/.test(v))||
      !/^https:\/\/[a-z0-9.-]+\/[a-z0-9_.\/-]+$/i.test(subject)&&!/^mailto:[^\s@]+@[^\s@]+$/.test(subject))return null
    return {key,subject,publicKey:b64([4,...decode(key.x),...decode(key.y)])}
  }catch{return null}
}

export function validEndpoint(endpoint){
  if(typeof endpoint!=="string"||endpoint.length>850)return false
  return /^https:\/\/(?:fcm\.googleapis\.com\/(?:fcm|wp)\/|web\.push\.apple\.com\/|updates\.push\.services\.mozilla\.com\/wpush\/)[a-zA-Z0-9_:/=.~-]{16,}$/.test(endpoint)
}

// IST minutes, inclusive start, exclusive end. Equal endpoints disable quiet hours.
export function outsideQuietHours(clock){
  const minute="(("+clock+"/60000+330)%1440)"
  return `(quiet_start=quiet_end OR CASE WHEN quiet_start<quiet_end
    THEN ${minute}<quiet_start OR ${minute}>=quiet_end
    ELSE ${minute}>=quiet_end AND ${minute}<quiet_start END)`
}

export async function subscription(db,user,{op,endpoint,categories,quietStart,quietEnd},now=Date.now()){
  if(op==="pushOff"){
    await db.prepare("DELETE FROM trip_push WHERE account=?").bind(user).run()
    return {enabled:false}
  }
  if(!validEndpoint(endpoint))return null
  if(op==="pushOn"){
    await db.prepare(`INSERT OR REPLACE INTO trip_push(account,endpoint,expires)
      SELECT ?1,?2,min(verified_until,?3+86400000) FROM mobile_verification
      WHERE account=?1 AND verified_until>?3`).bind(user,endpoint,now).run()
  }
  if(op==="pushPreferences"){
    if(!Number.isInteger(categories)||categories<0||categories>15||
      ![quietStart,quietEnd].every(n=>Number.isInteger(n)&&n>=0&&n<1440))return null
    await db.prepare(`UPDATE trip_push SET categories=?,quiet_start=?,quiet_end=?,pending=0,retry=0
      WHERE account=? AND endpoint=? AND expires>?`).bind(categories,quietStart,quietEnd,user,endpoint,now).run()
  }
  const row=await db.prepare("SELECT expires,categories,quiet_start quietStart,quiet_end quietEnd FROM trip_push WHERE account=? AND endpoint=? AND expires>?").bind(user,endpoint,now).first()
  return row?{enabled:true,...row}:{enabled:false}
}

async function send(endpoint,config,now,request,testing=false){
  if(!validEndpoint(endpoint))return 410
  const {key,subject,publicKey}=config
  const jwt=encode({typ:"JWT",alg:"ES256"})+"."+encode({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+300,sub:subject})
  const signing=await crypto.subtle.importKey("jwk",key,{name:"ECDSA",namedCurve:"P-256"},false,["sign"])
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},signing,utf8.encode(jwt))
  const response=await request(endpoint,{method:"POST",body:new Uint8Array(0),redirect:"error",signal:AbortSignal.timeout(3000),
    headers:{TTL:"120",Topic:testing?"wayfolk-test":"wayfolk-trip",Authorization:"vapid t="+jwt+"."+b64(new Uint8Array(signature))+", k="+publicKey}})
  return response.status
}

export async function flushPush(db,config,now=Date.now(),request=config?.transport??fetch){
  if(!config)return
  // Lease each pending notification once. A new booking update resets the lease.
  const {results}=await db.prepare(`UPDATE trip_push SET retry=?1+60000
    WHERE account IN (SELECT p.account FROM trip_push p JOIN mobile_verification m ON m.account=p.account
    WHERE p.expires>?1 AND m.verified_until>?1 AND p.pending>0 AND p.pending>?1-300000 AND p.retry<=?1
    AND ${outsideQuietHours("?1")} AND ${outsideQuietHours("p.pending")}
    ORDER BY p.pending LIMIT 6) RETURNING account,endpoint,pending`).bind(now).all()
  await Promise.all(results.map(async row=>{
    let status
    try{status=await send(row.endpoint,config,now,request)}catch{return}
    if(status===404||status===410){
      await db.prepare("DELETE FROM trip_push WHERE account=? AND endpoint=? AND pending=? AND retry=?").bind(row.account,row.endpoint,row.pending,now+60000).run()
    }else if(status>=200&&status<300){
      await db.prepare("UPDATE trip_push SET pending=0,retry=0 WHERE account=? AND endpoint=? AND pending=? AND retry=?")
        .bind(row.account,row.endpoint,row.pending,now+60000).run()
    }
  }))
}

// Only test the requesting account's current, verified subscription. Never
// accept a destination from the request without checking the stored endpoint.
export async function testPush(db,user,endpoint,config,now=Date.now()){
  if(!config||!validEndpoint(endpoint))return null
  const row=await db.prepare(`SELECT p.endpoint FROM trip_push p JOIN mobile_verification m ON m.account=p.account
    WHERE p.account=?1 AND p.endpoint=?2 AND p.expires>?3 AND m.verified_until>?3`).bind(user,endpoint,now).first()
  if(!row)return {state:"expired"}
  const id="receipt/test-push-"+await digest([user])
  const claim=await db.prepare(`INSERT INTO community_records(id,payload) VALUES(?1,json_object('until',?2+60000))
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload WHERE json_extract(payload,'$.until')<=?2
    RETURNING id`).bind(id,now).first()
  if(!claim)return {state:"wait"}
  try{
    const status=await send(row.endpoint,config,now,config.transport??fetch,true)
    if(status===404||status===410){
      await db.prepare("DELETE FROM trip_push WHERE account=? AND endpoint=?").bind(user,endpoint).run()
      return {state:"expired"}
    }
    if(status>=200&&status<300)return {state:"accepted"}
  }catch{}
  return {state:"failed"}
}
