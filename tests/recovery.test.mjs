import test from "node:test"
import assert from "node:assert/strict"
import {sendBoard} from "../app/board-client.js"
import {pendingBookings,dismissBooking,markBooking} from "../app/recovery.js"
import {pickupLandmarks} from "../app/landmarks.js"

test("An interrupted booking survives refresh with no payload and no automatic resubmission",async()=>{
  const saved=new Map()
  globalThis.sessionStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}
  try{
    const command={op:"join",id:"private-fixture",from:"Demo gate",to:"Other end"}
    const writes=[]
    await assert.rejects(sendBoard(command,async(_,opts)=>{
      writes.push(opts.headers["Idempotency-Key"]);throw Error()
    }),/confirm/)
    assert.equal(writes.length,2)
    assert.equal(writes[0],writes[1])
    assert.doesNotMatch(JSON.stringify([...saved]),/private-fixture|Demo gate|Other end/)
    const reloaded=await import("../app/recovery.js?reloaded")
    assert.deepEqual(reloaded.pendingBookings(),[writes[0]])
    await sendBoard({op:"read",checkBooking:writes[0]},async(_,opts)=>{
      assert.deepEqual(JSON.parse(opts.body),{op:"read",checkBooking:writes[0]})
      assert.equal(opts.headers["Idempotency-Key"],undefined)
      return Response.json({recorded:false})
    })
    assert.deepEqual(pendingBookings(),[writes[0]])
    await sendBoard(command,async(_,opts)=>{
      assert.equal(opts.headers["Idempotency-Key"],writes[0]);return Response.json({rides:[]})
    })
    assert.deepEqual(pendingBookings(),[])
  }finally{delete globalThis.sessionStorage}
})
test("Definitive validation failures do not leave misleading prompts",async()=>{
  await assert.rejects(sendBoard({op:"approve",id:"expired"},async()=>Response.json({error:"Expired"},{status:400})),/Expired/)
  assert.deepEqual(pendingBookings(),[])
})
test("Quota failure retains at most eight live, unique references in memory",()=>{
  globalThis.sessionStorage={getItem:()=>"[]",setItem(){throw Error("quota")}}
  try{
    const ids=Array.from({length:10},()=>crypto.randomUUID())
    for(const id of ids)markBooking(id,Date.now()+60000)
    markBooking(ids[9],Date.now()+60000)
    assert.deepEqual(pendingBookings(),ids.slice(-8))
    markBooking("bad",Date.now()+60000)
    assert.equal(pendingBookings().includes("bad"),false)
    for(const id of ids)dismissBooking(id)
    markBooking(ids[0],Date.now()-1)
    assert.deepEqual(pendingBookings(),[])
  }finally{delete globalThis.sessionStorage}
})
test("Hosted pickup anchors never use demo pins or unrelated community records",()=>{
  assert.deepEqual(pickupLandmarks(null,true),[])
  assert.deepEqual(pickupLandmarks({co:"No coordinates"},true),[])
  assert.deepEqual(pickupLandmarks({co:"Selected",lat:.0011,lng:.0022},true),[{name:"Selected",point:[.001,.002]}])
  assert.ok(pickupLandmarks({co:"Fixture"},false).length)
})
