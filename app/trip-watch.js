// Invalidations never modify UI state directly. Existing periodic reads remain
// the recovery path when long polling is throttled, suspended or unavailable.
export async function watchTrip(request,trip,signal,refresh){
  if(!Number.isSafeInteger(trip?.revision)||!trip.id)return
  try{
    const reply=await request("/api/board",{
      method:"POST",cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(5500)]),
      headers:{"content-type":"application/json","x-wayfolk":"1","X-Wayfolk-Watch":"1"},
      body:JSON.stringify({id:trip.id,status:trip.status,revision:trip.revision})
    })
    if(!signal.aborted&&reply.status===200&&reply.headers.get("X-Wayfolk-Changed")==="1")refresh()
  }catch{ /* polling remains active */ }
}
