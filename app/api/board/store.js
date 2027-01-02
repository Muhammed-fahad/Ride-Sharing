// @ts-check
/** @typedef {{userId:string,email?:string}} Principal */
/** @typedef {(job:unknown)=>Promise<unknown>} RouteProvider */
/** @typedef {<T>(name:string,run:()=>Promise<T>)=>Promise<T>} Measure */
/** @typedef {{projectRead:boolean,span?:Measure,route?:RouteProvider,push?:import("./push.ts").PushConfig|null,identity:{email?:string,domains?:unknown},activityOnly?:boolean,projected?:boolean,query?:{gid?:string},action?:import("../../domain/operations.ts").BoardRequest}} Policy */
import {notifyRoutes} from "./route-alerts.js"
import {drain} from "../events.js"
import {flushPush} from "./push.js"
import {projected} from "./protocol.js"
import {validRequest} from "../../domain/operations.ts"
import {boardRepository,searchView} from "./repository.js"
// Compatibility entry point for existing callers. Hosted requests use serveBoard.
import {privateBoard} from "../../private-board.js"
import {queryBoard} from "./queries.js"
import {executeBoard} from "./execute.js"
import {result} from "./protocol.js"
import {prepareMatching} from "./matching.js"
import {readAction} from "./input.js"

import {allowSearch} from "./quota.js"
export {allowSearch}
export {alertIds, readView, readState, commitState} from "./repository.js"

// HTTP boundary. Never expose the internal transaction snapshot directly.
/**
 * @param {Request} req
 * @param {D1Database} db
 * @param {Principal} user
 * @param {boolean} admin
 * @param {boolean} [safety]
 * @param {RouteProvider} [route]
 * @param {import("./push.ts").PushConfig|null} [push]
 * @param {string} [workDomains]
 * @param {Measure} [span]
 */
export async function serveBoard(req, db, user, admin, safety = admin, route, push, workDomains, span) {
  /** @type {Policy} */
  const policy = {projectRead:true,span,route,push,identity:{email:user?.email}}
  if(workDomains)try{policy.identity.domains=JSON.parse(workDomains)}catch{ /* manual membership review */ }
  const response = await handleBoard(req,db,user,admin,safety,policy)
  if (!response.ok || policy.projected) return response
  /** @type {import("../../domain/board.ts").View} */
  const board=await response.json()
  return projected(policy.action,privateBoard(board,policy.query,true))
}

/**
 * @param {Request} req
 * @param {D1Database} db
 * @param {Principal} user
 * @param {boolean} admin
 * @param {boolean} [safety]
 * @param {Policy} [policy]
 */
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
  if(policy){
    if(!validRequest(action))return result({error:"Invalid action.",code:"INVALID_ACTION"},400)
    policy.action=action
  }
  const viewer={userId:user.userId,admin,safety}
  /** @type {Parameters<typeof executeBoard>[0]["effects"]} */
  const effects={
    matches:posts=>notifyRoutes(db,posts,policy?.push),
    flush:()=>flushPush(db,policy?.push),
    drain:()=>drain(db)
  }
  const context={...viewer,repository:boardRepository(db,viewer,!!policy?.projectRead&&action.op==="post"),effects,policy,action}
  /** @type {Measure} */
  const measure=policy?.span??((_name,run)=>run())
  if(policy?.projectRead&&action.op==="read"&&action.query&&!action.query.mode&&
    !action.alternatives&&!action.activityOnly&&action.checkBooking===undefined&&typeof db.batch==="function"){
    const group=typeof action.query.gid==="string"?action.query.gid:""
    const board=await measure("query",()=>searchView(db,viewer,group,action.query))
    if(!board)return result({error:"Too many searches. Try again in a minute."},429)
    policy.query=action.query
    policy.projected=true
    return projected(action,privateBoard(board,action.query,true))
  }
  const rejected=await measure("matching",()=>prepareMatching({...context,allow:scope=>allowSearch(db,user.userId,scope)}))
  if(rejected) return rejected
  if(action.op==="read") return measure("query",()=>queryBoard(context))
  return measure("command",()=>executeBoard({...context,key:req.headers.get("idempotency-key")}))
}
