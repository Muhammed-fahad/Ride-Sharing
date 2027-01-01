// A private, single-operator companion process. No application routes or database access.
import {createServer} from "node:http"
import {randomBytes,timingSafeEqual} from "node:crypto"
import {pathToFileURL} from "node:url"
import {incidentRouter} from "./alerts.mjs"
import {decode,readLines,report} from "./metrics.mjs"
import {dashboard} from "./dashboard.mjs"

const lifetime=300000
export function windowFeed(now=Date.now) {
  const route=incidentRouter(),started=now()
  const rows=new Map()
  let seq=0,lastHttp=null,lastCleanup=null,dropped=null,ended=false
  function expire(){
    const cutoff=now()-lifetime
    for(const [key,row] of rows){
      if(row.time>cutoff)break
      rows.delete(key)
    }
  }
  function push(line){
    if(ended)return
    const event=decode(line)
    // Never store rejected input or arbitrary log text, even temporarily in the window.
    const time=now()
    if(event?.event==="wayfolk.http")lastHttp=time
    if(event?.event==="wayfolk.cleanup"&&event.signal==="ok")lastCleanup=time
    expire()
    if(rows.size>=8192){
      rows.delete(rows.keys().next().value)
      dropped=time
    }
    rows.set(++seq,{time,line:event?JSON.stringify(event):null})
  }
  async function render(){
    expire()
    const age=lastHttp===null?null:Math.floor((now()-lastHttp)/1000)
    const state=ended?"Stream closed":age===null?"Waiting for HTTP":age>=90?"No recent HTTP":"Receiving HTTP"
    const warning=dropped!==null && now()-dropped<lifetime
    const note=age===null?"No HTTP samples yet.":"Last HTTP received "+age+" seconds ago."
    const cleanup=ended||lastCleanup===null?"Cleanup unverified":
      now()-lastCleanup>=150000?"Cleanup overdue":"Recent cleanup signal"
    const html=await dashboard(Array.from(rows.values(),r=>r.line),true)
    return html.replace("<title>",'<meta http-equiv="refresh" content="15"><title>')
      .replace("</h1>",`</h1><p role="status"><b>${state}</b> · ${note} Refreshes every 15 seconds.</p>
      ${warning?"<p><b>Incomplete window. Older events were dropped.</b></p>":""}
      <p><b>${cleanup}</b> · Verify the database heartbeat before enabling sharing.</p>
      <p>Receipt time only. A replay can look current. A quiet stream does not prove an outage.</p>`)
  }
  async function incidents(acknowledged=[]){
    expire()
    const at=now()
    const summary=await report(Array.from(rows.values(),r=>r.line))
    summary.cleanupOverdue=at-(lastCleanup??started)>=150000
    summary.overflow ||= dropped!==null && at-dropped<lifetime
    return route(summary,at,acknowledged)
  }
  return {push,expire,render,incidents,end(){ended=true}}
}

export function operatorServer(feed,password,audit){
  if(!/^[a-f0-9]{64}$/.test(password??""))throw new Error("Missing operator key")
  const expected=Buffer.from("Basic "+Buffer.from("ops:"+password).toString("base64"))
  const server=createServer(async(req,res)=>{
    res.setHeader("Cache-Control","private, no-store")
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader("Referrer-Policy","no-referrer")
    res.setHeader("X-Content-Type-Options","nosniff")
    function reject(code){
      audit("denied")
      res.writeHead(code).end()
    }
    const site=req.headers["sec-fetch-site"]
    if(req.headers.host!=="127.0.0.1:"+server.address()?.port ||
       (site && !["same-origin","none"].includes(site)))return reject(403)
    if(req.url!=="/"||req.method!=="GET")return reject(404)
    const provided=Buffer.from(req.headers.authorization??"")
    if(provided.length!==expected.length||!timingSafeEqual(provided,expected)){
      res.setHeader("WWW-Authenticate",'Basic realm="Wayfolk development"')
      return reject(401)
    }
    try{
      const page=await feed.render()
      audit("view")
      res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(page)
    }catch{
      audit("failed")
      res.writeHead(503).end()
    }
  })
  return server
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.stderr.isTTY)throw new Error("A private interactive terminal is required")
  const key=randomBytes(32).toString("hex")
  const feed=windowFeed()
  const server=operatorServer(feed,key,action=>console.error(new Date().toISOString(),action))
  server.listen(0,"127.0.0.1",()=>{
    console.error("Open http://127.0.0.1:"+server.address().port+"/ in a private browser window.")
    console.error("User ops · temporary password",key)
  })
  setInterval(async()=>{
    for(const decision of await feed.incidents())console.error(JSON.stringify(decision))
  },15000).unref()
  try{
    for await(const line of readLines(process.stdin))feed.push(line)
  }finally{feed.end()}
}
