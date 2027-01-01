import {validMobile} from "../../domain/responses.ts"
import type {MobileEnv,Challenge,Outcome} from "./twilio.ts"
import {twilioConfigIssues, twilio} from "./twilio.js";
// The hosting account remains the principal. The provider issues and consumes
// SMS codes. Persist keyed phone tags, opaque challenges and session digests.
const minute = 60000;
const reply = (body:unknown, status = 200) =>
  status===200&&!validMobile(body)?new Response(null,{status:500}):Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (status:number, message:string) => reply({ error: message }, status);
const unavailable = () => error(503, "Mobile verification is unavailable. Try again later.");
const invalid = () => error(400, "Check your code and number. If the code expired, request another.");

const cookieName = "__Host-wayfolk"
const cookie = (token:string, seconds:number) =>
  cookieName+"="+token+"; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age="+seconds

async function browserKey(token:string) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")
}
async function currentKey(req:Request) {
  const token=req.headers.get("cookie")?.match(/(?:^|;\s*)__Host-wayfolk=([a-f0-9-]{36})(?:;|$)/)?.[1]
  return token ? browserKey(token) : null
}
const active=`account=?1 AND verified_until>?2 AND EXISTS(
  SELECT 1 FROM json_each(sessions) WHERE json_extract(value,'$.key')=?3 AND json_extract(value,'$.until')>?2)`

export async function isVerified(db:D1Database, userId:string, req:Request, now=Date.now()) {
  const key=await currentKey(req)
  if(!key||!userId||!db)return false
  const row=await db.prepare("SELECT verified_until FROM mobile_verification WHERE "+active)
    .bind(userId,now,key).first<{verified_until:number}>()
  return !!row && row.verified_until>now
}

async function manage(db:D1Database,account:string,req:Request,now:number,revoke:boolean){
  const key=await currentKey(req)
  const denied=()=>error(403,"Verify this browser again.")
  if(!key)return denied()
  if(!revoke){
    const row=await db.prepare(`SELECT sessions FROM mobile_verification WHERE `+active)
      .bind(account,now,key).first<{sessions:string}>()
    if(!row)return denied()
    const devices=JSON.parse(row.sessions).filter((s:{until:number})=>s.until>now)
      .map((s:{key:string,until:number})=>({current:s.key===key,expires:s.until}))
    return reply({devices})
  }
  // Recheck the caller in every statement of one transaction, invalidating
  // pending approvals and device capabilities together with all browsers.
  const guard=" AND EXISTS(SELECT 1 FROM mobile_verification WHERE "+active+")"
  const statements=[
    "DELETE FROM trip_push WHERE account=?1",
    "DELETE FROM route_watch WHERE account=?1",
    "DELETE FROM community_records WHERE id GLOB 'receipt/nearby-*' AND json_extract(payload,'$.user')=?1",
    "DELETE FROM trip_fix WHERE (driver=?1 OR rider=?1)",
    "DELETE FROM trip_call WHERE (caller=?1 OR ride IN (SELECT substr(id,7) FROM community_records WHERE id GLOB 'rides/*' AND ?1 IN (json_extract(payload,'$.owner'),json_extract(payload,'$.guest'))))"
  ].map(sql=>db.prepare(sql+guard).bind(account,now,key))
  statements.push(db.prepare("UPDATE mobile_verification SET sessions='[]',verified_until=0,expires=0,challenge=NULL WHERE "+active).bind(account,now,key))
  const result=await db.batch(statements)
  if(!result.at(-1)?.meta.changes)return denied()
  const res=reply({verified:false})
  res.headers.set("Set-Cookie",cookie("",0))
  return res
}

const providerName = (env:MobileEnv) => typeof env.WAYFOLK_VERIFY_PROVIDER === "string"
  ? env.WAYFOLK_VERIFY_PROVIDER.trim() : "";

function configurationIssues(env:MobileEnv) {
  const fields = [];
  if (!env.DB) fields.push("DB");
  if (typeof env.WAYFOLK_PHONE_KEY !== "string" || env.WAYFOLK_PHONE_KEY.length < 32) fields.push("WAYFOLK_PHONE_KEY");
  if (providerName(env) === "twilio") return fields.concat(twilioConfigIssues(env));
  if (providerName(env) && providerName(env) !== "adapter") return fields.concat("WAYFOLK_VERIFY_PROVIDER");
  try {
    const url = new URL(env.WAYFOLK_VERIFY_URL);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) fields.push("WAYFOLK_VERIFY_URL");
  } catch { fields.push("WAYFOLK_VERIFY_URL"); }
  if (typeof env.WAYFOLK_VERIFY_TOKEN !== "string" || !env.WAYFOLK_VERIFY_TOKEN.trim()) fields.push("WAYFOLK_VERIFY_TOKEN");
  if (!providerName(env) && fields.includes("WAYFOLK_VERIFY_URL") &&
      (env.TWILIO_ACCOUNT_SID || env.TWILIO_VERIFY_SERVICE_SID)) return fields.filter(f=>f!=="WAYFOLK_VERIFY_URL"&&f!=="WAYFOLK_VERIFY_TOKEN").concat("WAYFOLK_VERIFY_PROVIDER");
  return fields;
}

function configured(env:MobileEnv) { return configurationIssues(env).length === 0; }

function reportConfiguration(issues:string[]) {
  // Enumerated setting names only, never values, user IDs, or request details.
  try { console.info(JSON.stringify({event:"wayfolk.mobile_configuration",issues})); } catch {}
}

