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
  assert.equal(matches[0].areaKm,1)
  assert.doesNotMatch(JSON.stringify(matches),/Private gate|pins|12\.97|77\.6|other/)
  const match=createDriverMatcher(matches,group,{vehicle:"Car",memberships:[group],groupId:"g"})
  assert.equal(match(q,now).length,1)
  assert.deepEqual(match(q,now+45000),[])
  assert.deepEqual(match({...q,fixAt:now+1},now),[])
  const join={op:"join",activeId:"g",id:matches[0].id,revision:0,from:"School",to:"Park",query:q}
  assert.throws(()=>privateUpdate(s,"passenger",{...join,query:{...q,fixAt:0}}))
  privateUpdate(s,"passenger",join)
  assert.doesNotMatch(JSON.stringify(s),/areaKm|fixAt|radius|nearby"/)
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

test("car parties reserve capacity across every leg and release only their own seats",t=>{
  t.mock.method(Date,"now",()=>start-600000)
  const s=state()
  const car={...trip,kind:"offer",capacity:3,via:"Market",viaMinutes:25,detourMinutes:5,pins:undefined}
  for(const capacity of [0,1.1,5,"3",null])assert.throws(()=>privateUpdate(s,"owner",{...car,capacity}))
  for(const invalid of [{vehicle:"Bike"},{kind:"request"}])assert.throws(()=>privateUpdate(s,"owner",{...car,...invalid}))
  privateUpdate(s,"owner",car)
  const parent=s.rides[0],query={gid:"g",kind:"offer",from:"School",to:"Park",date:trip.date,time:trip.time}
  const join=(u,seats,to="Park")=>privateUpdate(s,u,{op:"join",id:parent.id,activeId:"g",revision:parent.revision,seats,from:"School",to,query:{...query,to}})
  const approve=r=>privateUpdate(s,"owner",{op:"approve",id:r.id,revision:r.revision})
  for(const count of [0,4,-1,"1",null])assert.throws(()=>join("passenger",count))
  const pair=join("passenger",2,"Market"),single=join("other",1)
  approve(pair)
  assert.equal(read(s,query,"owner").find(r=>r.id===parent.id).partlyBooked,true)
  approve(single)
  assert.equal(parent.occupied.length,3)
  privateUpdate(s,"passenger",{op:"leave",id:pair.id,revision:pair.revision})
  assert.equal(parent.occupied.length,1)
  assert.equal(read(s,query).find(r=>r.id===parent.id).available,2)
  assert.throws(()=>join("passenger",3))
  approve(join("passenger",2))
  assert.equal(read(s,query,"owner").find(r=>r.id===parent.id).fullyBooked,true)
})

test("instant dispatch requires active consent and a short public pickup window",t=>{
  t.mock.method(Date,"now",()=>start-600000)
  const s=state(),post={...trip,allowNearby:true,instant:true}
  for(const invalid of [{weeks:2},{allowNearby:false},{pins:undefined},{time:"12:01"},{kind:"offer"}])
    assert.throws(()=>privateUpdate(s,"owner",{...post,...invalid}))
  privateUpdate(s,"owner",post)
  const [match]=read(s,{mode:"nearby",gid:"g",kind:"request",area:[12.97,77.6],fixAt:Date.now(),vehicle:"Car",radius:1})
  assert.equal(match.instant,true)
  assert.equal(match.point,undefined)
})

test("intercity road comparison is opt-in, forward only and uses seconds before rounding",async t=>{
  const {detours}=await import("../app/api/board/detours.js")
  const {view}=await import("../app/model.js")
  t.mock.method(Date,"now",()=>start-600000)
  const s=state()
  const q={mode:"road",gid:"g",kind:"request",pins:[[13,77.6],[11.7,78.1]],date:trip.date,time:trip.time,vehicle:"Car",cap:5}
  const post={...trip,pins:[[12.74,77.7],[11.96,78]],allowRouting:true}
  privateUpdate(s,"owner",post)
  privateUpdate(s,"other",{...post,pins:post.pins.toReversed()})
  const board=view(s,"passenger"), calls=[]
  const route=async job=>{
    calls.push(job.points.length)
    return {seconds:job.points.length===2?10000:10300,firstLeg:{metres:2101,seconds:301},legs:[q.pins]}
  }
  await detours(board,{...q,gid:"h"},route)
  assert.equal(calls.length,0)
  assert.deepEqual(read(s,{...q,roadExtra:0}),[])
  await detours(board,q,route)
  assert.deepEqual(calls,[2,4])
  const rows=read(s,q)
  assert.equal(rows.length,1)
  assert.equal(rows[0].roadExtra,5)
  assert.equal(rows[0].pickupKm,3)
  assert.equal(rows[0].pickupMinutes,6)
  assert.doesNotMatch(JSON.stringify(rows),/pins|Private gate|owner/)
  assert.deepEqual(read(s,JSON.parse(JSON.stringify(q))),[])
  await detours(board,q,async job=>({...await route(job),seconds:job.points.length===2?10000:10301}))
  assert.deepEqual(read(s,q),[])
})

test("a planned pickup tomorrow follows the selected window and vehicle",t=>{
  const now=start-86400000
  t.mock.method(Date,"now",()=>now)
  const s=state()
  privateUpdate(s,"owner",trip)
  const q={gid:"g",kind:"request",from:trip.start,to:trip.end,date:trip.date,time:trip.time,vehicle:"Car"}
  assert.deepEqual(read(s,{...q,vehicle:"Bike"}),[])
  const match=createDriverMatcher(read(s,q),group,{vehicle:"Car",memberships:[group],groupId:"g"})
  const options={mode:"route",route:[q.from,q.to],pickupWindow:q}
  assert.equal(match(options,now).length,1)
  assert.deepEqual(match({...options,pickupWindow:{...q,time:"12:31"}},now),[])
})

test("nearby ranks eligible areas before limiting the feed",async t=>{
  const {privateBoard}=await import("../app/private-board.js")
  const now=start-600000
  t.mock.method(Date,"now",()=>now)
  const s=state()
  privateUpdate(s,"owner",{...trip,allowNearby:true})
  const {view}=await import("../app/model.js")
  const board=view(s,"passenger")
  const post=board.rides[0]
  board.rides=Array.from({length:21},(_,i)=>({...post,id:String(i),pins:[[13,77.6],trip.pins[1]]}))
  board.rides.push({...post,id:"closest"})
  const q={mode:"nearby",gid:"g",kind:"request",area:[12.97,77.6],fixAt:now,vehicle:"Car",radius:5}
  const rows=privateBoard(board,q).rides
  assert.equal(rows.length,20)
  assert.equal(rows[0].id,"closest")
  assert.equal(rows[1].areaKm,5)
})

test("alternative searches respect scope, seats, filters, departure order and weekly dates",async t=>{
  t.mock.method(Date,"now",()=>start-7200000)
  const {alternatives}=await import("../app/api/board/alternatives.js")
  const q={gid:"g",kind:"offer",from:"School",to:"Park",date:trip.date,time:trip.time}
  const offer={...trip,p:group,id:"private-id",kind:"offer",reviewed:true,time:"13:00",foldingSpace:true}
  const board={me:{groups:[group]},memberships:[{mine:true,gid:"g",status:"Confirmed"}],
    directory:[{id:"g",status:"Approved"}],rides:[offer,{...offer,id:"next",time:"12:05",date:"2030-01-08"},
      {...offer,id:"other",start:"Station",time:"12:10"}]}
  const picks=alternatives(board,q,["Station"],{price:"50",space:true})
  assert.deepEqual(picks,[
    {type:"pickup",from:"Station",date:trip.date,time:"12:10"},
    {type:"time",from:"School",date:trip.date,time:"13:00"},
    {type:"weekly",from:"School",date:"2030-01-08",time:"12:05"}])
  for(const filters of [{price:"49"},{vehicle:"Bike"}])assert.deepEqual(alternatives(board,q,["Station"],filters),[])
  for(const change of [{p:{gid:"h"}},{mine:true},{joined:true},{occupied:[[0,1]]},{reviewed:false},
    {status:"Pending"},{start:"Park",end:"School"},{time:"13:31"},{time:"12:30"}]){
    assert.deepEqual(alternatives({...board,rides:[{...offer,...change}]},q),[])
  }
  assert.deepEqual(alternatives({...board,memberships:[]},q),[])
  assert.deepEqual(alternatives({...board,directory:[]},q),[])
  assert.deepEqual(alternatives(board,q,["a","b","c","d"]),[])
  assert.deepEqual(alternatives(board,{...q,kind:"request"}),[])
})

test("pickup suggestions use only approved anchors or the viewer's own completed bookings",async()=>{
  const {nearbyPickups}=await import("../app/availability.js")
  const member={...group,lat:12.971,lng:77.6}
  const q={gid:"g",from:"School",to:"Park"}
  const known={...trip,p:group,joined:true,finishedAt:1,boardedAt:1,parentRide:"p",start:"Shops"}
  const rides=[known,{...known,start:"Hidden",joined:false},{...known,start:"Far",pins:[[13,77]]},
    {...known,start:"Other",p:{gid:"h"}},{...known,start:"Missed",noShowAt:1},{...known,start:"Unfinished",finishedAt:null}]
  assert.deepEqual(nearbyPickups(q,null,member,rides),[])
  assert.deepEqual(nearbyPickups(q,[12.97,77.595],member,rides).map(p=>p.name),["Shops","Club"])
})

for(const kind of ["offer","request"])test(kind+" early arrival keeps the code usable at pickup and protects boarding",t=>{
  let now=start-900000
  t.mock.method(Date,"now",()=>now)
  const s=state(),r={...trip,kind,id:"ride",parentRide:"parent",owner:"owner",guest:"passenger",p:group,peer:group,revision:1,status:"Confirmed"}
  s.rides.push(r)
  const driver=kind==="offer"?r.owner:r.guest,rider=driver===r.owner?r.guest:r.owner
  const run=(user,op)=>privateUpdate(s,user,{op,id:r.id,revision:r.revision,pickupCode:r.pickupCode})
  run(driver,"arrive")
  const code=r.pickupCode
  now=start
  assert.equal(read(s,null,driver)[0].pickupCode,code)
  assert.equal(read(s,null,rider)[0].pickupCode,undefined)
  run(rider,"board")
  assert.equal(r.boardedAt,start)
  assert.equal(r.pickupGrace,undefined)
  now+=300000
  assert.throws(()=>run(rider,"noShow"))
})

test("an arrival marker cannot prevent a passenger reporting a missed meetup after both grace periods",t=>{
  let now=start+120000
  t.mock.method(Date,"now",()=>now)
  const s=state(),r={...trip,id:"ride",parentRide:"parent",owner:"owner",guest:"passenger",p:group,peer:group,revision:1,status:"Confirmed"}
  s.rides.push(r)
  const run=(user,op)=>privateUpdate(s,user,{op,id:r.id,revision:r.revision})
  run(r.guest,"arrive")
  now=start+419999
  assert.throws(()=>run(r.owner,"noShow"))
  now++
  assert.throws(()=>run("other","noShow"))
  run(r.owner,"noShow")
  assert.equal(r.finishedAt,now)
  assert.equal(r.noShowAt,now)
  assert.equal(r.pickupCode,undefined)
  assert.throws(()=>run(r.guest,"noShow"))
})
