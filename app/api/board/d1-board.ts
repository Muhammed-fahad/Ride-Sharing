import type {Action,BoardReader,BookingRepository,Intent,Ride,Snapshot,State,Stored,Viewer} from "../../domain/board.ts"
import {quotaStatement} from "./quota.js"
import {enqueueMatches} from "./match-jobs.js"
import {bounds,geographicCandidates} from "./region.js"
import {commandRows} from "./commands.js";
import {independentChange,reserveHead,appendNotice} from "./parallel.js";
import {day, view} from "../../model.js"

// D1 adapter. Only command execution may commit a snapshot.
// Read one consistent snapshot. Retain the original board as a read-only migration source.
const legacySQL = ` UNION ALL SELECT 'legacy',data FROM board WHERE id=1
 AND NOT EXISTS(SELECT 1 FROM community_records WHERE id='head')`;
const readSQL = "SELECT id,payload FROM community_records WHERE id NOT GLOB 'receipt/*'" + legacySQL;

// Conservative candidates only. view() is always the final authority, including
// duplicate memberships, nearby/parent visibility and expiring pending holds.
// ?1 = authenticated user, ?2 = trusted admin bit, ?3 = today's date in IST.
// ?5 limits discovery only. Always include owned, joined and trusted-contact trips.
// Keep the table's original order (including first-match duplicate links).
// Only narrow the discovery arm. Owned, joined and trusted contact trips
// always pass through the other arms. A via stop can cross midnight.
const direct = `json_extract(payload,'$.via') IS NULL AND json_extract(payload,'$.via2') IS NULL
      AND coalesce(json_extract(payload,'$.time') GLOB '[0-2][0-9]:[0-5][0-9]'
        AND json_extract(payload,'$.time')<'24:00'
        AND date(json_extract(payload,'$.date')||'T00:00','+0 days')=json_extract(payload,'$.date'),0)`
// Keep record families disjoint. Only rides need rowid deduplication.
// Prefix scans avoid routing every link and trust row through the ride filters.
// A scheduled search needs ordered records, not the storage keys.
// Bound each packet to 64 rows and 16 KiB per row. Larger records keep
// their own position and never share a D1 response cell with another row.
const packet=(type:"links"|"trust"|"rides",select:string,packed:boolean)=>packed?
  `SELECT min(position) AS position,'@${type}' AS id, '['||group_concat('['||position||','||payload||']')||']' AS payload
   FROM (${select})
   GROUP BY position >> 6, CASE WHEN length(CAST(payload AS BLOB))>16384 THEN position END`:select
