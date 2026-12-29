// Short, cancellable long polls across Worker instances. Never return a ride,
// membership, account, timestamp or location on the invalidation channel.
const lookup=`SELECT json_extract(payload,'$.revision') revision,
  json_extract(payload,'$.status') status FROM community_records
  WHERE id='rides/'||?1 AND (json_extract(payload,'$.owner')=?2 OR json_extract(payload,'$.guest')=?2)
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
export async function waitForTrip(db,account,input,signal,sleep=pause){
  if(!/^[a-f0-9-]{36}$/i.test(input?.id)||!Number.isSafeInteger(input.revision)||input.revision<0||
    !["Pending","Confirmed"].includes(input.status))return 400
  for(let i=0;i<4;i++){
    if(signal.aborted)return 204
    const row=await db.prepare(lookup).bind(input.id,account,Date.now()).first()
    // A missing row and a changed row both force a normal authorized read.
    if(!row||row.revision!==input.revision||row.status!==input.status)return 200
    if(i<3)await sleep(signal)
  }
  return 204
}
