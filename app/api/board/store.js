import {alternatives} from "./alternatives.js"
import {flushPush} from "./push.js"
import {detours} from "./detours.js"
import {pickupDeadline} from "../../trip-progress.js"
import {privateBoard, privateUpdate} from "../../private-board.js"
import {commandRows} from "./commands.js";
import {independentChange,reserveHead,appendNotice} from "./parallel.js";
import { day, departure, view, update } from "../../model.js";

// Read one consistent snapshot. Retain the original board as a read-only migration source.
const legacySQL = ` UNION ALL SELECT 'legacy',data FROM board WHERE id=1
 AND NOT EXISTS(SELECT 1 FROM community_records WHERE id='head')`;
const readSQL = "SELECT id,payload FROM community_records WHERE id NOT GLOB 'receipt/*'" + legacySQL;

// Conservative candidates only. view() is always the final authority, including
// duplicate memberships, nearby/parent visibility and expiring pending holds.
// ?1 = authenticated user, ?2 = trusted admin bit, ?3 = today's date in IST.
// ?5 limits discovery only. Always include owned, joined and trusted-contact trips.
// Keep the table's original order (including first-match duplicate links).
const scopedSQL = `WITH
  mine AS (SELECT payload FROM community_records WHERE id='users/'||?1),
  memberships AS (
    SELECT json_extract(value,'$.gid') AS gid FROM mine,
      json_each(mine.payload,'$.groups') WHERE type='object'
      AND (?5 IS NULL OR json_extract(value,'$.gid')=?5)
  ),
  managed AS (
    SELECT json_extract(payload,'$.gid') AS gid FROM community_records
    WHERE id GLOB 'links/*' AND json_extract(payload,'$.user')=?1
      AND json_extract(payload,'$.status')='Confirmed'
      AND json_extract(payload,'$.manager')!=0
  ),
  review AS MATERIALIZED (
    SELECT payload FROM community_records WHERE id GLOB 'links/*'
      AND (?2 OR json_extract(payload,'$.user')=?1
           OR json_extract(payload,'$.gid') IN managed)
  ),
  shared AS (
    SELECT 'rides/'||json_extract(payload,'$.rideId') FROM community_records WHERE id GLOB 'trust/*'
      AND json_extract(payload,'$.kind')='share' AND json_extract(payload,'$.target')=?1
  ),
  ride_rows AS (
    SELECT rowid FROM community_records WHERE id IN shared
    UNION ALL
    SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.owner')=?1
    UNION ALL SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.guest')=?1
    UNION ALL SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.limit')=0 AND json_extract(payload,'$.p.gid') IN memberships
    UNION ALL SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.limit') IS NOT 0
  ),
  people AS (
    SELECT 'users/'||json_extract(payload,'$.user') FROM review
    UNION ALL SELECT 'users/'||value FROM review,json_each(review.payload,'$.votes')
    UNION ALL SELECT 'users/'||json_extract(payload,'$.user') FROM community_records
      WHERE ?4 AND id GLOB 'trust/*' AND json_extract(payload,'$.kind')='driver'
  )
SELECT id,CASE
  WHEN id GLOB 'users/*' AND id!='users/'||?1
    THEN CASE WHEN json_type(payload,'$.name') IS NULL THEN '{}'
              ELSE json_object('name',json_extract(payload,'$.name')) END
  WHEN id GLOB 'links/*' AND NOT ?2 AND json_extract(payload,'$.user')!=?1
       AND json_extract(payload,'$.gid') NOT IN managed
    THEN json_object('user',json_extract(payload,'$.user'),'gid',json_extract(payload,'$.gid'),
                     'status',json_extract(payload,'$.status'))
  ELSE payload END AS payload
FROM community_records
WHERE rowid IN (
  SELECT * FROM ride_rows
  UNION ALL SELECT rowid FROM community_records
    WHERE id='head' OR id='users/'||?1 OR id IN people OR id GLOB 'links/*'
    OR id GLOB 'dir/*' OR id GLOB 'trust/*' OR id GLOB 'flags/*' OR id GLOB 'invites/*'
) AND CASE
  WHEN id GLOB 'users/*' THEN id='users/'||?1 OR id IN people
  WHEN id GLOB 'trust/*' THEN json_extract(payload,'$.kind') IN ('driver','rating')
    OR json_extract(payload,'$.user')=?1 OR json_extract(payload,'$.target')=?1
  WHEN id GLOB 'flags/*' THEN json_extract(payload,'$.user')=?1
    OR (CASE WHEN json_extract(payload,'$.kind')='ride' THEN ?4 ELSE ?2 END)
  WHEN id GLOB 'invites/*' THEN ?2 OR json_extract(payload,'$.gid') IN managed
  WHEN id GLOB 'rides/*' THEN CASE
    WHEN json_extract(payload,'$.archived')=1 THEN 0
    WHEN id IN shared THEN 1
    WHEN json_extract(payload,'$.owner')=?1 OR json_extract(payload,'$.guest')=?1 THEN 1
    WHEN json_extract(payload,'$.status')='Confirmed' AND json_type(payload,'$.guest')='text' AND json_extract(payload,'$.guest')!='' THEN 0
    WHEN json_extract(payload,'$.date')<?3
      AND date(json_extract(payload,'$.date'),'+0 days')=json_extract(payload,'$.date')
      AND json_extract(payload,'$.time') GLOB '[0-2][0-9]:[0-5][0-9]'
      AND json_extract(payload,'$.time')<'24:00' THEN 0
    WHEN json_extract(payload,'$.limit')=0 AND json_type(payload,'$.p.gid')='text' AND json_extract(payload,'$.p.gid')!=''
      THEN json_extract(payload,'$.p.gid') IN memberships
    ELSE 1 END
  ELSE id='head' OR id GLOB 'links/*' OR id GLOB 'dir/*'
END ORDER BY rowid`;