const scopedSQL = (region=false,scheduled=false,packed=scheduled)=>`WITH
  mine AS (SELECT payload FROM community_records WHERE id='users/'||?1),
  memberships AS (
    SELECT json_extract(value,'$.gid') AS gid FROM mine,
      json_each(mine.payload,'$.groups') WHERE type='object'
      AND (?5 IS NULL OR json_extract(value,'$.gid')=?5)
  ),
  managed AS MATERIALIZED (
    SELECT json_extract(payload,'$.gid') AS gid FROM community_records
    WHERE id GLOB 'links/*' AND json_extract(payload,'$.user')=?1
      AND json_extract(payload,'$.status')='Confirmed'
      AND json_extract(payload,'$.manager')!=0
  ),
  review AS MATERIALIZED (
    SELECT payload FROM community_records WHERE id GLOB 'links/*'
      AND json_extract(payload,'$.user')=?1
    UNION ALL SELECT payload FROM community_records WHERE (?2 OR EXISTS(SELECT 1 FROM managed))
      AND id GLOB 'links/*' AND json_extract(payload,'$.user') IS NOT ?1
      AND (?2 OR json_extract(payload,'$.gid') IN managed)
  ),
  shared AS MATERIALIZED (
    SELECT 'rides/'||json_extract(payload,'$.rideId') FROM community_records WHERE id GLOB 'trust/*'
      AND json_extract(payload,'$.kind')='share' AND json_extract(payload,'$.target')=?1
  ),
  discovery_rows AS (
    SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.limit')=0 AND json_extract(payload,'$.p.gid') IN memberships
      ${scheduled?`AND ${direct} AND json_extract(payload,'$.kind')=?8
      AND json_extract(payload,'$.date')=?9 AND json_extract(payload,'$.time') BETWEEN ?10 AND ?11
    UNION ALL SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.limit')=0 AND json_extract(payload,'$.p.gid') IN memberships
      AND NOT (${direct})`:""}
      ${region?geographicCandidates:''}
  ),
  ride_rows AS (
    SELECT rowid FROM community_records WHERE id IN shared
    UNION ALL
    SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.owner')=?1
    UNION ALL SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.guest')=?1
    UNION ALL SELECT * FROM discovery_rows
    UNION ALL SELECT rowid FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.limit') IS NOT 0
  ),
  people AS MATERIALIZED (
    SELECT 'users/'||json_extract(payload,'$.user') FROM review
    UNION ALL SELECT 'users/'||value FROM review,json_each(review.payload,'$.votes')
    UNION ALL SELECT 'users/'||json_extract(payload,'$.user') FROM community_records
      WHERE ?4 AND id GLOB 'trust/*' AND json_extract(payload,'$.kind')='driver'
  )
SELECT id,payload FROM (
  ${packet("rides",`SELECT rowid AS position,id,payload FROM community_records
  WHERE rowid IN ride_rows
  AND CASE
    WHEN json_extract(payload,'$.archived')=1 THEN 0
    -- Every discovery arm already enforces membership for private rides.
    -- Owner, guest and shared rows ignore that filter by design. Open,
    -- current rides therefore need no further exclusions here.
    WHEN json_extract(payload,'$.date')>=?3 AND json_extract(payload,'$.guest') IS NULL THEN 1
    WHEN id IN shared THEN 1
    WHEN json_extract(payload,'$.owner')=?1 OR json_extract(payload,'$.guest')=?1 THEN 1
    WHEN json_extract(payload,'$.status')='Confirmed' AND json_type(payload,'$.guest')='text' AND json_extract(payload,'$.guest')!='' THEN 0
    WHEN json_extract(payload,'$.date')<?3
      AND date(json_extract(payload,'$.date'),'+0 days')=json_extract(payload,'$.date')
      AND json_extract(payload,'$.time') GLOB '[0-2][0-9]:[0-5][0-9]'
      AND json_extract(payload,'$.time')<'24:00' THEN 0
    ELSE 1 END`,packed)}
  UNION ALL SELECT rowid,id,CASE WHEN id='users/'||?1 THEN payload
    WHEN json_type(payload,'$.name') IS NULL THEN '{}'
    ELSE json_object('name',json_extract(payload,'$.name')) END
    FROM community_records WHERE id='users/'||?1 OR id IN people
  UNION ALL ${packet("links",`SELECT rowid AS position,id,CASE
    WHEN NOT ?2 AND json_extract(payload,'$.user')!=?1 AND json_extract(payload,'$.gid') NOT IN managed
    THEN json_object('user',json_extract(payload,'$.user'),'gid',json_extract(payload,'$.gid'),
                     'status',json_extract(payload,'$.status'))
    ELSE payload END AS payload FROM community_records WHERE id GLOB 'links/*'`,packed)}
  UNION ALL ${packet("trust",`SELECT rowid AS position,id,payload FROM community_records WHERE id GLOB 'trust/*'
    AND (json_extract(payload,'$.kind') IN ('driver','rating')
      OR json_extract(payload,'$.user')=?1 OR json_extract(payload,'$.target')=?1)`,packed)}
  UNION ALL SELECT rowid,id,payload FROM community_records WHERE id='head' OR id GLOB 'dir/*'
    OR (id GLOB 'flags/*' AND (json_extract(payload,'$.user')=?1 OR (CASE WHEN json_extract(payload,'$.kind')='ride' THEN ?4 ELSE ?2 END)))
    OR (id GLOB 'invites/*' AND (?2 OR json_extract(payload,'$.gid') IN managed))
) ORDER BY position`;

// Personal refreshes (including the post transaction) transfer the same
// record families as searches. Keep the normal discovery predicates and
// parameter layout. Only the transport encoding changes.
const personalSQL="SELECT id,payload FROM ("+scopedSQL(false,false,true)+")"+legacySQL

// Scoped data cannot be committed. Return only the final authorized projection.
function viewQuery(db:D1Database, userId:string, admin:boolean, safety:boolean, discovery:string|null=null,queryArea?:unknown) {
  const box=bounds(queryArea)
  const query = discovery===""&&!box ? personalSQL : "SELECT id,payload FROM (" + scopedSQL(!!box) + ")" + legacySQL;
  return db.prepare(query).bind(userId, admin ? 1 : 0, day(), safety ? 1 : 0,discovery,...(box??[]));
}