async function phoneTag(phone:string, secret:string) {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const tag = await crypto.subtle.sign("HMAC", key, bytes.encode(phone));
  return btoa(String.fromCharCode(...new Uint8Array(tag)));
}

async function provider(env:MobileEnv, request:typeof fetch, payload:Challenge):Promise<Outcome> {
  if (providerName(env) === "twilio") return twilio(env, request, payload);
  if (payload.challenge.includes(".")) throw Error();
  const res = await request(env.WAYFOLK_VERIFY_URL, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.WAYFOLK_VERIFY_TOKEN },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw Error();
  const result:unknown = await res.json();
  if (!result||typeof result!=="object"||!("challenge" in result)||result.challenge !== payload.challenge) throw Error();
  return {sent:"sent" in result&&result.sent===true, verified:"verified" in result&&result.verified===true};
}

export async function handleMobile(req:Request, env:MobileEnv, account:string, request = fetch, clock = Date.now) {
  if (!account || req.headers.get("x-wayfolk") !== "1")
    return error(401, "Sign in to the hosted app to verify your mobile number.");
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || "") ||
      Number(req.headers.get("content-length")) > 1024)
    return error(400, "Invalid request.");
  let data
  try {
    const reader=req.body?.getReader()
    if(!reader)return invalid()
    const bytes=new Uint8Array(1024)
    let size=0
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      if(size+value.byteLength>bytes.length){
        reader.cancel().catch(()=>{})
        return error(413,"Invalid request.")
      }
      bytes.set(value,size)
      size+=value.byteLength
    }
    data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,size)))
  }catch{return error(400,"Invalid request.")}
  const {op, phone, code}:{op?:unknown;phone?:unknown;code?:unknown} = data || {};
  const db = env.DB;
  try {
    if(op==="devices"||op==="revokeAll")return await manage(db,account,req,clock(),op==="revokeAll")
    if (op === "status") {
      const issues = configurationIssues(env);
      if (issues.length) reportConfiguration(issues);
      return reply({ available: issues.length === 0, verified: await isVerified(db, account, req, clock()) });
    }
    if (op !== "send" && op !== "verify") return error(400, "Invalid request.");
    if (!configured(env)) return unavailable();
    if (typeof phone !== "string" || !/^\+91[6-9]\d{9}$/.test(phone))
      return error(400, "Enter a 10-digit Indian mobile number.");
    if (op === "verify" && (typeof code !== "string" || !/^\d{6}$/.test(code))) return invalid();
    const tag = await phoneTag(phone, env.WAYFOLK_PHONE_KEY);
    const now = clock();
    if (op === "send") {
      const challenge = crypto.randomUUID();
      // Claim the cooldown atomically before contacting the provider.
      const claim = await db.prepare(`INSERT INTO mobile_verification
        (account,challenge,phone_hash,next_send,send_window,send_count)
        SELECT ?,?,?,?,?,1 WHERE NOT EXISTS (
          SELECT 1 FROM mobile_verification WHERE phone_hash=? AND (next_send>? OR (account<>? AND expires>?))
        ) ON CONFLICT(account) DO UPDATE SET challenge=excluded.challenge,
        phone_hash=excluded.phone_hash, next_send=excluded.next_send, attempts=0, expires=0,
        send_count=CASE WHEN send_window<=? THEN 1 ELSE send_count+1 END,
        send_window=CASE WHEN send_window<=? THEN excluded.send_window ELSE send_window END
        WHERE next_send<=? AND (linked_hash IS NULL OR linked_hash=excluded.phone_hash)
        AND (send_window<=? OR send_count<5)`)
        .bind(account,challenge,tag,now+minute,now+60*minute,tag,now,account,now,now,now,now,now).run();
      if (claim.meta.changes !== 1) return error(429, "Use your linked number. If you recently requested codes, wait before trying again.");
      const sent = await provider(env, request, {op,phone,challenge});
      if (sent.sent !== true) return unavailable();
      const ready = await db.prepare(
        "UPDATE mobile_verification SET expires=?, challenge=? WHERE account=? AND challenge=?"
      ).bind(now+5*minute,sent.binding ?? challenge,account,challenge).run();
      return ready.meta.changes === 1 ? reply({sent:true}) : invalid();
    }

    // Reserve each attempt before the network call, even for parallel submits.
    const row = await db.prepare(`UPDATE mobile_verification SET attempts=attempts+1
      WHERE account=? AND phone_hash=? AND expires>? AND attempts<5
      RETURNING challenge`).bind(account,tag,now).first<{challenge:string}>();
    if (!row?.challenge) return invalid();
    const challenge = row.challenge;
    const checked = await provider(env, request, {op,phone,challenge,code:typeof code==="string"?code:undefined});
    if (checked.verified !== true) return invalid();
    const done = clock();
    const token=crypto.randomUUID()
    const key=await browserKey(token)
    const result = await db.prepare(`UPDATE mobile_verification
      SET verified_until=?1, challenge=NULL, expires=0, linked_hash=phone_hash,
          sessions=json_insert((SELECT json_group_array(json(value)) FROM
            (SELECT value FROM json_each(sessions) WHERE json_extract(value,'$.until')>?4
            ORDER BY json_extract(value,'$.until') DESC LIMIT 4)),
            '$[#]',json_object('key',?5,'until',?1))
      WHERE account=?2 AND challenge=?3 AND expires>?4`)
      .bind(done+1440*minute,account,challenge,done,key).run();
    if(result.meta.changes!==1)return invalid()
    const res=reply({verified:true})
    res.headers.set("Set-Cookie",cookie(token,86400))
    return res
  } catch { return unavailable(); }
}
