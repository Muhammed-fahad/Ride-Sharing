import {pairNearby} from "../tracker/nearby.js"
import {validMapReply} from "../../domain/responses.ts"
import {personal} from "./personal.js"
import {searchDraft} from "./draft.js"
import {voice,voiceAvailable} from "./voice.js"
import {chat,queueTripNotice} from "./chat.js"
import {recoverMatches,postMatches,routeAlert} from "../board/route-alerts.js"
import {viewerFor} from "../session.js"
import {manageDevice} from "../tracker/session.js"
import {flushPush,pushConfig,subscription,testPush} from "../board/push.js"
import {afterCommit} from "../background.js"
import {cleanupReady,expireOnAccess} from "./cleanup.js"
import {getChatGPTUser} from "../../chatgpt-auth"
import {env} from "cloudflare:workers"
import {isVerified} from "../mobile/service.js"
import {allowSearch} from "../board/quota.js"
import {observe} from "../telemetry.js"
import {plan,provider} from "./provider.js"
import {position} from "./position.js"

const fail=status=>new Response(null,{status})
export async function POST(req){
  return observe("maps",async()=>{
    if(Number(req.headers.get("content-length"))>16384)return fail(413)
    if(req.headers.get("x-wayfolk")!=="1")return fail(401)
    const user=await getChatGPTUser()
    const nonce=req.headers.get("X-Wayfolk-Session")
    if(!user?.userId||!nonce)return fail(401)
    const uid=user.userId
    const viewer=await viewerFor(nonce,uid)
    if(!viewer)return fail(401)
    if(req.headers.get("X-Wayfolk-Viewer")!==viewer||!await isVerified(env.DB,uid,req))return fail(403)
    let input
    try{
      const raw=await req.text()
      if(raw.length>16384)return fail(413)
      input=JSON.parse(raw)
      if(!input?.op)return fail(400)
      if(raw.length>1024&&!["voiceOffer","voiceAnswer"].includes(input.op))return fail(413)
    }catch{return fail(400)}
    const ok=data=>!validMapReply(input,data)?fail(500):Response.json(data,{headers:{"X-Wayfolk-Viewer":viewer,"Cache-Control":"private, no-store"}})
    if(["favourites","favouriteSave","favouriteRemove","feedbackRead","feedbackSave","feedbackClear"].includes(input.op)){
      if(input.op.endsWith("Save")&&!await allowSearch(env.DB,uid,"personal"))return fail(429)
      const result=await personal(env.DB,uid,input)
      return result?ok(result):fail(400)
    }
    if(["draftRead","draftSave","draftClear"].includes(input.op)){
      if(input.op==="draftSave"&&!await allowSearch(env.DB,uid,"draft"))return fail(429)
      const result=await searchDraft(env.DB,uid,input)
      return result?ok(result):fail(400)
    }
    const notify=()=>afterCommit(async()=>{
      const config=pushConfig(env)
      if(config&&await queueTripNotice(env.DB,uid,input))await flushPush(env.DB,config)
    })
    if(["voiceRelay","voiceOffer","voiceAnswer","voicePoll","voiceEnd"].includes(input.op)){
      if(["voiceRelay","voiceOffer"].includes(input.op)&&!await allowSearch(env.DB,uid,"voice"))return fail(429)
      const result=await voice(env,uid,input)
      if(result&&input.op==="voiceOffer")await notify()
      return result?ok(result):fail(403)
    }
    if(["chatRead","chatPeek","chatSend"].includes(input.op)){
      const result=await chat(env.DB,uid,input,Date.now(),notify)
      return result?ok(result):fail(403)
    }
    const canTrack=async()=>env.WAYFOLK_TRIP_SHARING==="enabled" && await cleanupReady(env.DB)
    const push=pushConfig(env)
    const phone=env.WAYFOLK_PHONE_TRACKING==="enabled"
    const passive=phone&&env.WAYFOLK_PASSIVE_PHONE==="enabled"
    if(["nearbyPair","nearbyOff"].includes(input.op)){
      if(input.op==="nearbyPair"&&(!passive||!await cleanupReady(env.DB)||!await allowSearch(env.DB,uid,"nearbyPair")))return fail(403)
      const result=await pairNearby(env.DB,uid,input)
      return result?ok(result):fail(403)
    }
    if(input.op==="capabilities"){
      const healthy=await cleanupReady(env.DB)
      if(!healthy)await afterCommit(()=>expireOnAccess(env.DB))
      return ok({...(voiceAvailable(env)?{voice:true}:{}),places:!!env.WAYFOLK_GEOAPIFY_KEY,
        tracking:healthy&&env.WAYFOLK_TRIP_SHARING==="enabled",
        ...(healthy&&passive?{passive:true}:{}),...(phone?{phone:true}:{}),...(push?{pushKey:push.publicKey}:{})})
    }
    if(input.op==="routeStatus"&&input.posts===true){
      if(!await allowSearch(env.DB,uid,"postMatches"))return fail(429)
      const matches=await postMatches(env.DB,uid)
      await afterCommit(()=>recoverMatches(env.DB,push))
      return ok(matches)
    }
    if(["routeOn","routeOff","routeStatus"].includes(input.op)){
      if(input.op==="routeOn"&&!await allowSearch(env.DB,uid,"routeAlert"))return fail(403)
      const result=await routeAlert(env.DB,uid,input)
      return result?ok(result):fail(400)
    }
    if(input.op==="pushTest"){
      const result=await testPush(env.DB,uid,input.endpoint,push,Date.now(),input.delayed===true?afterCommit:undefined)
      return result?ok(result):fail(400)
    }
    if(["pushOn","pushOff","pushStatus","pushPreferences"].includes(input.op)){
      if(!push&&input.op!=="pushOff")return fail(503)
      const result=await subscription(env.DB,uid,input)
      return result?ok(result):fail(400)
    }
    if(["pair","deviceStatus","disconnect"].includes(input.op)){
      if(input.op==="pair"&&(!phone||!await canTrack()))return fail(503)
      if(input.op==="deviceStatus"&&(!phone||!await canTrack())){
        await manageDevice(env.DB,uid,{op:"disconnect",id:input.id})
        return ok({connected:false,pairing:false,paused:true})
      }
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
