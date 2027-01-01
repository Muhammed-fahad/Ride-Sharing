import {pollNearby} from "./nearby.js"
import {validTracker} from "../../domain/responses.ts"
import {observe} from "../telemetry.js"
import {env} from "cloudflare:workers"
import {submitDevice} from "./session.js"

export function POST(req){return observe("tracker",()=>serve(req))}

async function serve(req){
  const deny=()=>new Response(null,{status:403,headers:{"Cache-Control":"no-store"}})
  if(req.headers.get("x-wayfolk-device")!=="1"||req.headers.has("origin")||
    !/^application\/json(;|$)/i.test(req.headers.get("content-type")||"")||
    Number(req.headers.get("content-length"))>512)return deny()
  try{
    const raw=await req.text()
    if(raw.length>512)return deny()
    const input=JSON.parse(raw)
    const data=await (["nearbyClaim","nearbyStop","nearbyFix"].includes(input?.op)?pollNearby:submitDevice)(env,input)
    return data&&validTracker(input.op,data)?Response.json(data,{headers:{"Cache-Control":"no-store"}}):deny()
  }catch(error){return error instanceof SyntaxError?deny():new Response(null,{status:503})}
}
