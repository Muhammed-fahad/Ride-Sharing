import type {Action,BoardReader} from "../../domain/board.ts"
interface MatchContext {
  repository:BoardReader
  allow(scope?:"maps"):Promise<boolean>
  policy?:{route?:(job:unknown)=>Promise<unknown>;query?:Record<string,unknown>}
  action:Action
}
import {detours} from "./detours.js"
import {result} from "./protocol.js"

// Candidate routing may fail independently. Never commit a reservation when
// an explicitly requested road estimate cannot be verified.
export async function prepareMatching({repository,allow,action,policy}:MatchContext) {
  if (policy && action.query && ["read","join","reportRide","blockMember","savePlace","removePlace"].includes(action.op)) {
    if (!await allow()) return result({error:"Too many searches. Try again in a minute."},429)
    if(action.query.mode==="road"){
      const route=policy.route
      if(!route)return result({error:"Road matching unavailable. Choose planned stops."},503)
      try{
        const board=await repository.view(typeof action.query.gid==="string"?action.query.gid:"")
        await detours(board,action.query,async (job:unknown)=>{
          if(!await allow("maps"))throw Error()
          return route(job)
        },action.op==="read"?undefined:action.id)
      }catch{return result({error:"Road estimate unavailable. Retry later or choose planned stops."},503)}
    }
    if (["read","savePlace","removePlace"].includes(action.op)) policy.query=action.query
  }
  return null
}
