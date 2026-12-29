import {alternatives} from "./alternatives.js"
import {privateBoard} from "../../private-board.js"
import {alertIds, readView, hasReceipt} from "./repository.js"
import {digest, requestKey, result} from "./protocol.js"

export async function queryBoard({db,userId,admin,safety,policy,action}) {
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
      const board=await readView(db,userId,admin,safety,discovery,action.alternatives?undefined:policy.query)
      if(action.alternatives===true)return result({options:alternatives(board,policy.query,action.pickupNames,action.filters)})
      return result(privateBoard(board,policy.query,true))
    }
    return result(await readView(db,userId,admin,safety))
  }
  const ref=action.checkBooking;
  if (typeof ref!=="string" || !requestKey.test(ref)) return result({error:"Invalid booking reference."},400);
  const id="receipt/"+await digest([userId,ref]);
  const recorded=await hasReceipt(db,id)
  // Recompute permissions even on a successful retry.
  return result({...await readView(db,userId,admin,safety),recorded})
}
