// Local only. Never accept a target URL, credentials or a caller-selected stage.
import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {Miniflare} from "./local-runtime.mjs"
import {serveBoard,readState} from "../app/api/board/store.js"
import {sync} from "../app/directory.js"
import {day} from "../app/model.js"

import {build} from "esbuild"
const bridge=process.argv.includes("--bridge")
const bundle=await build({entryPoints:["tests/capacity-worker.js"],bundle:true,write:false,format:"esm",platform:"neutral",external:["node:*"]})
async function stage(n){
  const runtime=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-01-01",compatibilityFlags:["nodejs_compat"],d1Databases:["DB"]})
  try{
    const db=await runtime.getD1Database("DB")
    for(const file of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())
      for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
        if(sql.trim())await db.prepare(sql.trim()).run()
    const worker=await runtime.getWorker()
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
      rows.push(db.prepare("INSERT INTO community_records(id,payload) VALUES(?,?)").bind(id,JSON.stringify(value)))
    }
    put("head","initial")
    for(const type of ["links","dir"])for(const row of state[type])put(type+"/"+row.id,row)
    members.forEach((user,i)=>{
      put("users/"+user,state.users[user])
      put("trust/d"+i,{kind:"driver",id:"d"+i,user,status:"Approved",vehicle:"Bike",expires:Date.now()+86400000*14})
      for(let j=0;j<12;j++){
        const id="seed"+i+"x"+j
        put("rides/"+id,{...base,owner:user,id,time:String(j).padStart(2,"0")+":00",
          p:{...state.users[user].groups[0],name:user},revision:0})
      }
    })
    while(rows.length)await db.batch(rows.splice(0,40))
    const samples={}, keys=members.map(()=>crypto.randomUUID())
    async function request(i,op){
      const write=op==="post"||op==="replay"
      const body=write?{...base,op:"post",activeId:group(i),time:"21:00"}:
        op==="activity"?{op:"read",activityOnly:true}:
        {op:"read",query:{gid:group(i),kind:"offer",date:base.date,time:"10:00",from:"A",to:"B"}}
      const req=new Request("https://example.test/api/board",{method:"POST",
        headers:{fixture:members[i],"x-wayfolk":"1",...(write?{"Idempotency-Key":keys[i]}:{})},body:JSON.stringify(body)})
      const start=performance.now()
      const res=bridge?await serveBoard(req,db,{userId:members[i]},false):await worker.fetch(req)
      const data=await res.json()
      assert.equal(res.status,200,op+" failed")
      if(op==="activity")assert.ok(Array.isArray(data.events))
      else {
        assert.ok(data.rides.every(r=>r.p.gid===group(i)))
        if(write)assert.equal(data.me.name,members[i])
        else assert.ok(data.rides.some(r=>!r.mine&&r.start==="A"&&r.end==="B"))
      }
      ;(samples[op]??=[]).push(performance.now()-start)
    }
    const summary={}
    for(let round=0;round<12;round++){
      const results=await Promise.allSettled(members.map((_,i)=>request(i,
        round<2&&i%10===0?(round?"replay":"post"):(i+round)%4===0?"activity":"search")))
      const failures=results.filter(r=>r.status==="rejected")
      if(failures.length){console.log({n,round,failed:failures.length});throw failures[0].reason}
      for(const [op,values] of Object.entries(samples)){
        values.sort((a,b)=>a-b)
        const p=q=>Math.ceil(values[Math.ceil(q*values.length)-1])
        summary[op]={count:values.length,p50:p(.5),p95:p(.95),max:p(1)}
        if(p(.95)>=(["post","replay"].includes(op)?1500:300)){
          console.log(JSON.stringify({n,round,observations:Object.fromEntries(Object.entries(samples).map(([key,v])=>[key,v.map(Math.ceil)]))}))
          throw Error(op+" exceeded latency gate")
        }
      }
    }
    const {state:final}=await readState(db)
    assert.equal(final.rides.length,n*12+n/10)
    for(let i=0;i<n;i+=10)assert.equal(final.rides.filter(r=>r.owner===members[i]&&r.time==="21:00").length,1)
    console.log(JSON.stringify({local:true,bridge,n,rounds:12,summary}))
  }finally{await runtime.dispose()}
}
for(const n of [10,50,100])await stage(n)
