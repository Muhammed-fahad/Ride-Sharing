// Local only. Never accept a target URL, credentials or a caller-selected stage.
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {Miniflare} from "./local-runtime.mjs"
import {serveBoard,readState} from "../app/api/board/store.js"
import {sync} from "../app/directory.js"
import {day} from "../app/model.js"

import {request as httpRequest} from "node:http"
import {monitorEventLoopDelay} from "node:perf_hooks"
// Hit the real HTTP entry point on a private ephemeral loopback socket.
// Avoid Miniflare's Node object proxy for every fetch and response stream.
function send(url,headers,body){
  return new Promise((resolve,reject)=>{
    const req=httpRequest(url,{method:"POST",headers},res=>{
      const chunks=[]
      res.on("error",reject)
      res.on("data",chunk=>chunks.push(chunk))
      res.on("end",()=>resolve({
        status:res.statusCode,elapsed:res.headers["x-fixture-elapsed"],
        json:()=>JSON.parse(Buffer.concat(chunks).toString("utf8"))
      }))
    })
    req.on("error",reject)
    req.setTimeout(10000,()=>req.destroy(Error("Local HTTP timeout")))
    req.end(body)
  })
}
import {build} from "esbuild"
const bridge=process.argv.includes("--bridge")
const bundle=await build({entryPoints:["tests/capacity-worker.js"],bundle:true,write:false,format:"esm",platform:"neutral",external:["node:*"]})
async function stage(n,sustained=false,concurrency=n,seed=12){
  const runtime=new Miniflare({unsafeDirectSockets:[{host:"127.0.0.1",port:0}],modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-01-01",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"]})
  const delay=monitorEventLoopDelay({resolution:10})
  try{
    const db=await runtime.getD1Database("DB")
    for(const file of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())
      for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
        if(sql.trim())await db.prepare(sql.trim()).run()
    const url=new URL("/api/board",await runtime.unsafeGetDirectURL())
    assert.equal(url.hostname,"127.0.0.1")
    assert.equal(url.protocol,"http:")
    const members=Array.from({length:n},(_,i)=>"fixture"+i)
    const group=i=>i%5===4?"other":"office"
    const state={users:Object.fromEntries(members.map(name=>[name,{name}])),
      links:members.map((user,i)=>({user,id:user,gid:group(i),status:"Confirmed"})),
      dir:["office","other"].map(id=>({id,co:id,type:"Club",area:"Zone",aliases:[],status:"Approved"})),
      flags:[],rides:[]}
    sync(state)
    const base={kind:"offer",limit:0,start:"A",end:"B",point:"Gate",vehicle:"Bike",
      durationMinutes:30,cost:0,date:day(2)}
    const rows=[]
    function put(id,value){
      rows.push([id,JSON.stringify(value)])
    }
    put("head","initial")
    for(const type of ["links","dir"])for(const row of state[type])put(type+"/"+row.id,row)
    members.forEach((user,i)=>{
      put("users/"+user,state.users[user])
      put("trust/d"+i,{kind:"driver",id:"d"+i,user,status:"Approved",vehicle:"Bike",expires:Date.now()+86400000*14})
      for(let j=0;j<seed;j++){
        const id="seed"+i+"x"+j
        put("rides/"+id,{...base,owner:user,id,time:String(j+12-seed).padStart(2,"0")+":00",
          p:{...state.users[user].groups[0],name:user},revision:0})
      }
    })
    // Keep setup outside the timed workload and avoid thousands of live D1
    // proxy handles. Preserve row order and the exact serialized payloads.
    const insert=db.prepare(`INSERT INTO community_records(id,payload)
      SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]')
      FROM json_each(?1) ORDER BY key`)
    while(rows.length){
      const chunk=rows.splice(0,40)
      const result=await insert.bind(JSON.stringify(chunk)).run()
      assert.equal(result.meta.changes,chunk.length)
    }
    assert.equal((await db.prepare("SELECT count(*) AS total FROM community_records").first()).total,
      3+n*(3+seed))
    const elapsed={},samples={}, keys=members.map(()=>crypto.randomUUID())
    // The original 12-round workload always runs first. The follow-up
    // rotates writers and replays exactly the same key, time and account.
    const rounds=sustained?20:12
    const expected=[]
    async function request(i,op,round){
      const time=sustained?(12+Math.floor(round/2))+":00":"21:00"
      if(op==="post"){
        keys[i]=crypto.randomUUID()
        expected.push([members[i],time])
      }
      const write=op==="post"||op==="replay"
      const body=write?{...base,op:"post",activeId:group(i),time}:
        op==="activity"?{op:"read",activityOnly:true}:
        {op:"read",query:{gid:group(i),kind:"offer",date:base.date,time:"10:00",from:"A",to:"B"}}
      const headers={fixture:members[i],"x-wayfolk":"1",...(write?{"Idempotency-Key":keys[i]}:{})}
      const payload=JSON.stringify(body)
      const start=performance.now()
      const res=bridge?await serveBoard(new Request(url,{method:"POST",headers,body:payload}),db,{userId:members[i]},false):
        await send(url,headers,payload)
      const data=await res.json()
      assert.equal(res.status,200,op+" failed")
      if(op==="activity")assert.ok(Array.isArray(data.events))
      else {
        assert.ok(data.rides.every(r=>r.p.gid===group(i)))
        if(write)assert.equal(data.me.name,members[i])
        else assert.ok(data.rides.some(r=>!r.mine&&r.start==="A"&&r.end==="B"))
      }
      ;(samples[op]??=[]).push(performance.now()-start)
      if(!bridge)(elapsed[op]??=[]).push(Number(res.elapsed))
    }
    const summary={}
    async function verifyWrites(){
      const {state:final}=await readState(db)
      assert.equal(final.rides.length,n*seed+expected.length)
      for(const [owner,time] of expected)
        assert.equal(final.rides.filter(r=>r.owner===owner&&r.time===time).length,1)
      return expected.length
    }
    const timing=[]
    delay.enable()
    for(let round=0;round<rounds;round++){
      delay.reset()
      const started=performance.now(),cpu=process.cpuUsage()
      const results=[]
      for(let offset=0;offset<n;offset+=concurrency){
        const wave=members.slice(offset,offset+concurrency).map((_,slot)=>{
          const i=offset+slot
          const writer=sustained?i%5===Math.floor(round/2)%5:round<2&&i%10===0
          return request(i,writer?(round%2?"replay":"post"):(i+round)%4===0?"activity":"search",round)
        })
        results.push(...await Promise.allSettled(wave))
        if(results.some(r=>r.status==="rejected"))break
      }
      const used=process.cpuUsage(cpu)
      timing.push({round:round+1,wallMs:Math.ceil(performance.now()-started),
        clientCpuMs:Math.ceil((used.user+used.system)/1000),clientLoopMaxMs:Math.ceil(delay.max/1e6)})
      const failures=results.filter(r=>r.status==="rejected")
      if(failures.length){console.log({n,round,failed:failures.length});throw failures[0].reason}
      for(const [op,values] of Object.entries(samples)){
        values.sort((a,b)=>a-b)
        const p=q=>Math.ceil(values[Math.ceil(q*values.length)-1])
        summary[op]={count:values.length,p50:p(.5),p95:p(.95),max:p(1)}
        if(!bridge)summary[op].isolateP95=[...elapsed[op]].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]
      }
      const exceeded=Object.keys(summary).filter(op=>summary[op].p95>=(["post","replay"].includes(op)?1500:300))
      if(exceeded.length){
        // Inspect completed intents even on a latency stop. Send no more traffic.
        const checked=await verifyWrites()
        console.log(JSON.stringify({n,concurrency,seed,round,sustained,summary,checked,exceeded,timing}))
        throw Error(exceeded.join(", ")+" exceeded latency gate")
      }
    }
    assert.equal(expected.length,sustained?n*2:n/10)
    await verifyWrites()
    if(sustained)for(const op of ["search","activity","post","replay"])assert.ok(summary[op].count>=100)
    console.log(JSON.stringify({local:true,bridge,n,concurrency,seed,rounds,sustained,summary,timing}))
  }finally{delay.disable();await runtime.dispose()}
}
// The control changes only seeded volume or concurrency, never the release gate.
if(process.argv.includes("--control")){
  for(const seed of [6,12])await stage(50,true,10,seed)
}else{
  for(const n of [10,50,100]){
    await stage(n)
    if(n>=50&&process.argv.includes("--sustained"))await stage(n,true)
  }
}
