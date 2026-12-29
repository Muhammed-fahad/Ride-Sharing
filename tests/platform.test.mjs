import test from "node:test"
import assert from "node:assert/strict"
import {DatabaseSync} from "node:sqlite"
import {readFileSync,readdirSync} from "node:fs"
import {drain,operationalReview} from "../app/api/events.js"
import {waitForTrip,tripStream} from "../app/api/board/watch.js"
import {watchTrip} from "../app/trip-watch.js"
import {activeReceipt,viewQuery} from "../app/api/board/repository.js"
import {day} from "../app/model.js"

function setup(t){
  const sql=new DatabaseSync(":memory:")
  t.after(()=>sql.close())
  for(const file of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())
    sql.exec(readFileSync("drizzle/"+file,"utf8"))
  const put=(key,row)=>sql.prepare("INSERT INTO community_records VALUES(?,?)").run(key,JSON.stringify(row))
  const db={prepare(query){
    let args=[]
    const statement=sql.prepare(query)
    return {
      bind(...a){args=a;return this},
      first(){return statement.get(...args)},
      all(){return {results:statement.all(...args)}},
      run(){return {meta:statement.run(...args)}},
      plan(){return sql.prepare("EXPLAIN QUERY PLAN "+query).all(...args)}
    }
  },batch(items){
    sql.exec("BEGIN")
    try{const results=items.map(i=>i.run());sql.exec("COMMIT");return results}
    catch(err){sql.exec("ROLLBACK");throw err}
  }}
  return {db,sql,put}
}

test("nearby SQL uses the regional index, wraps the date line and preserves participants",t=>{
  const {db,put}=setup(t)
  put("head","rev")
  put("users/me",{groups:[{gid:"g"},{gid:"h"}]})
  const request={kind:"request",allowNearby:true,limit:0,p:{gid:"g"},date:day(1),time:"10:00",owner:"other"}
  for(const [key,point,extra] of [
    ["near",[0,-179.999],{}],["far",[30,20],{}],["hidden",[0,180],{p:{gid:"h"}}],
    ["own",[-30,0],{owner:"me"}],["no",[0,180],{allowNearby:false}],
    ["north",[89.999,60],{}]
  ])put("rides/"+key,{...request,id:key,pins:[point],...extra})
  const query=area=>viewQuery(db,"me",false,false,"g",{kind:"request",mode:"nearby",area,radius:1})
  const rows=q=>q.all().results.map(r=>r.id).filter(id=>id.startsWith("rides/"))
  assert.deepEqual(rows(query([0,180])),["rides/near","rides/own"])
  assert.deepEqual(rows(query([90,0])),["rides/own","rides/north"])
  assert.ok(query([0,180]).plan().some(r=>r.detail.includes("wf_nearby_lat")))
})

test("delivery remains atomic, survives failure and ignores stale lease completion",async t=>{
  const {db,sql,put}=setup(t)
  const now=Date.now()
  sql.exec("BEGIN");put("rides/a",{status:"Pending"});sql.exec("ROLLBACK")
  assert.equal(await drain(db,now),0)
  put("rides/a",{status:"Pending",owner:"private",pins:[[12,77]]})
  sql.exec(`UPDATE community_records SET payload='{"status":"Confirmed"}'`)
  await assert.rejects(drain(db,now,async rows=>{
    assert.equal(rows.length,2)
    assert.deepEqual(Object.keys(rows[0]),["id","kind","created","version"])
    throw Error("offline")
  }),/offline/)
  assert.equal(await drain(db,now+1),0)
  const late=await drain(db,now+60001,async()=>{
    assert.equal(await drain(db,now+120001),2)
  })
  assert.equal(late,0)
  assert.equal(sql.prepare("SELECT sum(count) n FROM event_totals").get().n,2)
  assert.equal(await drain(db,now+180000),0)
})

test("quarantine and settlement review expose aggregate counts only",async t=>{
  const {db,sql,put}=setup(t)
  put("rides/x",{status:"Pending"})
  sql.exec("UPDATE event_outbox SET attempts=5")
  sql.exec("INSERT INTO test_settlement(booking,ref,amount,state,updated) VALUES('secret','ref',200,'paid',1)")
  const row=await operationalReview(db)
  assert.equal(row.quarantined,1)
  assert.equal(row.ledgerReview,1)
  assert.ok(Object.values(row).every(Number.isInteger))
  assert.equal(await drain(db),0)
})