// Scoped data cannot be committed. Return only the final authorized projection.
function viewQuery(db, userId, admin, safety, discovery=null) {
  const query = "SELECT id,payload FROM (" + scopedSQL + ")" + legacySQL;
  return db.prepare(query).bind(userId, admin ? 1 : 0, day(), safety ? 1 : 0,discovery);
}

export async function readView(db, userId, admin, safety, discovery=null) {
  const {results} = await viewQuery(db,userId,admin,safety,discovery).all();
  return view(hydrate(results).state, userId, admin, safety);
}

const sets = ["rides", "links", "dir", "flags", "invites", "trust"];
// Include only the requested receipt, from the same snapshot as the head.
export async function readState(db, receiptId) {
  const query = receiptId
    ? db.prepare(readSQL + " UNION ALL SELECT id,payload FROM community_records WHERE id=?").bind(receiptId)
    : db.prepare(readSQL);
  const { results } = await query.all();
  return hydrate(results, receiptId);
}

function hydrate(results, receiptId) {
  const original = new Map(results.map(({ id, payload }) => [id, payload]));
  if (!original.has("head"))
    return {
      state: JSON.parse(original.get("legacy") || '{"users":{},"rides":[]}'),
      original: new Map(),
    };
  let receipt;
  if (receiptId && original.has(receiptId)) {
    receipt = JSON.parse(original.get(receiptId));
    original.delete(receiptId);
  }
  const state = {
    users: {},
    rides: [],
    dir: [],
    links: [],
    flags: [],
    invites: [],
  };
  for (const [id, body] of original) {
    if (id === "head") continue;
    const split = id.indexOf("/"),
      type = id.slice(0, split);
    if (type === "users") state.users[id.slice(split + 1)] = JSON.parse(body);
    else if (sets.includes(type)) (state[type]??=[]).push(JSON.parse(body));
  }
  return receipt ? { state, original, receipt } : { state, original };
}
function revokedSegments(original,next) {
  const groups=new Set(), members=new Set(), removed=new Set()
  const memberKey=(gid,user)=>JSON.stringify([gid,user])
  for(const [key,body] of original){
    if(next.get(key)===body||!/^(rides|dir|links)\//.test(key))continue
    const before=JSON.parse(body), after=next.has(key)?JSON.parse(next.get(key)):null
    if(key.startsWith("dir/")&&before.status==="Approved"&&after?.status!=="Approved")
      groups.add(before.id)
    if(key.startsWith("links/")&&before.status==="Confirmed"&&
       (after?.status!=="Confirmed"||after.gid!==before.gid||after.user!==before.user))
      members.add(memberKey(before.gid,before.user))
    if(key.startsWith("rides/")&&before.status==="Confirmed"&&before.parentRide&&
       (after?.status!=="Confirmed"||after.finishedAt!=null||after.archived||
        before.owner!==after.owner||before.guest!==after.guest||before.kind!==after.kind||
        before.parentRide!==after.parentRide||before.p?.gid!==after.p?.gid||before.peer?.gid!==after.peer?.gid))
      removed.add(before.id)
  }
  if(groups.size||members.size){
    for(const [key,body] of original){
      if(!key.startsWith("rides/"))continue
      const ride=JSON.parse(body), gid=ride.p?.gid
      if(ride.parentRide&&ride.status==="Confirmed"&&(groups.has(gid)||
        members.has(memberKey(gid,ride.owner))||members.has(memberKey(gid,ride.guest))))
        removed.add(ride.id)
    }
  }
  return [...removed]
}

export async function commitState(db, snapshot, intent, action) {
  return (await writeBatch(db,snapshot,intent,action)).committed;
}

async function writeBatch(db, { state, original, partial }, intent, action, responseQuery, validUntil, recipients) {
  if (partial && !["post","join"].includes(action?.op)) throw Error("Incomplete board");
  const next = new Map();
  for (const [id, p] of Object.entries(state.users))
    next.set("users/" + id, JSON.stringify(p));
  for (const type of sets)
    for (const row of state[type] || [])
      next.set(
        type + "/" + (type === "invites" ? row.gid : row.id),
        JSON.stringify(row),
      );
  // Partial snapshots may only insert a post, or update the requested ride,
  // the owner's notifications and incident exclusions on that ride.
  if (partial) {
    const joining=action.op==="join";
    const ride=joining ? state.rides.find(r=>r.id===action.id) : state.rides[0];
    const allowed=new Set(["rides/"+ride.id]);
    if (joining) {
      allowed.add("users/"+ride.owner);
      for (const flag of state.flags) if (flag.rideId===ride.id) allowed.add("flags/"+flag.id);
    }
    for (const [id,payload] of next) {
      if (original.get(id)!==payload && !allowed.has(id)) throw Error("Unexpected board change");
    }
  }
  const change = independentChange(action,state,original,next);
  const now = Date.now();
  const {token,statement} = reserveHead(db,change,original.get("head"),crypto.randomUUID(),intent,now,validUntil);
  const changes = [statement];
  // D1 batches are atomic. All mutations use this writer's unique revision as a condition.
  const guard = "(SELECT payload FROM community_records WHERE id='head')=?";
  for (const [id, payload] of next)
    if (id === change?.ownerId) changes.push(appendNotice(db,change,token));
    else if (original.get(id) !== payload)
      changes.push(
        db
          .prepare(
            "INSERT INTO community_records(id,payload) SELECT ?,? WHERE " +
              guard +
              " ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
          )
          .bind(id, payload, token),
      );
  for (const id of original.keys())
    if (!partial && id !== "head" && !next.has(id))
      changes.push(
        db
          .prepare("DELETE FROM community_records WHERE id=? AND " + guard)
          .bind(id, token),
      );
  // Only full snapshots can revoke a membership or a confirmed segment.
  // Purge in the guarded batch so a losing writer cannot erase a valid fix.
  if (!partial) {
    const revoked = revokedSegments(original,next)
    if (revoked.length) changes.push(db.prepare(
      "DELETE FROM trip_fix WHERE ride IN (SELECT value FROM json_each(?)) AND "+guard
    ).bind(JSON.stringify(revoked),token))
  }
  if(action?.op==="deleteAccount"){
    const deleted=[...original.keys()].find(id=>id.startsWith("users/")&&!next.has(id))
    const account=deleted?.slice(6)??action.deletedAccount
    if(!account)throw Error("Missing account")
    for(const table of ["trip_push","mobile_verification"])changes.push(db.prepare(
      "DELETE FROM "+table+" WHERE account=? AND "+guard).bind(account,token))
    changes.push(db.prepare("DELETE FROM trip_fix WHERE (driver=? OR rider=?) AND "+guard).bind(account,account,token))
    changes.push(db.prepare("UPDATE board SET data='{}' WHERE id=1 AND "+guard).bind(token))
  }
  if(recipients?.length)changes.push(db.prepare(
    "UPDATE trip_push SET pending=?,retry=0 WHERE account IN (SELECT value FROM json_each(?)) AND expires>? AND "+guard
  ).bind(now,JSON.stringify(recipients),now,token))
  if (intent) {
    // Expired keys are reusable. Never evict an unexpired receipt or write
    // one independently of the mutation (including on a lost head race).
    changes.push(
      db.prepare(
        "DELETE FROM community_records WHERE id GLOB 'receipt/*' AND " +
        guard + " AND json_extract(payload,'$.until') BETWEEN 0 AND ?",
      ).bind(token, now),
      db.prepare(
        "INSERT INTO community_records(id,payload) SELECT ?,? WHERE " + guard,
      ).bind(intent.id, JSON.stringify({ digest: intent.digest, until: now + 86400000 }), token),
    );
  }
  // Read after the guarded updates inside the same transaction. Discard
  // this view on conflicts, even when a concurrent writer used the same key.
  if (responseQuery) changes.push(responseQuery);
  const rows = await db.batch(changes);
  return {committed:rows[0].meta.changes === 1, records:responseQuery && rows.at(-1).results};
}
function result(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
async function digest(parts) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, "0")).join("");
}

