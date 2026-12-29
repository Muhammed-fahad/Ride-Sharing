// Inject a short-lived Google access-token source in a future authorized
// relay. No application code reads a key file or publishes by default.
export function publisher(project,token,send=fetch){
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)||typeof token!=="function")throw Error("Invalid publisher")
  return async rows=>{
    if(!Array.isArray(rows)||!rows.length||rows.length>50)throw Error("Invalid batch")
    const messages=rows.map(({id,created,kind,version})=>{
      if(typeof id!=="string"||!/^[a-f0-9]{32}$/.test(id)||version!==1||
        !Number.isSafeInteger(created)||!["hold","confirmed","released","ledger"].includes(kind))throw Error("Invalid event")
      return {data:btoa(JSON.stringify({id,created,kind,version}))}
    })
    const auth=await token()
    if(!auth)throw Error("Publisher identity unavailable")
    const response=await send("https://pubsub.googleapis.com/v1/projects/"+project+"/topics/wayfolk-dev-events:publish",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
      headers:{Authorization:"Bearer "+auth,"Content-Type":"application/json"},body:JSON.stringify({messages})})
    if(!response.ok||(await response.json()).messageIds?.length!==rows.length)throw Error("Delivery uncertain")
  }
}
