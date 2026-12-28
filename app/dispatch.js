import {departure} from "./model.js"

const capacity=4096
function validId(id){
  return typeof id==="string" && id.length<=128 && id.trim().length>0
}

function expiresAt(row){
  if(row.kind!=="request"||!validId(row.viaGroup?.gid)||row.mine||row.joined||
     row.archived||row.past||row.status||row.guest||row.pendingUntil!=null||
     !Number.isSafeInteger(row.revision)||row.revision<0||
     typeof row.date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(row.date)||
     typeof row.time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time))return null
  const expiry=departure(row)
  // Reject normalized invalid calendar dates such as February 30.
  if(!Number.isFinite(expiry)||new Date(row.date).toISOString().slice(0,10)!==row.date)return null
  return expiry
}

// One instance per foreground Drive session. Feed ONLY current, authorized
// driverMatches results. A scope marker is a sanity check, not authorization.
// Keep across transient failures. Drop the closure on session or account exit.
export function createDispatch(groupId){
  const seen=new Map()
  let lastNow=0
  return (matches,now)=>{
    const counts={fresh:0,rematched:0}
    if(!Array.isArray(matches)||!Number.isSafeInteger(now)||now<lastNow||now>8640000000000000)return counts
    lastNow=now
    for(const [id,entry] of seen)if(entry.expiry<=now)seen.delete(id)

    // Coalesce repeated rows before alerting. Contradictory snapshots must
    // never turn a stale open row into an alert for a held or closed request.
    const batch=new Map()
    for(const row of matches){
      if(groupId!==undefined&&(!validId(groupId)||row?.viaGroup?.gid!==groupId||row?.p?.gid!==groupId))continue
      const id=row?.id
      if(!validId(id))continue
      const expiry=expiresAt(row)
      const previous=batch.get(id)
      if(previous===null)continue
      if(!previous&&batch.size>=capacity)continue
      if(!expiry||expiry<=now||previous&&(previous.expiry!==expiry||previous.revision!==row.revision)){
        batch.set(id,null)
      }else batch.set(id,{revision:row.revision,expiry})
    }
    for(const [id,entry] of batch){
      if(!entry)continue
      const previous=seen.get(id)
      if(previous){
        if(previous.revision>=entry.revision)continue
        counts.rematched++
      }else if(seen.size>=capacity)continue // Never evict live deduplication keys.
      seen.set(id,entry)
      counts.fresh++
    }
    return counts
  }
}
