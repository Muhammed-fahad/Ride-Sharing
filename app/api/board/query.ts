import type {BoardReader} from "../../domain/board.ts"

type QueryContext={
  repository:BoardReader
  userId:string
  policy?:{activityOnly?:boolean;projectRead?:boolean;projected?:boolean;query?:{gid?:string}}
  action:{activityOnly?:boolean;checkBooking?:string;alternatives?:boolean;pickupNames?:string[];filters?:Record<string,unknown>}
}
import {alternatives} from "./alternatives.js"
import {privateBoard} from "../../private-board.js"
import {digest, requestKey, result, projected} from "./protocol.js"

export async function queryBoard({repository,userId,policy,action}:QueryContext) {
  if(policy&&action.activityOnly===true)policy.activityOnly=true
  if (action.checkBooking===undefined) {
    if(policy?.projectRead){
      policy.projected=true
      if(policy.activityOnly){
        const events=await repository.activity()
        if(events)return projected(action,{events})
        const board=await repository.view("")
        return projected(action,{events:(board.me?.activity||[]).map(x=>x.id)})
      }
      const discovery=typeof policy.query?.gid==="string"?policy.query.gid:""
      const board=await repository.view(discovery,action.alternatives?undefined:policy.query)
      if(action.alternatives===true)return projected(action,{options:alternatives(board,policy.query,action.pickupNames,action.filters)})
      return projected(action,privateBoard(board,policy.query,true))
    }
    return result(await repository.view())
  }
  const ref=action.checkBooking;
  if (typeof ref!=="string" || !requestKey.test(ref)) return result({error:"Invalid booking reference."},400);
  const id="receipt/"+await digest([userId,ref]);
  const recorded=await repository.recorded(id)
  // Recompute permissions even on a successful retry.
  return result({...await repository.view(),recorded})
}
