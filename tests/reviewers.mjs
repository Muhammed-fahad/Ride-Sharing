import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {Miniflare} from "./local-runtime.mjs"
import {handleBoard} from "../app/api/board/store.js"
import {canReview} from "../app/api/board/roles.js"

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try {
  const db=await mf.getD1Database("DB")
  for(const f of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())
    for(const sql of readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql.trim()).run()
  const flags=[{id:"case",kind:"ride",user:"reporter",rideId:"trip",excluded:["participant"],
    status:"Open",category:"Privacy concern",createdAt:1,updatedAt:1},
    {id:"other",user:"admin",gid:"g",reason:"Directory"}]
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify({
    flags,dir:[],users:{},rides:[],links:[],invites:[]
  })).run()
  const roster="first, second,participant"
  assert.equal(canReview("first",undefined),false)
  assert.equal(canReview("fir",roster),false)
  const read={op:"read",safety:true,admin:true}
  const act=(action,revision)=>({op:"reviewIncident",fid:"case",action,revision,outcome:"Action taken"})
  const call=async(id,action=read,key=crypto.randomUUID(),config=roster)=>{
    const res=await handleBoard(new Request("https://example.test/api/board",{method:"POST",
      headers:{"x-wayfolk":"1","Idempotency-Key":key},body:JSON.stringify(action)}),
      db,{userId:id},false,canReview(id,config))
    const body=await res.json()
    if(res.ok){
      assert.equal(body.admin,false)
      assert.deepEqual(body.flags,[])
      assert.deepEqual(body.rides,[])
      assert.ok(body.incidents.every(c=>!("assignee" in c || "user" in c || "excluded" in c)))
    }
    return {status:res.status,cases:body.incidents}
  }
  assert.deepEqual((await call("participant")).cases,[])
  assert.deepEqual((await call("outsider")).cases,[])
  assert.equal((await call("outsider",{...act("claim",0),admin:true,safety:true})).status,400)
  assert.equal((await call("first",{op:"resolve",fid:"other",reason:"test"})).status,400)
  const ids=["first","second"],keys=ids.map(()=>crypto.randomUUID())
  const race=await Promise.all(ids.map((id,i)=>call(id,act("claim",0),keys[i])))
  assert.equal(race.filter(r=>r.status===200).length,1)
  const win=race.findIndex(r=>r.status===200), owner=ids[win], alternate=ids[1-win]
  assert.ok([400,409].includes(race[1-win].status))
  assert.equal((await call(owner)).cases[0].assignedToMe,true)
  assert.equal((await call(alternate,act("resolve",1))).status,400)
  assert.deepEqual((await call(owner,act("claim",0),keys[win],"")).cases,[])
  assert.equal((await call(owner,act("resolve",1),crypto.randomUUID(),"")).status,400)
  assert.equal((await call("reporter",act("escalate",1))).cases[0].status,"Escalated")
  assert.deepEqual((await call(owner)).cases,[])
  assert.equal((await call(alternate,act("claim",2))).status,200)
  assert.equal((await call(alternate,act("resolve",3))).status,200)
  assert.equal((await call("reporter")).cases[0].status,"Resolved")
  console.log("D1 reviewer role separation, claim race, revocation, escalation and resolution passed")
} finally {await mf.dispose()}
