import {allowSearch} from "./quota.js"
import {readView} from "./repository.js"
import {detours} from "./detours.js"
import {result} from "./protocol.js"

// Candidate routing may fail independently. Never commit a reservation when
// an explicitly requested road estimate cannot be verified.
export async function prepareMatching({db,userId,admin,safety,action,policy}) {
  if (policy && action.query && ["read","join","reportRide","blockMember","savePlace","removePlace"].includes(action.op)) {
    if (!await allowSearch(db,userId)) return result({error:"Too many searches. Try again in a minute."},429)
    if(action.query.mode==="road"){
      if(!policy.route)return result({error:"Road matching unavailable. Choose planned stops."},503)
      try{
        const board=await readView(db,userId,admin,safety,typeof action.query.gid==="string"?action.query.gid:"")
        await detours(board,action.query,async job=>{
          if(!await allowSearch(db,userId,"maps"))throw Error()
          return policy.route(job)
        },action.op==="read"?undefined:action.id)
      }catch{return result({error:"Road estimate unavailable. Retry later or choose planned stops."},503)}
    }
    if (["read","savePlace","removePlace"].includes(action.op)) policy.query=action.query
  }
  return null
}
