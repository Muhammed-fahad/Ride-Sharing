import {coarsePoint} from "../../geo.js"

// Check the segment, both memberships and the clock inside each statement.
// No location is returned to search, group managers or the parent offer.
export const access=`WITH segment AS (
 SELECT json_extract(payload,'$.owner') owner,json_extract(payload,'$.guest') guest,
 json_extract(payload,'$.p.gid') gid,json_extract(payload,'$.kind') kind,
 unixepoch(json_extract(payload,'$.date')||'T'||json_extract(payload,'$.time')||':00+05:30')*1000 start,
 json_extract(payload,'$.durationMinutes')*60000 duration
 FROM community_records WHERE id='rides/'||?1
 AND json_extract(payload,'$.status')='Confirmed'
 AND json_extract(payload,'$.parentRide') IS NOT NULL
 AND json_extract(payload,'$.finishedAt') IS NULL
 AND NOT coalesce(json_extract(payload,'$.archived'),0)
 AND json_extract(payload,'$.peer.gid')=json_extract(payload,'$.p.gid')
), allowed AS (
 SELECT CASE kind WHEN 'offer' THEN owner ELSE guest END AS driver,
 CASE kind WHEN 'offer' THEN guest ELSE owner END AS rider,start+duration AS finish
 FROM segment WHERE kind IN ('offer','request') AND owner!=guest
 AND NOT EXISTS (SELECT 1 FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind')='block'
 AND json_extract(payload,'$.user') IN (segment.owner,segment.guest) AND json_extract(payload,'$.target') IN (segment.owner,segment.guest))
 AND ?2 IN (owner,guest) AND ?3>=start-900000 AND ?3<start+duration
 AND EXISTS(SELECT 1 FROM community_records WHERE id='dir/'||segment.gid AND json_extract(payload,'$.status')='Approved')
 AND (SELECT json_extract(payload,'$.status') FROM community_records WHERE id GLOB 'links/*'
 AND json_extract(payload,'$.gid')=segment.gid AND json_extract(payload,'$.user')=segment.owner ORDER BY rowid LIMIT 1)='Confirmed'
 AND (SELECT json_extract(payload,'$.status') FROM community_records WHERE id GLOB 'links/*'
 AND json_extract(payload,'$.gid')=segment.gid AND json_extract(payload,'$.user')=segment.guest ORDER BY rowid LIMIT 1)='Confirmed'
 AND (SELECT count(*) FROM mobile_verification WHERE account IN (segment.owner,segment.guest) AND verified_until>?3)=2
) `

export async function position(db,user,{op,id,session,point,sampled,routeConsent},now=Date.now(),replacement){
  if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id))return null
  const query=(sql,...args)=>db.prepare(access+sql).bind(id,user,now,...args).first()
  if(op==="stop"){
    if(typeof session!=="string")return null
    await db.prepare("DELETE FROM trip_fix WHERE ride=? AND driver=? AND session=?").bind(id,user,session).run()
    return {stopped:true}
  }
  if(op==="claim"&&replacement?.startsWith("phone:")&&session?.startsWith("pair:")){
    return query(`UPDATE trip_fix SET session=?5,expires=min(?3+45000,(SELECT finish FROM allowed))
      WHERE ride=?1 AND driver=?2 AND session=?4 AND expires>?3
      AND (driver,rider) IN (SELECT driver,rider FROM allowed) RETURNING expires`,session,replacement)
  }
  if(op==="begin"){
    const token=replacement??crypto.randomUUID()
    await db.prepare("DELETE FROM trip_fix WHERE expires<=?").bind(now).run()
    return query(`INSERT OR REPLACE INTO trip_fix(ride,session,driver,rider,sampled,expires,route_consent)
      SELECT ?1,?4,driver,rider,0,min(finish,?3+?6),?5 FROM allowed WHERE driver=?2 RETURNING session`,token,routeConsent===true?1:0,replacement?120000:45000)
  }
  if(op==="fix"){
    if(typeof session!=="string"||!Number.isSafeInteger(sampled)||sampled>now+1000||sampled<now-15000||
       !Array.isArray(point)||point.length!==2)return null
    let lat,lng
    try{[lat,lng]=coarsePoint(...point)}catch{return null}
    return query(`UPDATE trip_fix SET lat=?5,lng=?6,sampled=?7,expires=min(?7+45000,(SELECT finish FROM allowed))
      WHERE ride=?1 AND session=?4 AND driver=?2 AND expires>?3 AND sampled<?7
      AND (driver,rider) IN (SELECT driver,rider FROM allowed) RETURNING expires`,
      session,Math.round(lat*1000),Math.round(lng*1000),sampled)
  }
  if(op!=="watch")return null
  const row=await query(`SELECT lat,lng,expires,route_consent FROM allowed a LEFT JOIN trip_fix f
    ON f.ride=?1 AND f.driver=a.driver AND f.rider=a.rider AND f.expires>?3 WHERE a.rider=?2`)
  return row && (row.lat==null?{point:null}:{point:[row.lat/1000,row.lng/1000],ttl:row.expires-now,...(row.route_consent===1?{routeConsent:true}:{})})
}
