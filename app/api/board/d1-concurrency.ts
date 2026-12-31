import type {Action,State,Intent} from "../../domain/board.ts"
type Records=Map<string,string>
type Join={post:false;id:string;ownerId:string;notice:{id:string};beforeRide:string}
type Change=Join|{post:true;id:string;owner:string;priorCount:number}

// Only new offers/requests and isolated pending joins may share an epoch.
// Any other command (including approval, suspension, expiry sweeps and
// migrations) requires an exact head and replaces the entire epoch.
// Every commit, even inside an epoch, gives head a new unpredictable value.
export function independentChange(action:Action|undefined, state:State, original:Records, next:Records):Change|null {
  if (!action||!original.has("head") || !["post","join"].includes(action?.op)) return null;
  const post = action.op === "post";
  const ride = post ? state.rides[0] : state.rides.find(r => r.id === action.id);
  if (!ride) return null;
  const id = "rides/" + ride.id;
  const ownerId = "users/" + ride.owner;
  if (post === original.has(id) || !next.has(id)) return null;
  // Fail closed when a command had additional effects, such as a hold
  // expiring on a different ride or an incident exclusion changing.
  for (const [key, value] of next) {
    if (key !== id && (post || key !== ownerId) && original.get(key) !== value) return null;
  }
  for (const key of original.keys())
    if (key !== "head" && !next.has(key)) return null;

  if (post) {
    // Within an epoch, posts only add rows. A changed count for this author
    // means duplicate validation must run again against the newer snapshot.
    return {post, id, owner:ride.owner,
      priorCount:state.rides.filter(r => r.owner === ride.owner).length - 1};
  }
  if (!original.has(ownerId) || !ride.guest || ride.status !== "Pending") return null;
  const before = JSON.parse(original.get(ownerId)!);
  const notice = state.users[ride.owner].activity?.[0];
  if (!notice || JSON.stringify({...before,activity:[notice,...(before.activity||[])].slice(0,30)}) !== next.get(ownerId))
    return null;
  return {post, id, ownerId, notice, beforeRide:original.get(id)!};
}

export function reserveHead(db:D1Database, change:Change|null, prior:string|undefined, nonce:string, intent:Intent|undefined, now:number, validUntil?:number) {
  // A queued batch can outlive its validation. Evaluate the deadline on D1
  // when reserving the head, so an expired action writes no notice or receipt.
  const guard = validUntil === undefined ? "" :
    " AND ROUND((julianday('now') - 2440587.5) * 86400000) < ?";
  const args = validUntil === undefined ? [] : [validUntil];
  if (!change) return {
    token:nonce,
    statement: prior
      ? db.prepare("UPDATE community_records SET payload=? WHERE id='head' AND payload=?" + guard).bind(nonce,prior,...args)
      : db.prepare("INSERT OR IGNORE INTO community_records(id,payload) SELECT 'head',? WHERE 1" + guard).bind(nonce,...args)
  };
  if(!prior)throw Error("Missing board head")
  const epoch = prior.split("|")[0];
  const prefix = epoch + "|";
  const token = prefix + nonce;
  const check = change.post
    ? "(SELECT count(*) FROM community_records WHERE id GLOB 'rides/*' AND json_extract(payload,'$.owner')=?)=?"
    : "(SELECT payload FROM community_records WHERE id=?)=?";
  const bindings = change.post ? [change.owner,change.priorCount] : [change.id,change.beforeRide];
  // An intent can race on different rides. Its receipt is a separate
  // dependency even when the ride guard succeeds.
  const receipt = intent
    ? " AND NOT EXISTS(SELECT 1 FROM community_records WHERE id=? AND json_extract(payload,'$.until')>?)" : "";
  const statement = db.prepare(
    "UPDATE community_records SET payload=? WHERE id='head' AND " +
    "(payload=? OR (substr(payload,1,length(?))=? AND " + check + "))" + receipt + guard
  ).bind(token, prior, prefix, prefix, ...bindings, ...(intent?[intent.id,now]:[]), ...args);
  return {token,statement};
}

// A second seat request can target a different ride from the same driver.
// Prepend to the current database value so neither notification gets lost.
export function appendNotice(db:D1Database, change:Join, token:string) {
  return db.prepare(`UPDATE community_records SET payload=json_set(payload,'$.activity',
    json((SELECT json_group_array(json(item)) FROM (
      SELECT ? AS item UNION ALL
      SELECT value FROM json_each(community_records.payload,'$.activity') WHERE key<29
    )))) WHERE id=? AND (SELECT payload FROM community_records WHERE id='head')=?`)
    .bind(JSON.stringify(change.notice),change.ownerId,token);
}
