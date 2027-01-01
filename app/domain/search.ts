// Read-only filters have no authority over membership or the booking lifecycle.
type Fields=Record<string,unknown>
const object=(v:unknown):v is Fields=>!!v&&typeof v==="object"&&!Array.isArray(v)
const bounded=(v:unknown)=>typeof v==="string"&&v.length<=50
export function searchOptions(input:Fields){
  const {query:q,pickupNames,filters,activityOnly,alternatives,checkBooking}=input
  if(q!=null){
    if(!object(q))return false
    for(const k of ["from","to","via","date","time","kind","mode","vehicle"])
      if(q[k]!==undefined&&!bounded(q[k]))return false
    if(q.gid!==undefined&&(typeof q.gid!=="string"||q.gid.length>128))return false
    if(q.mode!==undefined&&q.mode!=="road"&&q.mode!=="nearby"&&q.mode!=="route")return false
    if(q.mode==="nearby"&&(!Array.isArray(q.area)||q.area.length!==2||!q.area.every(Number.isFinite)||
      Math.abs(q.area[0])>90||Math.abs(q.area[1])>180||!Number.isSafeInteger(q.fixAt)||
      ![1,2,5].some(n=>n===q.radius)))return false
  }
  if(activityOnly===true&&q!=null)return false
  if(checkBooking!==undefined&&typeof checkBooking!=="string")return false
  if(alternatives!==true)return filters===undefined&&pickupNames===undefined
  if(!object(q)||q.kind!=="offer"||q.mode)return false
  if(pickupNames!==undefined&&(!Array.isArray(pickupNames)||pickupNames.length>3||!pickupNames.every(bounded)))return false
  if(filters===undefined)return true
  if(!object(filters))return false
  return Object.entries(filters).every(([key,v])=>{
    if(key==="directOnly"||key==="space")return typeof v==="boolean"
    if(key==="vehicle")return v==="Any vehicle"||v==="Car"||v==="Bike"
    if(key==="price")return typeof v==="string"?/^\d{0,3}$/.test(v):Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<=999
    return key==="maxDetourMinutes"&&(v==null||[0,5,10,15,30].some(n=>n===v))
  })
}