const searchSQL=(scheduled:boolean)=>"SELECT id,payload FROM (SELECT id,payload FROM ("+scopedSQL(false,scheduled)+")"+legacySQL+
  ") WHERE (SELECT json_extract(payload,'$.token') FROM community_records WHERE id=?6)=?7"
const windowSQL=searchSQL(true),defaultSQL=searchSQL(false)

function directWindow(q?:Record<string,unknown>){
  if(!q||q.mode||typeof q.time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(q.time)||
    typeof q.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(q.date)||
    (q.kind!=="offer"&&q.kind!=="request"))return null
  const minute=Number(q.time.slice(0,2))*60+Number(q.time.slice(3))
  const clock=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")
  return [q.kind,q.date,clock(Math.max(0,minute-30)),clock(Math.min(1439,minute+30))]
}
// Charge and read in the same transaction. The unique token prevents a
// denied request from reusing the previous admission, including at rollover.
// Only plain stop searches are eligible. The original projection still applies.
export async function searchView(db:D1Database,{userId,admin,safety}:Viewer,group:string,query?:Record<string,unknown>){
  const window=directWindow(query)
  const token=crypto.randomUUID()
  const {id,statement}=await quotaStatement(db,userId,"search",token)
  const sql=window?windowSQL:defaultSQL
  const read=db.prepare(sql).bind(userId,admin?1:0,day(),safety?1:0,group,id,token,...(window??[]))
  const [charge,rows]=await db.batch<Stored>([statement,read])
  if(charge.results.length!==1||charge.results[0].id!==id)return null
  return view(readProjection(rows.results),userId,admin,safety)
}

export async function readView(db:D1Database, userId:string, admin:boolean, safety:boolean, discovery:string|null=null,queryArea?:unknown) {
  const {results} = await viewQuery(db,userId,admin,safety,discovery,queryArea).all<Stored>();
  return view(readProjection(results), userId, admin, safety);
}

const sets = ["rides", "links", "dir", "flags", "invites", "trust"] as const;
// Include only the requested receipt, from the same snapshot as the head.
export async function readState(db:D1Database, receiptId?:string):Promise<Snapshot> {
  const query = receiptId
    ? db.prepare(readSQL + " UNION ALL SELECT id,payload FROM community_records WHERE id=?").bind(receiptId)
    : db.prepare(readSQL);
  const { results } = await query.all<Stored>();
  return hydrate(results, receiptId);
}

