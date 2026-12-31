import {readFileSync,readdirSync} from "node:fs"
import {Miniflare} from "./local-runtime.mjs"
import {createHmac} from "node:crypto"
import assert from "node:assert/strict"
import {fixture} from "./test-gateway.mjs"
import {settle,event,configured} from "../app/api/board/settlement.js"
import {sync} from "../app/directory.js"
import {day} from "../app/model.js"

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try{
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").sort().filter(x=>x.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql.trim()).run()
  const f=fixture(db)
  assert.equal(configured({...f.env,WAYFOLK_ENV:"production"}),false)
  assert.equal(configured({...f.env,WAYFOLK_TEST_KEY_ID:"other"}),false)
  const users=["driver","rider","outside"]
  const s={users:Object.fromEntries(users.map(name=>[name,{name}])),flags:[],
    dir:[{id:"g",co:"Club",type:"Club",status:"Approved"}],
    links:users.map(user=>({id:user,user,gid:"g",status:"Confirmed"})),rides:[]}
  sync(s)
  const p={gid:"g",co:"Club"}
  const ride={id:"trip",parentRide:"parent",owner:"driver",guest:"rider",p,peer:p,kind:"offer",
    status:"Confirmed",cost:80,seats:2,vehicle:"Car",date:day(),time:"08:00",start:"A",end:"B",
    boardedAt:Date.now()-5000,finishedAt:Date.now()}
  s.rides.push(ride)
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(s)).run()
  const run=(account,op,amount=16000)=>settle(f.env,account,{id:"trip",op,amount},f.send)
  assert.equal(await run("outside","status"),null)
  assert.equal(await run("rider","agree",5),null)
  await run("driver","agree")
  assert.equal(await run("rider","create"),null)
  await run("rider","agree")
  assert.equal(await run("driver","create"),null)
  f.lost=true
  await Promise.allSettled([run("rider","create"),run("rider","create")])
  assert.equal(f.creates,1)
  assert.equal((await run("rider","recover")).state,"ready")
  assert.equal((await run("driver","recover")).checkout,undefined)
  assert.equal(f.creates,1)
  assert.equal((await run("driver","status")).checkout,undefined)
  const raw=Buffer.from(JSON.stringify({event:"payment_link.paid",payload:{payment_link:{entity:f.link}}}))
  const sig=createHmac("sha256",f.env.WAYFOLK_TEST_WEBHOOK_SECRET).update(raw).digest("hex")
  assert.equal(await event(f.env,Buffer.concat([raw,Buffer.from(" ")]),sig,f.send),false)
  await event(f.env,raw,sig,f.send)
  assert.equal((await run("driver","status")).earnings,0)
  f.paid=true
  f.link.amount++
  await assert.rejects(run("driver","refresh"))
  f.link.amount--
  const ambiguous=async(url,options)=>{
    const response=await f.send(url,options)
    if(!url.endsWith("/payment_links/plink_demo"))return response
    const data=await response.json()
    data.payments.push({payment_id:"pay_second",status:"captured"})
    return Response.json(data)
  }
  await assert.rejects(settle(f.env,"driver",{id:"trip",op:"refresh",amount:16000},ambiguous))
  assert.equal((await run("driver","status")).earnings,0)
  for(let i=0;i<2;i++)await event(f.env,raw,sig,f.send)
  const receipt=await run("rider","status")
  assert.equal(receipt.debit,16000)
  assert.equal(await db.prepare("SELECT driver_earnings FROM test_settlement_summary").first("driver_earnings"),16000)
  assert.equal(receipt.debit,(await run("driver","status")).earnings)
  assert.equal(await run("rider","refund"),null)
  f.refundLost=true
  await Promise.allSettled([run("driver","refund"),run("driver","refund")])
  assert.equal(f.refunds,1)
  assert.equal((await run("driver","status")).held,16000)
  assert.equal((await run("rider","recover")).state,"refunding")
  assert.equal((await run("driver","recover")).held,16000)
  assert.equal(f.refunds,1)
  f.reversed=true
  const refund=await run("rider","recover")
  assert.equal(refund.state,"refunded")
  assert.deepEqual(refund.history.map(e=>e.state),["checking","ready","paid","refunding","refunded"])
  assert.ok(refund.history.every(e=>Number.isSafeInteger(e.updated)&&Object.keys(e).length===2))
  assert.deepEqual((await run("driver","status")).history,refund.history)
  assert.equal(await run("outside","status"),null)
  assert.equal(await db.prepare("SELECT reversed FROM test_settlement_summary").first("reversed"),16000)
  assert.equal(await db.prepare("SELECT count(*) n FROM test_settlement_event WHERE state='paid'").first("n"),1)
  assert.equal(refund.debit+refund.earnings+refund.held,0)
  assert.equal(await run("rider","create"),null)
  console.log("D1 sandbox passed role, consent, concurrency, recovery, signature, mismatch, replay and reversal checks")
}finally{await mf.dispose()}