async function replay(db, snapshot, intent, userId, admin, safety) {
  if (!snapshot.receipt || snapshot.receipt.until <= Date.now()) return null;
  if (snapshot.receipt.digest !== intent.digest)
    return result({ error: "This request key was used for a different action." }, 409);
  // Never serve a cached response. Membership and admin access can change.
  return result(snapshot.partial ? await readView(db,userId,admin,safety) :
    view(snapshot.state, userId, admin, safety));
}

async function readForAction(db, userId, action, receiptId) {
  if ((action.op === "post" && !(action.weeks>1)) || action.op === "join") {
    const rows = await commandRows(db,userId,action,receiptId);
    if (rows) return {...hydrate(rows.results,receiptId),partial:true,sweepTime:rows.time};
  }
  return readState(db,receiptId);
}

const requestKey=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// One short-lived counter per account. The receipt namespace already has
// expiry cleanup and is excluded from all board snapshots. Store no queries.
export async function allowSearch(db,userId,scope="search") {
  const id="receipt/search-"+await digest([scope,userId])
  const now=Date.now()
  const hit=await db.prepare(`INSERT INTO community_records(id,payload)
    VALUES(?1,json_object('until',?2+60000,'count',1))
    ON CONFLICT(id) DO UPDATE SET payload=CASE
      WHEN json_extract(payload,'$.until')<=?2 THEN excluded.payload
      ELSE json_set(payload,'$.count',json_extract(payload,'$.count')+1) END
    WHERE json_extract(payload,'$.until')<=?2 OR json_extract(payload,'$.count')<24
    RETURNING id`).bind(id,now).first()
  return !!hit
}

