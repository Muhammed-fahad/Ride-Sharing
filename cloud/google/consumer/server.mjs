// Cloud Run IAM verifies the Pub/Sub invoker before this process. Only the
// dedicated subscription may invoke /events. Reject unexpected fields.
import {createServer} from "node:http"
import {pathToFileURL} from "node:url"

export function decode(envelope,subscription,now=Date.now()){
  if(!subscription||envelope?.subscription!==subscription)return null
  const data=envelope?.message?.data
  if(typeof data!=="string"||data.length>512)return null
  let row
  try{ row=JSON.parse(Buffer.from(data,"base64").toString("utf8")) }catch{return null}
  if(!row||Object.keys(row).sort().join()!=="created,id,kind,version"||row.version!==1||
     typeof row.id!=="string"||!/^[a-f0-9]{32}$/.test(row.id)||
     !["hold","confirmed","released","ledger"].includes(row.kind)||
     !Number.isSafeInteger(row.created)||row.created<now-7*86400000||row.created>now+60000)return null
  return row
}

export async function persist(event,project,send=fetch){
  const auth=await send("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    {headers:{"Metadata-Flavor":"Google"},redirect:"error",signal:AbortSignal.timeout(2000)})
  if(!auth.ok)throw Error("identity")
  const {access_token}=await auth.json()
  if(!access_token)throw Error("identity")
  const url="https://firestore.googleapis.com/v1/projects/"+project+"/databases/wayfolk-dev/documents/signals?documentId="+event.id
  const fields={kind:{stringValue:event.kind},created:{timestampValue:new Date(event.created).toISOString()},
    expires:{timestampValue:new Date(event.created+30*86400000).toISOString()}}
  const response=await send(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(4000),
    headers:{Authorization:"Bearer "+access_token,"Content-Type":"application/json"},body:JSON.stringify({fields})})
  if(response.ok)return "created"
  if(response.status===409&&(await response.json()).error?.status==="ALREADY_EXISTS")return "duplicate"
  throw Error("persistence")
}

export function service(env,write=persist){
  return createServer(async(req,res)=>{
    const end=status=>{res.writeHead(status,{"Cache-Control":"no-store"});res.end()}
    if(req.url!=="/events"||req.method!=="POST")return end(404)
    if(!req.headers["content-type"]?.startsWith("application/json"))return end(415)
    let row
    try{
      const chunks=[]
      let length=0
      for await(const chunk of req){
        length+=chunk.length
        if(length>8192)return end(413)
        chunks.push(chunk)
      }
      row=decode(JSON.parse(Buffer.concat(chunks).toString("utf8")),env.SUBSCRIPTION)
    }catch{return end(400)}
    if(!row)return end(400)
    try{
      await write(row,env.PROJECT_ID)
      return end(204)
    }catch{return end(503)}
  })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.env.SUBSCRIPTION||!process.env.PROJECT_ID)throw Error("Missing runtime configuration")
  service(process.env).listen(Number(process.env.PORT||8080),"0.0.0.0")
}
