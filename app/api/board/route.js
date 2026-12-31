import {validSettlement} from "../../domain/responses.ts"
import {versionedBoard} from "../../domain/contract.ts"
import {recoverMatches} from "./route-alerts.js"
import {afterCommit} from "../background.js"
import {cleanupReady,expireOnAccess} from "../maps/cleanup.js"
import {waitForTrip,tripStream} from "./watch.js"
import {readAction} from "./input.js"
import {viewerFor} from "../session.js"
import {settle} from "./settlement.js"
import {pushConfig} from "./push.js"
import {provider} from "../maps/provider.js"
import { observe } from "../telemetry.js";
import {isVerified} from "../mobile/service.js";
import { canReview } from "./roles.js";
import { getChatGPTUser } from "../../chatgpt-auth";
import { env } from "cloudflare:workers";
import { serveBoard,allowSearch } from "./store.js";
export async function POST(req) {
  return versionedBoard(req,()=>observe("board",span=>serve(req,span)))

}

async function serve(req,span) {
  const user = await span("identity",getChatGPTUser);
  if (!user || req.headers.get("x-wayfolk") !== "1")
    return new Response(null, { status: 401 });
  if (!(await span("verification",()=>isVerified(env.DB, user.userId,req))))
    return Response.json({code:"VERIFY_MOBILE",error:"Verify your mobile number to open the community board."},{status:403});
  // Bind requests to a random tab nonce. This is a continuity check only.
  const nonce=req.headers.get("X-Wayfolk-Session")
  const previous=req.headers.get("X-Wayfolk-Viewer")
  const viewer=nonce?await viewerFor(nonce,user.userId):undefined
  if(nonce&&!viewer)return new Response(null,{status:401})
  if(previous&&previous!==viewer)return new Response(null,{status:401})
  if(req.headers.get("X-Wayfolk-Watch")==="1"){
    if(!viewer||!previous)return new Response(null,{status:403})
    if(!await allowSearch(env.DB,user.userId,"watch"))return new Response(null,{status:429})
    let input
    try{input=await readAction(req)}catch{return new Response(null,{status:400})}
    if(req.headers.get("X-Wayfolk-Stream")==="1")return tripStream(env.DB,user.userId,input,req.signal,viewer)
    const status=await waitForTrip(env.DB,user.userId,input,req.signal)
    return new Response(null,{status,headers:{"Cache-Control":"private, no-store",
      "X-Wayfolk-Viewer":viewer,...(status===200?{"X-Wayfolk-Changed":"1"}:{})}})
  }
  if(req.headers.get("X-Wayfolk-Test-Settlement")==="1"){
    if(!previous||!viewer||Number(req.headers.get("Content-Length"))>512)return new Response(null,{status:403})
    try{
      const raw=await req.text()
      if(raw.length>512)return new Response(null,{status:413})
      const input=JSON.parse(raw)
      if(!await allowSearch(env.DB,user.userId,"settlement"))
        return new Response(null,{status:429,headers:{"Retry-After":"60"}})
      const result=await span("board",()=>settle(env,user.userId,input))
      if(result&&!validSettlement(result))return new Response(null,{status:500})
      return Response.json(result||{},{status:result?200:403,headers:{"X-Wayfolk-Viewer":viewer,"Cache-Control":"private, no-store"}})
    }catch{return new Response(null,{status:503})}
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(user.email.trim().toLowerCase()),
  );
  const admin =
    Array.from(new Uint8Array(digest), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("") ===
    "352b3dbbd2f7c710705cde95003d9c9b21adf40ffb4e98b1c2f7f7bdade70902";
  const response=await span("board",()=>serveBoard(req, env.DB, user, admin, admin || canReview(user.userId, env.WAYFOLK_REVIEWER_IDS),
    env.WAYFOLK_GEOAPIFY_KEY?job=>provider(job,env.WAYFOLK_GEOAPIFY_KEY):undefined,pushConfig(env),env.WAYFOLK_WORK_DOMAINS,span));
  if(response.ok&&viewer)await afterCommit(async()=>{
    // A cleanup fault must not block delivery. Both paths have D1 leases.
    const stale=!await cleanupReady(env.DB)
    if(!previous||stale)await Promise.all([
      stale?expireOnAccess(env.DB):null,
      recoverMatches(env.DB,pushConfig(env))
    ])
  })
  if(viewer&&response.ok)response.headers.set("X-Wayfolk-Viewer",viewer)
  return response
}