// An expired hold can generate an activity entry during view(). Only skip that
// projection when the same snapshot proves the viewer has no pending trips.
export async function alertIds(db,userId){
  const row=await db.prepare(`SELECT json_extract(payload,'$.activity') AS notices
    FROM community_records WHERE id='users/'||?1
    AND EXISTS(SELECT 1 FROM community_records WHERE id='head')
    AND NOT EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.status')='Pending' AND json_extract(payload,'$.owner')=?1)
    AND NOT EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.status')='Pending' AND json_extract(payload,'$.guest')=?1)`)
    .bind(userId).first()
  if(!row)return null
  return JSON.parse(row.notices||"[]").map(x=>x.id)
}

// HTTP boundary. Never expose the internal transaction snapshot directly.
export async function serveBoard(req, db, user, admin, safety = admin, route, push, workDomains) {
  const policy = {projectRead:true,route,push,identity:{email:user?.email}}
  try{policy.identity.domains=JSON.parse(workDomains)}catch{ /* manual membership review */ }
  const response = await handleBoard(req,db,user,admin,safety,policy)
  if (!response.ok || policy.projected) return response
  const board=await response.json()
  if(policy.activityOnly)return result({events:(board.me?.activity||[]).map(x=>x.id)})
  return result(privateBoard(board,policy.query,true))
}

