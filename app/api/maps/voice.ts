type VoiceEnv={DB:D1Database;WAYFOLK_TURN_URL:string;WAYFOLK_TURN_SECRET:string}
type VoiceInput={op:string;id:string;token?:string;sdp?:string}
import {access} from "./position.js"
import {requestKey} from "../board/protocol.js"

// Issue short-lived coturn credentials only to verified trip participants.
export function voiceAvailable(env:VoiceEnv){
  return /^turns:[a-z0-9.-]+:\d{1,5}\?transport=tcp$/i.test(env.WAYFOLK_TURN_URL)&&
    typeof env.WAYFOLK_TURN_SECRET==="string"&&env.WAYFOLK_TURN_SECRET.length>=32
}
async function relay(env:VoiceEnv,until:number){
  const bytes=new TextEncoder()
  const key=await crypto.subtle.importKey("raw",bytes.encode(env.WAYFOLK_TURN_SECRET),
    {name:"HMAC",hash:"SHA-1"},false,["sign"])
  const username=Math.floor(until/1000)+":"+crypto.randomUUID()
  const mac=await crypto.subtle.sign("HMAC",key,bytes.encode(username))
  return {urls:env.WAYFOLK_TURN_URL,username,credential:btoa(String.fromCharCode(...new Uint8Array(mac)))}
}

// Audio only. Reject incomplete descriptions and non-relay ICE candidates.
export function validVoice(s:unknown){
  if(typeof s!=="string"||s.length>10000||!s.startsWith("v=0\r\n"))return false
  const lines=s.split(/\r\n|\r|\n/)
  const media=lines.filter(l=>l.startsWith("m="))
  const candidates=lines.filter(l=>l.startsWith("a=candidate:"))
  return media.length===1&&media[0].startsWith("m=audio ")&&candidates.length>0&&
    candidates.every(l=>/^a=candidate:\S+ \d+ (udp|tcp) \d+ \S+ \d+ typ relay( |$)/i.test(l))
}

export async function voice(env:VoiceEnv,user:string,{op,id,token,sdp}:VoiceInput,now=Date.now()){
  if(!voiceAvailable(env)||typeof id!=="string"||!requestKey.test(id))return null
  const query=<T=Record<string,unknown>>(sql:string,...args:unknown[])=>env.DB.prepare(access+sql).bind(id,user,now,...args).first<T>()
  if(op==="voiceRelay"){
    const row=await query<{finish:number}>("SELECT finish FROM allowed")
    return row?await relay(env,Math.min(row.finish,now+240000)):null
  }
  if(op==="voicePoll"){
    const row=await query(`SELECT token,caller=?2 mine,CASE WHEN caller=?2 THEN answer ELSE offer END sdp,
      answer IS NOT NULL connected,min(expires,finish)-?3 ttl FROM allowed
      LEFT JOIN trip_call ON ride=?1 AND expires>?3`)
    return row?row.token?row:{idle:true}:null
  }
  if(typeof token!=="string"||!requestKey.test(token))return null
  if(op==="voiceEnd")return query(`DELETE FROM trip_call WHERE ride=?1 AND token=?4
    AND EXISTS(SELECT 1 FROM allowed) RETURNING 1 ended`,token)
  if(!validVoice(sdp))return null
  if(op==="voiceOffer")return query(`INSERT INTO trip_call(ride,token,caller,offer,expires)
    SELECT ?1,?4,?2,?5,min(finish,?3+45000) FROM allowed WHERE 1
    ON CONFLICT(ride) DO UPDATE SET token=?4,caller=?2,offer=?5,answer=NULL,expires=excluded.expires
    WHERE trip_call.expires<=?3 RETURNING token`,token,sdp)
  if(op==="voiceAnswer")return query(`UPDATE trip_call SET answer=?5,expires=min(?3+120000,(SELECT finish FROM allowed))
    WHERE ride=?1 AND token=?4 AND caller!=?2 AND answer IS NULL AND expires>?3
    AND EXISTS(SELECT 1 FROM allowed) RETURNING token`,token,sdp)
  return null
}
