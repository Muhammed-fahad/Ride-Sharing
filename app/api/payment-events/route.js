import {drain} from "../events.js"
import {afterCommit} from "../background.js"
import {observe} from "../telemetry.js"
import {env} from "cloudflare:workers"
import {event} from "../board/settlement.js"

export function POST(req){return observe("payment",()=>serve(req))}

async function serve(req){
  const size=Number(req.headers.get("content-length"))
  if(!size||size>65536)return new Response(null,{status:413})
  try{
    const raw=await req.arrayBuffer()
    const ok=raw.byteLength===size&&await event(env,raw,req.headers.get("x-razorpay-signature"))
    if(ok)await afterCommit(()=>drain(env.DB))
    return new Response(null,{status:ok?204:403})
  }catch{return new Response(null,{status:503})}
}