export async function handleBoard(req, db, user, admin, safety = admin, policy) {
  if (!user || req.headers.get("x-wayfolk") !== "1")
    return result({ error: "Sign in required." }, 401);
  let action;
  try {
    action = await req.json();
  } catch {
    return result({ error: "Invalid request." }, 400);
  }
  if (
    !action ||
    typeof action.op !== "string" ||
    JSON.stringify(action).length > 4096
  )
    return result({ error: "Invalid action." }, 400);
  if (policy && action.query && ["read","join","reportRide","blockMember","savePlace","removePlace"].includes(action.op)) {
    if (!await allowSearch(db,user.userId)) return result({error:"Too many searches. Try again in a minute."},429)
    if(action.query.mode==="road"){
      if(!policy.route)return result({error:"Road matching unavailable. Choose planned stops."},503)
      try{
        const board=await readView(db,user.userId,admin,safety)
        await detours(board,action.query,async job=>{
          if(!await allowSearch(db,user.userId,"maps"))throw Error()
          return policy.route(job)
        },action.op==="read"?undefined:action.id)
      }catch{return result({error:"Road estimate unavailable. Retry later or choose planned stops."},503)}
    }
    if (["read","savePlace","removePlace"].includes(action.op)) policy.query=action.query
  }
  const { userId } = user;
  if (action.op === "read") {
    if(policy&&action.activityOnly===true)policy.activityOnly=true
    if (action.checkBooking===undefined) {
      if(policy?.projectRead){
        policy.projected=true
        if(policy.activityOnly){
          const events=await alertIds(db,userId)
          if(events)return result({events})
          const board=await readView(db,userId,admin,safety,"")
          return result({events:(board.me?.activity||[]).map(x=>x.id)})
        }
        const discovery=typeof policy.query?.gid==="string"?policy.query.gid:""
        const board=await readView(db,userId,admin,safety,discovery)
        if(action.alternatives===true)return result({options:alternatives(board,policy.query,action.pickupNames,action.filters)})
        return result(privateBoard(board,policy.query,true))
      }
      return result(await readView(db,userId,admin,safety))
    }
    const ref=action.checkBooking;
    if (typeof ref!=="string" || !requestKey.test(ref)) return result({error:"Invalid booking reference."},400);
    const id="receipt/"+await digest([userId,ref]);
    const receipt=await db.prepare("SELECT json_extract(payload,'$.until') AS expiry FROM community_records WHERE id=?").bind(id).first();
    // A receipt confirms the original update only. Always fetch current access and state.
    return result({...await readView(db,userId,admin,safety),recorded:!!receipt&&receipt.expiry>Date.now()});
  }
  const key = req.headers.get("idempotency-key");
  let intent;
  if (key !== null) {
    if (!requestKey.test(key))
      return result({ error: "Invalid request key." }, 400);
    // Bind to the authenticated account and original JSON, before update
    // normalizes fields. No raw key, user ID, action or reply in receipts.
    const [id, fingerprint] = await Promise.all([
      digest([userId, key]), digest([userId, key, action]),
    ]);
    intent = { id: "receipt/" + id, digest: fingerprint };
  }
  const snapshot = policy && action.op==="join"
    ? await readState(db,intent?.id) : await readForAction(db,userId,action,intent?.id);
  const repeated = await replay(db,snapshot, intent, userId, admin, safety);
  if (repeated) return repeated;
  // Use the stored hold before approval removes it, or the newly generated
  // deadline after a join. Never trust a deadline supplied by the client.
  const responding = action.op==="approve" || action.op==="join";
  const ride = responding && snapshot.state.rides.find(r=>r.id===action.id);
  const previousDeadline = ride?.pendingUntil;
  const codeExpiry=action.op==="shareTrip"&&snapshot.state.trust?.find(t=>t.kind==="contact"&&t.code===action.code)?.expires
  const pickup = ["arrive","renewPickup","board"].includes(action.op) && snapshot.state.rides.find(r=>r.id===action.id)
  const cutoff=pickup && (action.op==="board"?pickupDeadline(pickup,departure(pickup)):departure(pickup)+pickup.durationMinutes*60000)
  const prior=policy?.push&&new Map(Object.entries(snapshot.state.users).map(([id,user])=>[id,user.activity?.[0]?.id]))
  let responseRide
  try {
    if (policy) {
      if(!snapshot.partial&&snapshot.state.trust)snapshot.state.trust=snapshot.state.trust.filter(t=>
        !["contact","share","signal"].includes(t.kind)||t.expires>Date.now())
      responseRide=privateUpdate(snapshot.state,userId,action,admin,safety,policy.identity)
      if(action.op==="deleteAccount")action.deletedAccount=userId
    }
    else update(snapshot.state, userId, action, admin, safety, snapshot.sweepTime);
  } catch (e) {
    return result(
      { error: e instanceof TypeError ? "Check your entries." : e.message },
      400,
    );
  }
  const fresh = action.op==="post" || action.op==="join";
  const validUntil = codeExpiry || cutoff || (ride ? Math.min(departure(ride),
    (action.op==="join" ? responseRide?.pendingUntil??ride.pendingUntil : previousDeadline) ?? Infinity) : undefined);
  const recipients=prior&&Object.entries(snapshot.state.users).filter(([id,user])=>id!==userId&&
    user.activity?.[0]?.id&&prior.get(id)!==user.activity[0].id).map(([id])=>id)
  const {committed,records} = await writeBatch(db,snapshot,intent,action,
    fresh ? viewQuery(db,userId,admin,safety) : null, validUntil, recipients);
  if (!committed) {
    if (intent) {
      const current = await readForAction(db,userId,action,intent.id);
      const concurrent = await replay(db,current, intent, userId, admin, safety);
      if (concurrent) return concurrent;
    }
    return result(
      {
        error:
          "Another member just updated the board. Refresh before trying again.",
        code: "BOARD_CHANGED",
      },
      409,
    );
  }
  if(recipients?.length)await flushPush(db,policy.push).catch(()=>{})
  // Some SQLite adapters expose only change counts for batched statements.
  if (fresh) {
    if (!records?.length) return result(await readView(db,userId,admin,safety));
    return result(view(hydrate(records).state,userId,admin,safety));
  }
  return result(view(snapshot.state, userId, admin, safety));
}