function hydrate(results:Stored[], receiptId?:string):Snapshot {
  const original = new Map<string,string>(results.map(({ id, payload }) => [id, payload]));
  if (!original.has("head"))
    return {
      state: JSON.parse(original.get("legacy") || '{"users":{},"rides":[]}'),
      original: new Map(),
    };
  let receipt;
  if (receiptId && original.has(receiptId)) {
    receipt = JSON.parse(original.get(receiptId)!);
    original.delete(receiptId);
  }
  const state=decodeRows(original)
  return receipt ? { state, original, receipt } : { state, original };
}
// Read-only projections have no write set. Avoid indexing every row twice.
// Legacy state must still win when there is no migration head.
function readProjection(rows:Stored[]):State {
  if(!rows.some(row=>row.id==="head"))
    return JSON.parse(rows.find(row=>row.id==="legacy")?.payload||'{"users":{},"rides":[]}')
  const state:State={users:{},rides:[],dir:[],links:[],flags:[],invites:[]}
  const rides:[number,Ride][]=[]
  const links:[number,NonNullable<State["links"]>[number]][]=[]
  const trust:[number,NonNullable<State["trust"]>[number]][]=[]
  for(const {id,payload} of rows){
    if(id==="@rides")rides.push(...JSON.parse(payload))
    else if(id==="@links")links.push(...JSON.parse(payload))
    else if(id==="@trust")trust.push(...JSON.parse(payload))
    else appendRecord(state,id,payload)
  }
  // An oversized singleton can fall inside a packet's rowid range.
  if(rides.length)state.rides=rides.sort((a,b)=>a[0]-b[0]).map(pair=>pair[1])
  if(links.length)state.links=links.sort((a,b)=>a[0]-b[0]).map(pair=>pair[1])
  if(trust.length)state.trust=trust.sort((a,b)=>a[0]-b[0]).map(pair=>pair[1])
  return state
}
function decodeRows(entries:Iterable<[string,string]>):State {
  const state:State = {
    users: {},
    rides: [],
    dir: [],
    links: [],
    flags: [],
    invites: [],
  };
  for (const [id, body] of entries) appendRecord(state,id,body)
  return state
}
function appendRecord(state:State,id:string,body:string) {
  if (id === "head") return
  const split = id.indexOf("/"),
    type = id.slice(0, split) as typeof sets[number] | "users";
  if (type === "users") state.users[id.slice(split + 1)] = JSON.parse(body);
  else if (sets.includes(type)) (state[type]??=[]).push(JSON.parse(body));
}
function revokedSegments(original:Map<string,string>,next:Map<string,string>) {
  const groups=new Set(), members=new Set(), removed=new Set()
  const memberKey=(gid:string,user:string)=>JSON.stringify([gid,user])
  for(const [key,body] of original){
    if(next.get(key)===body||!/^(rides|dir|links)\//.test(key))continue
    const before=JSON.parse(body), after=next.has(key)?JSON.parse(next.get(key)!):null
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

export async function commitState(db:D1Database, snapshot:Snapshot, intent?:Intent, action?:Action) {
  return (await writeBatch(db,snapshot,intent,action)).committed;
}

export async function commitTimed(db:D1Database,snapshot:Snapshot,receipts:string[],recipients:string[],cutoff?:number){
  return (await writeBatch(db,snapshot,undefined,undefined,undefined,cutoff,recipients,undefined,receipts)).committed
}

async function writeBatch(db:D1Database, {state,original,partial}:Snapshot, intent?:Intent,
  action?:Action, responseQuery?:D1PreparedStatement, validUntil?:number, recipients?:string[], posts?:Ride[], timed?:string[]) {

  const next = new Map<string,string>();
  for (const [id, p] of Object.entries(state.users))
    next.set("users/" + id, JSON.stringify(p));
  for (const type of sets)
    for (const row of state[type] || [])
      next.set(
        type + "/" + (type === "invites" && "gid" in row ? row.gid : row.id),
        JSON.stringify(row),
      );
  // Partial snapshots may only insert a post, or update the requested ride,
  // the owner's notifications and incident exclusions on that ride.
  if (partial) {
    if(!action||!["post","join"].includes(action.op))throw Error("Incomplete board")
    const joining=action.op==="join";
    const ride=joining ? state.rides.find(r=>r.id===action.id) : state.rides[0];
    if(!ride)throw Error("Missing ride")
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
    if (change && !change.post && id === change.ownerId) changes.push(appendNotice(db,change,token));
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
    if([...original.keys()].some(k=>/^(links|dir)\//.test(k)&&original.get(k)!==next.get(k))){
      for(const table of ["search_draft","favourite_route"])changes.push(db.prepare(`DELETE FROM ${table} WHERE ${guard} AND (
        NOT EXISTS(SELECT 1 FROM community_records WHERE id='dir/'||${table}.gid AND json_extract(payload,'$.status')='Approved')
        OR NOT EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'links/*' AND json_extract(payload,'$.user')=${table}.account
          AND json_extract(payload,'$.gid')=${table}.gid AND json_extract(payload,'$.status')='Confirmed'))`).bind(token))
    }
    const revoked = revokedSegments(original,next)
    if (revoked.length) for(const table of ["trip_fix","trip_message","trip_call"])changes.push(db.prepare(
      "DELETE FROM "+table+" WHERE ride IN (SELECT value FROM json_each(?)) AND "+guard
    ).bind(JSON.stringify(revoked),token))
  }
  if(action?.op==="deleteAccount"){
    const deleted=[...original.keys()].find(id=>id.startsWith("users/")&&!next.has(id))
    const account=deleted?.slice(6)??action.deletedAccount
    if(!account)throw Error("Missing account")
    for(const table of ["app_feedback","favourite_route","search_draft","route_watch","trip_push","mobile_verification"])changes.push(db.prepare(
      "DELETE FROM "+table+" WHERE account=? AND "+guard).bind(account,token))
    changes.push(db.prepare("DELETE FROM trip_message WHERE sender=? AND "+guard).bind(account,token))
    changes.push(db.prepare("DELETE FROM community_records WHERE id GLOB 'receipt/nearby-*' AND json_extract(payload,'$.user')=? AND "+guard).bind(account,token))
    changes.push(db.prepare("DELETE FROM trip_fix WHERE (driver=? OR rider=?) AND "+guard).bind(account,account,token))
    changes.push(db.prepare("UPDATE board SET data='{}' WHERE id=1 AND "+guard).bind(token))
  }
  // A competing tick can finish between candidate selection and snapshot load.
  // A duplicate primary key aborts all writes, including the head reservation.
  if(timed?.length)changes.push(db.prepare(
    "INSERT INTO community_records(id,payload) SELECT value,json_object('until',?) FROM json_each(?) WHERE "+guard
  ).bind(now+172800000,JSON.stringify(timed),token))
  if(recipients?.length)changes.push(db.prepare(
    "UPDATE trip_push SET pending=?,retry=0 WHERE (categories & 1)!=0 AND account IN (SELECT value FROM json_each(?)) AND expires>? AND "+guard
  ).bind(now,JSON.stringify(recipients),now,token))
  if (intent) {
    // Expired keys are reusable. Never evict an unexpired receipt or write
    // one independently of the mutation (including on a lost head race).
    changes.push(
      db.prepare(
        "DELETE FROM community_records WHERE id GLOB 'receipt/*' AND id<>'receipt/scheduled-maintenance' AND " +
        guard + " AND json_extract(payload,'$.until') BETWEEN 0 AND ?",
      ).bind(token, now),
      db.prepare(
        "INSERT INTO community_records(id,payload) SELECT ?,? WHERE " + guard,
      ).bind(intent.id, JSON.stringify({ digest: intent.digest, until: now + 86400000 }), token),
    );
  }
  // Read after the guarded updates inside the same transaction. Discard
  // this view on conflicts, even when a concurrent writer used the same key.
  if (posts?.length) changes.push(enqueueMatches(db,posts,now,guard,token))
  if (responseQuery) changes.push(responseQuery);
  const rows = await db.batch<Stored>(changes);
  return {committed:rows[0].meta.changes === 1, records:responseQuery && rows.at(-1)!.results};
}
async function readForAction(db:D1Database, userId:string, action:Action, receiptId?:string):Promise<Snapshot> {
  if ((action.op === "post" && (action.weeks??1)<=1) || action.op === "join") {
    const rows = await commandRows(db,userId,action,receiptId);
    if (rows) return {...hydrate(rows.results,receiptId),partial:true,sweepTime:rows.time};
  }
  return readState(db,receiptId);
}

// An expired hold can generate an activity entry during view(). Only skip that
// projection when the same snapshot proves the viewer has no pending trips.
export async function alertIds(db:D1Database,userId:string):Promise<string[]|null>{
  const row=await db.prepare(`SELECT json_extract(payload,'$.activity') AS notices
    FROM community_records WHERE id='users/'||?1
    AND EXISTS(SELECT 1 FROM community_records WHERE id='head')
    AND NOT EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.status')='Pending' AND json_extract(payload,'$.owner')=?1)
    AND NOT EXISTS(SELECT 1 FROM community_records WHERE id GLOB 'rides/*'
      AND json_extract(payload,'$.status')='Pending' AND json_extract(payload,'$.guest')=?1)`)
    .bind(userId).first<{notices:string|null}>()
  if(!row)return null
  return JSON.parse(row.notices||"[]").map((x:{id:string})=>x.id)
}


export async function hasReceipt(db:D1Database,id:string){
  const receipt=await db.prepare("SELECT json_extract(payload,'$.until') AS expiry FROM community_records WHERE id=?").bind(id).first<{expiry:number}>();
  return !!receipt && receipt.expiry>Date.now()
}

export {readForAction, writeBatch, hydrate, viewQuery}

// Narrow receipt lookup for hosted retries. The domain writer still rechecks
// inside its guarded snapshot whenever this optimization misses.
export async function activeReceipt(db:D1Database,id:string,now=Date.now()){
  const row=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(id).first<{payload:string}>()
  if(!row)return null
  const receipt=JSON.parse(row.payload)
  return receipt.until>now?receipt:null
}

// Bind access once per request. Callers cannot substitute a different viewer
// between a read and the guarded write or construct SQL at the use site.
export function boardRepository(db:D1Database,{userId,admin,safety}:Viewer,personal=false):BoardReader & BookingRepository {
  return {
    view:(group,area)=>readView(db,userId,admin,safety,group??(personal?"":null),area),
    activity:()=>alertIds(db,userId),
    recorded:id=>hasReceipt(db,id),
    receipt:id=>activeReceipt(db,id),
    load:(action,id,full)=>full?readState(db,id):readForAction(db,userId,action,id),
    async commit({snapshot,intent,action,fresh,validUntil,recipients,posts}){
      const {committed,records}=await writeBatch(db,snapshot,intent,action,
        fresh?viewQuery(db,userId,admin,safety,personal?"":null):undefined,validUntil,recipients,posts)
      return {committed,state:committed&&records?.length?readProjection(records):undefined}
    }
  }
}
