import {access} from "./position.js"
import {chatText} from "../../chat-text.js"

export async function chat(db,user,{op,id,token,body},now=Date.now()){
  const valid=value=>typeof value==="string"&&/^[a-f0-9-]{36}$/.test(value)
  if(!valid(id))return null
  const query=(sql,...args)=>db.prepare(access+sql).bind(id,user,now,...args)
  if(op==="chatSend"){
    const text=chatText(body)
    if(!text||!valid(token))return null
    const sent=await query(`INSERT OR IGNORE INTO trip_message(id,ride,sender,body,created,expires)
      SELECT ?4,?1,?2,?5,?3,min(?3+900000,finish) FROM allowed
      WHERE NOT EXISTS(SELECT 1 FROM trip_message WHERE ride=?1 AND sender=?2 AND created>?3-3000)
      RETURNING id`,token,text).first()
    if(sent)return {sent:true}
    const prior=await query(`SELECT EXISTS(SELECT 1 FROM trip_message WHERE id=?4 AND ride=?1
      AND sender=?2 AND body=?5 AND expires>?3) AS sent FROM allowed`,token,text).first()
    return prior?{sent:!!prior.sent}:null
  }
  if(op!=="chatRead")return null
  const {results}=await query(`SELECT body,sender=?2 AS mine,expires-?3 AS remaining FROM allowed
    LEFT JOIN (SELECT body,sender,expires,created FROM trip_message WHERE ride=?1 AND expires>?3
      ORDER BY created DESC LIMIT 30) ON 1=1 ORDER BY created`).all()
  return results.length?{messages:results.filter(m=>m.body)}:null
}
