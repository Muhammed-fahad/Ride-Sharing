import {notifyRoutes} from "./route-alerts.js"
import {drain} from "../events.js"
import {flushPush} from "./push.js"
import {pickupDeadline} from "../../trip-progress.js"
import {privateUpdate} from "../../private-board.js"
import {departure, view, update} from "../../model.js"
import {activeReceipt,readView, readState, readForAction, writeBatch, viewQuery, hydrate} from "./repository.js"
import {result, digest, requestKey} from "./protocol.js"
import {afterCommit} from "../background.js"

async function replay(db, snapshot, intent, userId, admin, safety) {
  if (!snapshot.receipt || snapshot.receipt.until <= Date.now()) return null;
  if (snapshot.receipt.digest !== intent.digest)
    return result({ error: "This request key was used for a different action." }, 409);
  // Never serve a cached response. Membership and admin access can change.
  return result(snapshot.partial ? await readView(db,userId,admin,safety) :
    view(snapshot.state, userId, admin, safety));
}

export async function executeBoard({db,userId,admin,safety,policy,action,key}) {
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
  if(policy && intent && action.op==="join"){
    const receipt=await activeReceipt(db,intent.id)
    if(receipt){
      const response=await replay(db,{receipt,partial:true},intent,userId,admin,safety)
      if(response)return response
    }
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
  const posts=policy&&action.op==="post"?snapshot.state.rides.slice(0,action.weeks??1):null
  const validUntil = posts ? Math.min(...posts.map(departure)) : codeExpiry || cutoff || (ride ? Math.min(departure(ride),
    (action.op==="join" ? responseRide?.pendingUntil??ride.pendingUntil : previousDeadline) ?? Infinity) : undefined);
  const recipients=prior&&Object.entries(snapshot.state.users).filter(([id,user])=>id!==userId&&
    user.activity?.[0]?.id&&prior.get(id)!==user.activity[0].id).map(([id])=>id)
  const {committed,records} = await writeBatch(db,snapshot,intent,action,
    fresh ? viewQuery(db,userId,admin,safety) : null, validUntil, recipients, posts);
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
  if(posts){
    await afterCommit(()=>notifyRoutes(db,posts,policy.push))
  }
  // A successful foreground write can also make progress during scheduler
  // interruptions. Never update the independent location cleanup heartbeat.
  if(policy&&(recipients?.length||["join","approve","cancel","leave","decline"].includes(action.op)))
    await afterCommit(()=>Promise.all([
      recipients?.length?flushPush(db,policy.push):null,
      drain(db)
    ]))
  // Some SQLite adapters expose only change counts for batched statements.
  if (fresh) {
    if (!records?.length) return result(await readView(db,userId,admin,safety));
    return result(view(hydrate(records).state,userId,admin,safety));
  }
  return result(view(snapshot.state, userId, admin, safety));
}
