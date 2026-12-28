import test from "node:test"
import assert from "node:assert/strict"
import {privateUpdate,privateView} from "../app/private-board.js"
import {datesFor,soon} from "../app/schedule.js"
import {createDriverMatcher} from "../app/driver.js"

const start=Date.parse("2030-01-01T12:00:00+05:30")
const group={gid:"g",co:"Club"}
const people=["owner","passenger","outside","other"]
const state=()=>({
  users:Object.fromEntries(people.map(name=>[name,{name,groups:[group]}])),
  links:people.map(user=>({user,gid:"g",status:user==="outside"?"Suspended":"Confirmed"})),
  rides:[],flags:[],dir:[{id:"g",status:"Approved"}]
})
const trip={op:"post",activeId:"g",kind:"request",start:"School",end:"Park",date:"2030-01-01",
  time:"12:00",durationMinutes:60,point:"Private gate",pins:[[12.971,77.595],[12.98,77.61]],limit:0,vehicle:"Car",cost:50}
const read=(s,q,u="passenger")=>privateView(s,u,false,false,q).rides

test("weekly publication is bounded and atomic on any conflicting date",t=>{
  t.mock.method(Date,"now",()=>start-600000)
  const s=state()
  assert.deepEqual(datesFor("2027-12-25",3),["2027-12-25","2028-01-01","2028-01-08"])
  assert.deepEqual(soon(Date.parse("2030-01-01T23:50:00+05:30")),{time:"00:05",date:"2030-01-02"})
  for(const weeks of [0,5,"3",1.5])assert.throws(()=>privateUpdate(s,"owner",{...trip,weeks}))
  privateUpdate(s,"owner",{...trip,date:"2030-01-15"})
  assert.throws(()=>privateUpdate(s,"owner",{...trip,weeks:4}))
  assert.equal(s.rides.length,1)
  privateUpdate(s,"owner",{...trip,weeks:2})
  assert.equal(new Set(s.rides.map(r=>r.id)).size,3)
})

