import {eligible} from "./draft.js"
import {key} from "../../model.js"
import {publicPins} from "../../geo.js"
import {digest} from "../board/protocol.js"

// Only private, explicitly saved routes. No endpoint accepts raw GPS samples,
// provider results, trip history, names of other members or free-text feedback.
export async function personal(db,user,input,now=Date.now()){
  const {op,gid,slot,score,topic}=input
  const verified="EXISTS(SELECT 1 FROM mobile_verification WHERE account=?1 AND verified_until>?2)"
  if(op==="feedbackSave"){
    if(!Number.isInteger(score)||score<1||score>5||!["search","booking","pickup","reliability","other"].includes(topic))return null
    return db.prepare(`INSERT OR REPLACE INTO app_feedback(account,score,topic,updated)
      SELECT ?1,?3,?4,?2 WHERE ${verified} RETURNING score,topic`).bind(user,now,score,topic).first()
  }
  if(op==="feedbackRead")return await db.prepare(`SELECT score,topic FROM app_feedback WHERE account=?1 AND ${verified}`).bind(user,now).first()||{}
  if(op==="feedbackClear"){
    await db.prepare("DELETE FROM app_feedback WHERE account=?").bind(user).run()
    return {}
  }
  if(typeof gid!=="string"||!gid||gid.length>100)return null
  if(op!=="favourites"){
    if(!Number.isInteger(slot)||slot<0||slot>2)return null
    const id=await digest(["route",user,gid,slot])
    if(op==="favouriteRemove"){
      await db.prepare("DELETE FROM favourite_route WHERE id=? AND account=? AND gid=?").bind(id,user,gid).run()
    }else if(op==="favouriteSave"){
      const {from,to,pins,label}=input
      if(![from,to,label].every(x=>typeof x==="string"&&key(x)&&x.length<=50&&!/[\p{Cc}]/u.test(x))||
        label.length>24||key(from)===key(to))return null
      let details
      try{details={slot,label:label.trim(),start:from.trim(),end:to.trim(),...publicPins(pins,2)}}catch{return null}
      const result=await db.prepare(`INSERT OR REPLACE INTO favourite_route(id,account,gid,details)
        SELECT ?4,?1,?2,?5 WHERE ${eligible} RETURNING id`).bind(user,gid,now,id,JSON.stringify(details)).first()
      if(!result)return null
    }else return null
  }
  const {results}=await db.prepare(`SELECT details FROM favourite_route WHERE account=?1 AND gid=?2 AND ${eligible}`).bind(user,gid,now).all()
  return {routes:results.map(r=>JSON.parse(r.details)).sort((a,b)=>a.slot-b.slot)}
}