test("watch stops on a trip change, revocation, cancellation or timeout",async t=>{
  const {db,sql,put}=setup(t)
  const id=crypto.randomUUID(),input={id,status:"Pending",revision:1}
  put("dir/g",{status:"Approved"})
  put("links/a",{user:"a",gid:"g",status:"Confirmed"})
  put("rides/"+id,{...input,p:{gid:"g"},owner:"a",guest:"b"})
  sql.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES('a',?)").run(Date.now()+60000)
  const ctl=new AbortController()
  const poll=(user,delay=async()=>{})=>waitForTrip(db,user,input,ctl.signal,delay)
  assert.equal(await poll("a"),204)
  assert.equal(await poll("outsider"),200)
  assert.equal(await poll("b"),200)
  assert.equal(await poll("a",()=>sql.exec(`UPDATE community_records SET payload=json_set(payload,'$.revision',2)`)),200)
  ctl.abort()
  assert.equal(await poll("a"),204)
  let refreshes=0
  const response=async()=>new Response(null,{headers:{"X-Wayfolk-Changed":"1"}})
  await watchTrip(response,input,ctl.signal,()=>refreshes++)
  await watchTrip(response,input,new AbortController().signal,()=>refreshes++)
  assert.equal(refreshes,1)
})

test("expired booking receipts fall through to guarded command path",async t=>{
  const {db,put}=setup(t)
  put("receipt/a",{until:101,digest:"example"})
  assert.equal((await activeReceipt(db,"receipt/a",100)).digest,"example")
  assert.equal(await activeReceipt(db,"receipt/a",101),null)
  assert.equal(await activeReceipt(db,"receipt/b",100),null)
})

test("stream sends only ticks until the booking or access changes",async t=>{
  const {db,sql,put}=setup(t)
  const id=crypto.randomUUID(),input={id,status:"Confirmed",revision:5}
  put("dir/g",{status:"Approved"})
  put("links/a",{user:"a",gid:"g",status:"Confirmed"})
  put("rides/"+id,{...input,p:{gid:"g"},owner:"a",guest:"b"})
  const signal=new AbortController().signal
  const open=(sleep=async()=>{})=>tripStream(db,"a",input,signal,"viewer",sleep)
  const verify=()=>sql.prepare("INSERT OR REPLACE INTO mobile_verification(account,verified_until) VALUES('a',?)").run(Date.now()+60000)
  assert.equal((await open()).headers.get("X-Wayfolk-Changed"),"1")
  verify()
  const stable=await open()
  assert.equal(stable.headers.get("X-Wayfolk-Viewer"),"viewer")
  assert.deepEqual([...new Uint8Array(await stable.arrayBuffer())],Array(13).fill(0))
  const leave=await open(()=>sql.exec("DELETE FROM community_records WHERE id='links/a'"))
  assert.deepEqual([...new Uint8Array(await leave.arrayBuffer())],[0,1])
  put("links/a",{user:"a",gid:"g",status:"Confirmed"})
  const revoke=await open(()=>sql.exec("DELETE FROM mobile_verification"))
  assert.deepEqual([...new Uint8Array(await revoke.arrayBuffer())],[0,1])
  verify()
  let reads=0
  await watchTrip(()=>open(()=>sql.exec("UPDATE community_records SET payload=json_set(payload,'$.finishedAt',123) WHERE id GLOB 'rides/*'")),input,signal,()=>reads++)
  assert.equal(reads,1)
  assert.equal((await open()).headers.get("X-Wayfolk-Changed"),"1")
})

test("stream cancellation releases the waiting reader",async t=>{
  const {db,sql,put}=setup(t)
  const input={id:crypto.randomUUID(),status:"Pending",revision:1}
  put("dir/g",{status:"Approved"})
  put("links/a",{user:"a",gid:"g",status:"Confirmed"})
  put("rides/"+input.id,{...input,p:{gid:"g"},owner:"a"})
  sql.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES('a',?)").run(Date.now()+60000)
  let stopped=false
  const reply=await tripStream(db,"a",input,new AbortController().signal,"viewer",signal=>new Promise(resolve=>{
    signal.addEventListener("abort",()=>{stopped=true;resolve()},{once:true})
  }))
  const reader=reply.body.getReader()
  await reader.read()
  await new Promise(resolve=>setImmediate(resolve))
  await reader.cancel()
  assert.ok(stopped)
})
