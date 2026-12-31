import {validMobile} from "../../domain/responses.ts"
import type {MobileEnv,Challenge,Outcome} from "./twilio.ts"
import {twilioConfigIssues, twilio} from "./twilio.js";
// The hosting account remains the principal. The provider issues and consumes
// SMS codes. Only an opaque challenge and keyed phone tag reach D1.
const minute = 60000;
const reply = (body:unknown, status = 200) =>
  status===200&&!validMobile(body)?new Response(null,{status:500}):Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const error = (status:number, message:string) => reply({ error: message }, status);
const unavailable = () => error(503, "Mobile verification is unavailable. Try again later.");
const invalid = () => error(400, "Check your code and number. If the code expired, request another.");

export async function isVerified(db:D1Database, userId:string, now = Date.now()) {
  if (!userId || !db) return false;
  const row = await db.prepare(
    "SELECT verified_until FROM mobile_verification WHERE account=?"
  ).bind(userId).first<{verified_until:number}>();
  return !!row && row.verified_until > now;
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
  const {op, phone, code}:{op?:unknown;phone?:unknown;code?:unknown} = (await req.json().catch(() => null)) || {};
  const db = env.DB;
  try {
    if (op === "status") {
      const issues = configurationIssues(env);
      if (issues.length) reportConfiguration(issues);
      return reply({ available: issues.length === 0, verified: await isVerified(db, account, clock()) });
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
        (account,challenge,phone_hash,next_send)
        SELECT ?,?,?,? WHERE NOT EXISTS (
          SELECT 1 FROM mobile_verification WHERE phone_hash=? AND (next_send>? OR (account<>? AND expires>?))
        ) ON CONFLICT(account) DO UPDATE SET challenge=excluded.challenge,
        phone_hash=excluded.phone_hash, next_send=excluded.next_send, attempts=0, expires=0
        WHERE next_send<=? AND verified_until<=?`)
        .bind(account,challenge,tag,now+minute,tag,now,account,now,now,now).run();
      if (claim.meta.changes !== 1) return error(429, "A code was requested recently. Try again in a few minutes.");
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
    const result = await db.prepare(`UPDATE mobile_verification
      SET verified_until=?, challenge=NULL, expires=0
      WHERE account=? AND challenge=? AND expires>?`)
      .bind(done+1440*minute,account,challenge,done).run();
    return result.meta.changes === 1 ? reply({verified:true}) : invalid();
  } catch { return unavailable(); }
}
