import test from "node:test"
import assert from "node:assert/strict"
import {translate,words,indiaMobile} from "../app/journey.js"
import {sendBoard} from "../app/board-client.js"

test("Translated journeys have all keys and preserve arbitrary place names",()=>{
  for(const language of ["ta","kn"]){
    assert.equal(words[language].length,words.en.length)
    for(const label of words.en)assert.notEqual(translate(language,label),label)
    assert.equal(translate(language,"Synthetic gate"),"Synthetic gate")
  }
  assert.equal(translate("xx","To"),"To")
})
test("Indian mobile formatting accepts one country code only",()=>{
  for(const input of ["9000000000","+91 90000-00000"])assert.equal(indiaMobile(input),"+919000000000")
  for(const input of ["","1234567890","900000000","9e00000000","+91+919000000000","900000000000"])assert.equal(indiaMobile(input),"")
})
test("An expired mobile verification never auto-replays a write",async()=>{
  let calls=0
  await assert.rejects(sendBoard({op:"join",id:"test"},async()=>{
    calls++
    return Response.json({code:"VERIFY_MOBILE",error:"Verify mobile"},{status:403})
  }),{code:"VERIFY_MOBILE"})
  assert.equal(calls,1)
})

import {privateUpdate} from "../app/private-board.js"

for(const kind of ["offer","request"])test(kind+" lifecycle checks participants, order, deadlines and stale revisions",t=>{
  const start=Date.parse("2030-01-01T12:00:00+05:30")
  let now=start-900001
  t.mock.method(Date,"now",()=>now)
  const driver=kind==="offer"?"owner":"guest"
  const passenger=driver==="owner"?"guest":"owner"
  const g={gid:"g",co:"Club"}
  const r={id:"leg",parentRide:"post",p:g,peer:g,owner:"owner",guest:"guest",
    revision:1,kind,status:"Confirmed",start:"A",end:"B",date:"2030-01-01",time:"12:00",durationMinutes:30}
  const names=["owner","guest","outsider"]
  const s={users:Object.fromEntries(names.map(name=>[name,{name,groups:[g]}])),
    dir:[{id:"g",status:"Approved"}],links:names.map(user=>({gid:"g",user,status:"Confirmed"})),rides:[r]}
  const run=(user,op,revision=r.revision)=>privateUpdate(s,user,{op,id:r.id,revision,pickupCode:r.pickupCode})
  assert.throws(()=>run(driver,"arrive"))
  now=start-900000
  assert.throws(()=>run("outsider","arrive"))
  assert.throws(()=>run(passenger,"arrive"))
  assert.throws(()=>run(passenger,"board"))
  run(driver,"arrive")
  assert.equal(r.arrivedAt,now)
  assert.throws(()=>run(driver,"arrive"))
  assert.throws(()=>run(driver,"board"))
  assert.throws(()=>run(passenger,"board",1))
  now=start
  assert.throws(()=>run(driver,"renewPickup"))
  now=start+300000
  run(driver,"renewPickup")
  run(passenger,"board")
  assert.throws(()=>run("guest","leave"))
  assert.throws(()=>run("owner","cancel"))
  assert.throws(()=>run(passenger,"finish"))
  now+=3600000
  run(driver,"finish")
  assert.equal(r.finishedAt,now)
  assert.throws(()=>run(driver,"finish"))
  assert.equal(s.users[passenger].activity.length,3)
  assert.equal(s.users.outsider.activity,undefined)
})

import {routine,statements} from "../app/commute.js"
test("Private suggestions use distinct completed passenger dates and never include another community",()=>{
  const now=Date.parse("2026-12-30T09:00:00+05:30")
  const a={parentRide:"x",date:"2026-12-01",time:"08:30",boardedAt:now-4000,finishedAt:now-1000,
    start:"A",from:"B",to:"C",end:"D",p:{gid:"g"},kind:"offer",status:"Confirmed",joined:true,cost:35,seats:2}
  const b={...a,date:"2026-12-12"}
  for(const change of [{date:a.date},{mine:true,joined:false},{p:{gid:"h"}},{noShowAt:now},{finishedAt:0},{finishedAt:now-60*86400000}]){
    assert.equal(routine([a,{...b,...change}],"g",now),null)
  }
  assert.deepEqual(routine([a,b],"g",now),{start:"B",end:"C",date:"2026-12-31",time:"08:30"})
  const rows=statements([a,{...b,kind:"request",joined:false,mine:true},{...b,noShowAt:now},{...a,joined:false,mine:true}])
  assert.equal(rows.length,2)
  assert.equal(rows[0].shares,70)
  assert.equal(rows[0].budgets,35)
  assert.equal(rows[0].lines.length,2)
  assert.equal(rows[1].role,"Driver")
})

import {progress} from "../app/trip-progress.js"
import {signals} from "../app/trust.js"
test("The driver shows the code and only a boarded passenger enters it, with localized instructions",()=>{
  const now=Date.now()
  const trip={parentRide:"test",status:"Confirmed",arrivedAt:now,codeIssuedAt:now,durationMinutes:30}
  const driver=progress(trip,true,now,now),passenger=progress(trip,false,now,now)
  assert.equal(driver.op,undefined)
  assert.equal(passenger.op,"board")
  assert.match(driver.hint,/Show this pickup code/)
  assert.match(passenger.hint,/only after boarding/)
  for(const lang of ["ta","kn"]){
    for(const key of [driver.hint,passenger.hint,passenger.button,"Pickup code","Confirm cancellation","Seats to reserve","Other times and alerts","Time shortcuts and saved trips",...signals])
      assert.notEqual(translate(lang,key),key)
    assert.match(translate(lang,passenger.hint),/SMS/)
    for(const key of words.en)
      assert.deepEqual(translate(lang,key).match(/\{\w+\}/g)?.sort(),key.match(/\{\w+\}/g)?.sort())
  }
})

import {routeLabel} from "../app/commute.js"
test("favourites suggest both real stops within the saved name limit",()=>{
  assert.equal(routeLabel("  A   B "," C "),"A B → C")
  assert.equal(routeLabel("","C"),"")
  for(const stop of ["Gopalan School","சென்னை மத்திய நிலையம்","ಬೆಂಗಳೂರು ನಿಲ್ದಾಣ"]){
    const label=routeLabel(stop,"HSR Layout")
    assert.ok(label.length<=24)
    assert.ok(label.endsWith("… → HSR Layout"))
  }
})
