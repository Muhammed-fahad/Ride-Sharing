// Invalidations never modify UI state directly. Existing periodic reads remain
// the recovery path when long polling is throttled, suspended or unavailable.
export async function watchTrip(request,trip,signal,refresh,pulse=()=>{}){
  if(!Number.isSafeInteger(trip?.revision)||!trip.id)return
  try{
    const reply=await request("/api/board",{
      method:"POST",cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(21000)]),
      headers:{"content-type":"application/json","x-wayfolk":"1","X-Wayfolk-Watch":"1","X-Wayfolk-Stream":"1"},
      body:JSON.stringify({id:trip.id,status:trip.status,revision:trip.revision})
    })
    if(signal.aborted||reply.status!==200)return
    if(reply.headers.get("X-Wayfolk-Changed")==="1")return refresh()
    if(reply.headers.get("content-type")!=="application/octet-stream")return
    const reader=reply.body.getReader()
    try{
      while(!signal.aborted){
        const {done,value}=await reader.read()
        if(done||signal.aborted)break
        if(value.includes(1))return refresh()
        if(value.length&&value.every(byte=>byte===0))pulse()
      }
    }finally{await reader.cancel()}
  }catch{ /* polling remains active */ }
}
