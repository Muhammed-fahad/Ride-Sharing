import {publicPins} from "../../geo.js"

// One explicit save per verified account. Save no device fix, provider
// response, profile, history or consent settings.
export const eligible=`EXISTS(SELECT 1 FROM community_records WHERE id='dir/'||?2 AND json_extract(payload,'$.status')='Approved')
  AND (SELECT json_extract(payload,'$.status') FROM community_records WHERE id GLOB 'links/*'
    AND json_extract(payload,'$.user')=?1 AND json_extract(payload,'$.gid')=?2 ORDER BY rowid LIMIT 1)='Confirmed'
  AND EXISTS(SELECT 1 FROM mobile_verification WHERE account=?1 AND verified_until>?3)`

export async function searchDraft(db,user,{op,gid,query,pins},now=Date.now()){
  if(typeof gid!=="string"||!gid||gid.length>100)return null
  if(op==="draftClear"){
    await db.prepare("DELETE FROM search_draft WHERE account=? AND gid=?").bind(user,gid).run()
    return {saved:false}
  }
  if(op==="draftRead"){
    const row=await db.prepare(`SELECT data FROM search_draft WHERE account=?1 AND gid=?2 AND expires>?3 AND ${eligible}`)
      .bind(user,gid,now).first()
    return {saved:!!row,...(row?{draft:JSON.parse(row.data)}:{})}
  }
  if(op!=="draftSave"||!query)return null
  const {from,to,date,time,kind}=query
  if(![from,to].every(s=>typeof s==="string"&&s.length<=50)||!(from.trim()||to.trim())||
    !["offer","request"].includes(kind)||typeof date!=="string"||typeof time!=="string"||
    !/^\d{4}-\d\d-\d\d$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return null
  let draft
  try{draft={from,to,date,time,kind,...publicPins(pins,2)}}catch{return null}
  const row=await db.prepare(`INSERT OR REPLACE INTO search_draft(account,gid,data,expires)
    SELECT ?1,?2,?4,?3+1800000 WHERE ${eligible} RETURNING expires`)
    .bind(user,gid,now,JSON.stringify(draft)).first()
  return row?{saved:true}:null
}
