// Compatibility entry point for existing callers. Hosted requests use serveBoard.
import {privateBoard} from "../../private-board.js"
import {queryBoard} from "./queries.js"
import {executeBoard} from "./execute.js"
import {result} from "./protocol.js"
import {prepareMatching} from "./matching.js"
import {readAction} from "./input.js"

export {allowSearch} from "./quota.js"
export {alertIds, readView, readState, commitState} from "./repository.js"

// HTTP boundary. Never expose the internal transaction snapshot directly.
export async function serveBoard(req, db, user, admin, safety = admin, route, push, workDomains, span) {
  const policy = {projectRead:true,span,route,push,identity:{email:user?.email}}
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
    action = await readAction(req);
  } catch {
    return result({ error: "Invalid request." }, 400);
  }
  if (
    !action ||
    typeof action.op !== "string" ||
    JSON.stringify(action).length > 4096
  )
    return result({ error: "Invalid action." }, 400);
  const context={db,userId:user.userId,admin,safety,policy,action}
  const measure=policy?.span??((_name,run)=>run())
  const rejected=await measure("matching",()=>prepareMatching(context))
  if(rejected) return rejected
  if(action.op==="read") return measure("query",()=>queryBoard(context))
  return measure("command",()=>executeBoard({...context,key:req.headers.get("idempotency-key")}))
}
