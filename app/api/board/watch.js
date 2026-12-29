// Short, cancellable long polls across Worker instances. Never return a ride,
// membership, account, timestamp or location on the invalidation channel.
const lookup=`SELECT json_extract(payload,'$.revision') revision,
  json_extract(payload,'$.status') status FROM community_records AS trip INDEXED BY wf_trip_watch
  WHERE id GLOB 'rides/*' AND id='rides/'||?1 AND (json_extract(payload,'$.owner')=?2 OR json_extract(payload,'$.guest')=?2)
  AND EXISTS(SELECT 1 FROM community_records WHERE id='dir/'||json_extract(trip.payload,'$.p.gid')
    AND json_extract(payload,'$.status')='Approved')
  AND (SELECT json_extract(payload,'$.status') FROM community_records WHERE id GLOB 'links/*'
    AND json_extract(payload,'$.user')=?2 AND json_extract(payload,'$.gid')=json_extract(trip.payload,'$.p.gid')
    ORDER BY rowid LIMIT 1)='Confirmed'
  AND EXISTS(SELECT 1 FROM mobile_verification WHERE account=?2 AND verified_until>?3)
  AND json_extract(payload,'$.status') IN ('Pending','Confirmed')
  AND NOT coalesce(json_extract(payload,'$.archived'),0)
  AND json_extract(payload,'$.finishedAt') IS NULL`

function pause(signal){
  return new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);signal.removeEventListener("abort",done);resolve()}
    const timer=setTimeout(done,1400)
    signal.addEventListener("abort",done,{once:true})
    if(signal.aborted)done()
  })
}
export async function waitForTrip(db,account,input,signal,sleep=pause,checks=4){
  if(!/^[a-f0-9-]{36}$/i.test(input?.id)||!Number.isSafeInteger(input.revision)||input.revision<0||
    !["Pending","Confirmed"].includes(input.status))return 400
  for(let i=0;i<checks;i++){
    if(signal.aborted)return 204
    const row=await db.prepare(lookup).bind(input.id,account,Date.now()).first()
    // A missing row and a changed row both force a normal authorized read.
    if(!row||row.revision!==input.revision||row.status!==input.status)return 200
    if(i+1<checks)await sleep(signal)
  }
  return 204
}

// A bounded POST stream keeps the tab nonce and trip ID out of URLs.
// Only pulses and invalidations cross the wire. Every check re-runs the
// participant and verification predicates, even on a warm connection.
export async function tripStream(db,account,input,signal,viewer,sleep=pause){
  const local=new AbortController()
  const stop=AbortSignal.any([signal,local.signal])
  const check=()=>waitForTrip(db,account,input,stop,async()=>{},1)
  const initial=await check()
  const headers={"Cache-Control":"private, no-store, no-transform","X-Wayfolk-Viewer":viewer}
  if(initial!==204)return new Response(null,{status:initial,headers:{
    ...headers,...(initial===200?{"X-Wayfolk-Changed":"1"}:{})
  }})
  let ticks=0
  const stream=new ReadableStream({
    async pull(controller){
      if(ticks)await sleep(stop)
      if(stop.aborted){if(!local.signal.aborted)controller.close();return}
      const changed=ticks>0&&await check()===200
      if(local.signal.aborted)return
      if(!stop.aborted)controller.enqueue(Uint8Array.of(changed?1:0))
      if(changed||stop.aborted||++ticks>=13)controller.close()
    },
    cancel(){local.abort()}
  })
  return new Response(stream,{headers:{...headers,"Content-Type":"application/octet-stream"}})
}
