import type {Action,BoardReader,BookingRepository,Intent,Receipt,Snapshot,Viewer,Ride} from "../../domain/board.ts"

type Repository=BoardReader & BookingRepository
type Context=Viewer & {
  repository:Repository
  effects:{
    matches(posts:Ride[]):Promise<number>
    flush():Promise<void>
    drain():Promise<unknown>
  }
  action:Action
  key:string|null
  policy?:{identity?:{email?:string};push?:unknown}
}
import {pickupDeadline} from "../../trip-progress.js"
import {privateUpdate} from "../../private-board.js"
import {departure, view, update} from "../../model.js"
import {result, digest, requestKey} from "./protocol.js"
import {afterCommit} from "../background.js"

async function replay(repository:Repository,snapshot:Snapshot|{receipt:Receipt;partial:true},
  intent:Intent|undefined,userId:string,admin:boolean,safety:boolean) {
  if (!intent||!snapshot.receipt || snapshot.receipt.until <= Date.now()) return null;
  if (snapshot.receipt.digest !== intent.digest)
    return result({ error: "This request key was used for a different action." }, 409);
  // Never serve a cached response. Membership and admin access can change.
  return result(snapshot.partial ? await repository.view() :
    view(snapshot.state, userId, admin, safety));
}

export async function executeBoard({repository,effects,userId,admin,safety,policy,action,key}:Context) {
  let intent:Intent|undefined;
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
    const receipt=await repository.receipt(intent.id)
    if(receipt){
      const response=await replay(repository,{receipt,partial:true},intent,userId,admin,safety)
      if(response)return response
    }
  }
  const snapshot=await repository.load(action,intent?.id,!!policy&&action.op==="join")
  const repeated = await replay(repository,snapshot, intent, userId, admin, safety);
  if (repeated) return repeated;
  // Use the stored hold before approval removes it, or the newly generated
  // deadline after a join. Never trust a deadline supplied by the client.
  const responding = action.op==="approve" || action.op==="join";
  const ride = responding?snapshot.state.rides.find(r=>r.id===action.id):undefined
  const previousDeadline = ride?.pendingUntil;
  const codeExpiry=action.op==="shareTrip"&&snapshot.state.trust?.find(t=>t.kind==="contact"&&t.code===action.code)?.expires
  const pickup = ["arrive","renewPickup","board"].includes(action.op) && snapshot.state.rides.find(r=>r.id===action.id)
  const cutoff=pickup && (action.op==="board"?pickupDeadline(pickup,departure(pickup)):departure(pickup)+pickup.durationMinutes*60000)
  const prior=policy?.push?new Map(Object.entries(snapshot.state.users).map(([id,user])=>[id,user.activity?.[0]?.id])):undefined
  let responseRide
  try {
    if (policy) {
      if(!snapshot.partial&&snapshot.state.trust)snapshot.state.trust=snapshot.state.trust.filter(t=>
        !["contact","share","signal"].includes(t.kind??"")||(t.expires??0)>Date.now())
      responseRide=privateUpdate(snapshot.state,userId,action,admin,safety,policy.identity)
      if(action.op==="deleteAccount")action.deletedAccount=userId
    }
    else update(snapshot.state, userId, action, admin, safety, snapshot.sweepTime);
  } catch (e) {
    return result(
      { error: !(e instanceof Error)||e instanceof TypeError ? "Check your entries." : e.message },
      400,
    );
  }
  const fresh = action.op==="post" || action.op==="join";
  const posts=policy&&action.op==="post"?snapshot.state.rides.slice(0,action.weeks??1):undefined
  const validUntil = posts ? Math.min(...posts.map(departure)) : codeExpiry || cutoff || (ride ? Math.min(departure(ride),
    (action.op==="join" ? (responseRide&&"pendingUntil" in responseRide?responseRide.pendingUntil:undefined)??ride.pendingUntil : previousDeadline) ?? Infinity) : undefined);
  const recipients=prior&&Object.entries(snapshot.state.users).filter(([id,user])=>id!==userId&&
    user.activity?.[0]?.id&&prior.get(id)!==user.activity[0].id).map(([id])=>id)
  const {committed,state}=await repository.commit({snapshot,intent,action,fresh,validUntil,recipients,posts})
  if (!committed) {
    if (intent) {
      const current = await repository.load(action,intent.id);
      const concurrent = await replay(repository,current, intent, userId, admin, safety);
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
  if(posts&&policy){
    await afterCommit(()=>effects.matches(posts))
  }
  // A successful foreground write can also make progress during scheduler
  // interruptions. Never update the independent location cleanup heartbeat.
  if(policy&&(recipients?.length||["join","approve","cancel","leave","decline"].includes(action.op)))
    await afterCommit(()=>Promise.all([
      recipients?.length?effects.flush():null,
      effects.drain()
    ]))
  // Some SQLite adapters expose only change counts for batched statements.
  if (fresh) {
    if (!state) return result(await repository.view());
    return result(view(state,userId,admin,safety));
  }
  return result(view(snapshot.state, userId, admin, safety));
}