test("nearby mode requires fresh area, explicit request consent, membership, time, radius and vehicle",t=>{
  const now=start-600000
  t.mock.method(Date,"now",()=>now)
  const s=state()
  const q={mode:"nearby",gid:"g",kind:"request",area:[12.97,77.6],fixAt:now,vehicle:"Car",radius:1}
  privateUpdate(s,"owner",trip)
  assert.deepEqual(read(s,q),[])
  assert.throws(()=>privateUpdate(s,"other",{...trip,pins:null,allowNearby:true}))
  privateUpdate(s,"other",{...trip,allowNearby:true})
  for(const change of [{fixAt:now-45000},{fixAt:now+2000},{area:null},{radius:6},{radius:0},{area:[13.5,77.6]},{gid:"h"},{vehicle:"Bike"}])
    assert.deepEqual(read(s,{...q,...change}),[])
  assert.deepEqual(read(s,q,"outside"),[])
  const matches=read(s,q)
  assert.equal(matches.length,1)
  assert.doesNotMatch(JSON.stringify(matches),/Private gate|pins|12\.97|77\.6|other/)
  const match=createDriverMatcher(matches,group,{vehicle:"Car",memberships:[group],groupId:"g"})
  assert.equal(match(q,now).length,1)
  assert.deepEqual(match(q,now+45000),[])
  assert.deepEqual(match({...q,fixAt:now+1},now),[])
  const join={op:"join",activeId:"g",id:matches[0].id,revision:0,from:"School",to:"Park",query:q}
  assert.throws(()=>privateUpdate(s,"passenger",{...join,query:{...q,fixAt:0}}))
  privateUpdate(s,"passenger",join)
  assert.doesNotMatch(JSON.stringify(s),/fixAt|radius|nearby"/)
})

test("via stop discovery respects order and pickup time",t=>{
  t.mock.method(Date,"now",()=>start-600000)
  const s=state()
  privateUpdate(s,"owner",trip)
  const q={gid:"g",kind:"request",date:trip.date,time:trip.time,from:"Home",via:"School",to:"Park"}
  assert.equal(read(s,q).length,1)
  assert.deepEqual(read(s,{...q,to:"Home",from:"Park"}),[])
  assert.deepEqual(read(s,{...q,time:"13:30"}),[])
})

for(const kind of ["offer","request"])test(kind+" pickup code isolation, lockout, renewal and replay",t=>{
  t.mock.method(Date,"now",()=>start)
  const s=state(),r={...trip,id:"ride",parentRide:"parent",owner:"owner",guest:"passenger",p:group,peer:group,kind,revision:1,status:"Confirmed"}
  s.rides.push(r)
  const driver=kind==="offer"?r.owner:r.guest, rider=driver===r.owner?r.guest:r.owner
  const run=(who,op,pickupCode)=>privateUpdate(s,who,{op,id:r.id,revision:r.revision,pickupCode})
  run(driver,"arrive")
  const first=read(s,null,driver)[0].pickupCode
  assert.match(first,/^\d{6}$/)
  assert.equal(read(s,null,rider)[0].pickupCode,undefined)
  assert.deepEqual(read(s,null,"other"),[])
  assert.throws(()=>run(rider,"board"))
  for(let i=0;i<5;i++)run(rider,"board",first==="111111"?"222222":"111111")
  assert.equal(r.pickupCode,undefined)
  assert.throws(()=>run(rider,"board",first))
  assert.throws(()=>run(rider,"renewPickup"))
  run(driver,"renewPickup")
  run(rider,"board",r.pickupCode)
  assert.equal(r.pickupCode,undefined)
  assert.equal(r.boardedAt,start)
  assert.throws(()=>run(rider,"board",first))
  assert.throws(()=>run(driver,"noShow"))
})

test("missed pickup needs grace period, correct role and no boarding",t=>{
  let now=start
  t.mock.method(Date,"now",()=>now)
  const s=state(),r={...trip,id:"ride",parentRide:"parent",owner:"owner",guest:"passenger",p:group,peer:group,revision:1,status:"Confirmed"}
  s.rides.push(r)
  const op={op:"noShow",id:r.id,revision:1}
  assert.throws(()=>privateUpdate(s,r.owner,op))
  now+=300000
  assert.throws(()=>privateUpdate(s,r.guest,op))
  privateUpdate(s,r.owner,op)
  assert.equal(r.finishedAt,now)
  assert.throws(()=>privateUpdate(s,r.guest,{...op,op:"arrive",revision:2}))
})

test("only an offered car can declare space and the declaration reaches its match",t=>{
  t.mock.method(Date,"now",()=>start-600000)
  const s=state()
  const car={...trip,kind:"offer",foldingSpace:true}
  for(const invalid of [{kind:"request"},{vehicle:"Bike"},{foldingSpace:"true"}])
    assert.throws(()=>privateUpdate(s,"owner",{...car,...invalid}))
  privateUpdate(s,"owner",car)
  const query={gid:"g",from:car.start,to:car.end,date:car.date,time:car.time,kind:car.kind}
  const [match]=read(s,query)
  assert.equal(match.foldingSpace,true)
  assert.equal(match.pins,undefined)
  privateUpdate(s,"passenger",{op:"join",id:match.id,revision:match.revision,activeId:"g",from:car.start,to:car.end,query})
  assert.equal(s.rides[0].foldingSpace,true)
})

test("a lost pickup response leaves no code-derived intent in tab storage",async t=>{
  const {sendBoard}=await import("../app/board-client.js")
  const slots=[]
  const before=globalThis.sessionStorage
  globalThis.sessionStorage={getItem:()=>null,setItem:key=>slots.push(key),removeItem:()=>{}}
  t.after(()=>{globalThis.sessionStorage=before})
  const attempts=[]
  await assert.rejects(sendBoard({op:"board",id:"ride",revision:3,pickupCode:"123456"},async(_,init)=>{
    attempts.push(init.headers["Idempotency-Key"])
    throw Error("offline")
  }))
  assert.equal(attempts.length,2)
  assert.ok(attempts[0])
  assert.equal(attempts[0],attempts[1])
  assert.ok(!slots.some(s=>s.startsWith("wayfolk-intent-")))
})
