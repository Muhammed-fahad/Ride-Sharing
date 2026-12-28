import {manageDevice} from "../tracker/session.js"
import {pushConfig,subscription} from "../board/push.js"
import {cleanupReady} from "./cleanup.js"
import {getChatGPTUser} from "../../chatgpt-auth"
import {env} from "cloudflare:workers"
import {isVerified} from "../mobile/service.js"
import {allowSearch} from "../board/store.js"
import {observe} from "../telemetry.js"
import {plan,provider} from "./provider.js"
import {position} from "./position.js"

const fail=status=>new Response(null,{status})
export async function POST(req){
  return observe("maps",async()=>{
    if(Number(req.headers.get("content-length"))>1024)return fail(413)
    if(req.headers.get("x-wayfolk")!=="1")return fail(401)
    const user=await getChatGPTUser()
    const nonce=req.headers.get("X-Wayfolk-Session")
    if(!user?.userId||!nonce||!/^([a-f0-9-]{36})$/.test(nonce))return fail(401)
    const uid=user.userId
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(["wayfolk.viewer",nonce,uid])))
    const viewer=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("")
    if(req.headers.get("X-Wayfolk-Viewer")!==viewer||!await isVerified(env.DB,uid))return fail(403)
    let input
    try{
      const raw=await req.text()
      if(raw.length>1024)return fail(413)
      input=JSON.parse(raw)
      if(!input?.op)return fail(400)
    }catch{return fail(400)}
    const ok=data=>Response.json(data,{headers:{"X-Wayfolk-Viewer":viewer,"Cache-Control":"private, no-store"}})
    const canTrack=async()=>env.WAYFOLK_TRIP_SHARING==="enabled" && await cleanupReady(env.DB)
    const push=pushConfig(env)
    const phone=env.WAYFOLK_PHONE_TRACKING==="enabled"
    if(input.op==="capabilities")return ok({places:!!env.WAYFOLK_GEOAPIFY_KEY,tracking:await canTrack(),
      ...(phone?{phone:true}:{}),...(push?{pushKey:push.publicKey}:{})})
    if(["pushOn","pushOff","pushStatus"].includes(input.op)){
      if(!push&&input.op!=="pushOff")return fail(503)
      const result=await subscription(env.DB,uid,input)
      return result?ok(result):fail(400)
    }
    if(["pair","deviceStatus","disconnect"].includes(input.op)){
      if(input.op==="pair"&&(!phone||!await canTrack()))return fail(503)
      const result=await manageDevice(env.DB,uid,input)
      return result?ok(result):fail(403)
    }
    if(["begin","fix","watch","stop"].includes(input.op)){
      if(input.op!=="stop"&&!await canTrack())return fail(503)
      const data=await position(env.DB,uid,input)
      return data?ok(data):fail(403)
    }
    if(!env.WAYFOLK_GEOAPIFY_KEY)return fail(503)
    let job
    try{job=plan(input)}catch{return fail(400)}
    if(!await allowSearch(env.DB,uid,"maps"))return fail(429)
    try{return ok(await provider(job,env.WAYFOLK_GEOAPIFY_KEY))}
    catch{return fail(502)}
  })
}
