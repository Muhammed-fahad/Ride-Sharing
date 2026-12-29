import test from "node:test"
import assert from "node:assert/strict"
import {privateUpdate,privateView} from "../app/private-board.js"
import {trustView,signals,driverValid} from "../app/trust.js"
import {checkRoute,routeDistance} from "../app/deviation.js"

const now=Date.parse("2030-01-01T10:00:00+05:30")
function setup(t){
  t.mock.method(Date,"now",()=>now)
  const p={gid:"g",co:"Campus"}
  const people=["driver","guest","reviewer","friend"]
  const s={users:Object.fromEntries(people.map(name=>[name,{name,groups:[p]}])),
    dir:[{id:"g",co:"Campus",type:"Workplace",status:"Approved"}],
    links:people.map(user=>({id:user,gid:"g",user,status:"Confirmed"})),
    rides:[],flags:[],trust:[]}
  const trip={id:"trip",owner:"driver",guest:"guest",p,peer:p,parentRide:"parent",kind:"offer",
    vehicle:"Car",status:"Confirmed",start:"Park",end:"Lake",date:"2030-01-01",time:"10:30",durationMinutes:45,legs:[0,1]}
  const run=(u,a,role=false,identity={})=>privateUpdate(s,u,a,role,role,identity)
  const read=u=>trustView(s,u,false,Date.now()).trust
  return {s,trip,run,read}
}
test("work domain is server-bound and membership needs two checks and independent review",t=>{
  const {s,run}=setup(t)
  s.links.pop()
  const a={op:"apply",gid:"g",work:"yes",email:"fake@example.org"}
  const domains={g:"example.org"}
  assert.throws(()=>run("friend",a,false,{email:"a@sub.example.org",domains}))
  run("friend",a,false,{email:"a@EXAMPLE.ORG",domains})
  const l=s.links.at(-1)
  assert.equal(l.workMatch,true)
  assert.equal(l.status,"Pending")
  const approve={op:"member",lid:l.id,status:"Confirmed",checkedMember:"yes",checkedAdult:"yes"}
  assert.throws(()=>run("friend",approve,true))
  assert.throws(()=>run("reviewer",{...approve,checkedAdult:false},true))
  run("reviewer",approve,true)
  assert.equal(l.checkedAt,now)
  assert.throws(()=>run("friend",{op:"profile",name:"Wayfolk Support",adult:true}))
})
test("driver checks require independent proof, expire and revoke bookings",t=>{
  const {s,run,read,trip}=setup(t)
  const application={op:"applyDriver",vehicle:"Car",attest:true}
  run("driver",application)
  const ref=read("driver").reviews[0].id
  assert.deepEqual(read("guest").reviews,[])
  const a={op:"reviewDriver",decision:"Approved",ref,revision:0,until:"2030-02-01",licence:true,identity:true,registration:true,insurance:true}
  assert.throws(()=>run("driver",a,true))
  assert.throws(()=>run("guest",a))
  assert.throws(()=>run("reviewer",{...a,licence:false},true))
  assert.throws(()=>run("reviewer",{...a,until:"2030-02-30"},true))
  run("reviewer",a,true)
  assert.throws(()=>run("reviewer",a,true))
  assert.throws(()=>run("driver",{op:"profile",name:"Another",adult:true}))
  assert.equal(driverValid(s,"driver","Car",now),true)
  assert.equal(driverValid(s,"driver","Bike",now),false)
  assert.equal(driverValid(s,"driver","Car",Date.parse("2030-02-01")),false)
  s.rides.push(trip)
  run("reviewer",{...a,revision:1,decision:"Revoked"},true)
  assert.equal(trip.archived,true)
  assert.equal(driverValid(s,"driver","Car",now),false)
})
test("expired applications can be renewed but never approve a new vehicle automatically",t=>{
  const {s,run,read}=setup(t)
  s.trust.push({kind:"driver",user:"driver",vehicle:"Car",status:"Approved",expires:now})
  run("driver",{op:"applyDriver",vehicle:"Car",attest:true})
  assert.deepEqual(read("driver").reviews.map(r=>r.status),["Pending"])
  assert.throws(()=>run("driver",{op:"post",kind:"offer",vehicle:"Car",time:"12:00",date:"2030-01-01"}),/review/)
})
test("trusted trip grants are one-use, time-limited, revocable and scoped",t=>{
  const {s,run,trip,read}=setup(t)
  s.rides.push(trip)
  run("friend",{op:"contactCode"})
  const a={op:"shareTrip",code:read("friend").contactCode.code,id:trip.id}
  assert.throws(()=>run("reviewer",a))
  run("guest",a)
  assert.throws(()=>run("driver",a))
  const grant=read("friend").following[0]
  assert.equal(grant.start,"Park")
  assert.deepEqual(read("reviewer").following,[])
  assert.deepEqual(trustView(s,"friend",false,grant.expires).trust.following,[])
  const stop={op:"stopShare",ref:grant.id}
  assert.throws(()=>run("reviewer",stop))
  run("friend",stop)
  assert.deepEqual(read("friend")?.following??[],[])
})
test("preset updates throttle, a block closes both sides and releases occupancy",t=>{
  const {s,trip,run,read}=setup(t)
  s.rides.push(trip,{...trip,id:"parent",parentRide:null,guest:null,status:null,occupied:[[0,1]]})
  const a={op:"signal",id:"trip",message:signals[0]}
  assert.throws(()=>run("guest",{...a,message:"contact me"}))
  run("guest",a)
  assert.equal(s.users.driver.activity[0].message,signals[0])
  assert.equal(s.users.driver.activity[0].bookingId,"trip")
  assert.equal(read("guest").signalUntil,s.users.driver.activity[0].at+30000)
  assert.equal(read("driver").signalUntil,undefined)
  assert.equal(read("friend").signalUntil,undefined)
  assert.throws(()=>run("friend",a))
  run("driver",{...a,message:"Got it, thank you"})
  assert.equal(s.users.guest.activity[0].message,"Got it, thank you")
  assert.throws(()=>run("guest",a))
  assert.throws(()=>run("friend",{op:"blockMember",id:"trip"}))
  run("guest",{op:"blockMember",id:"trip"})
  assert.equal(trip.archived,true)
  assert.deepEqual(s.rides[1].occupied,[])
  const ref=read("guest").blocks[0].id
  assert.throws(()=>run("driver",{op:"unblock",ref}))
  run("guest",{op:"unblock",ref})
  assert.equal(trip.archived,true)
})
test("only completed participants can rate once and individual scores stay private",t=>{
  const {s,trip,run}=setup(t)
  s.rides.push(trip)
  const a={op:"rateTrip",id:"trip",score:5}
  assert.throws(()=>run("guest",a))
  trip.boardedAt=now
  assert.throws(()=>run("driver",{op:"deleteAccount",confirm:"DELETE"}))
  trip.finishedAt=now+1
  assert.throws(()=>run("friend",a))
  assert.throws(()=>run("driver",{...a,score:6}))
  run("guest",a)
  assert.throws(()=>run("guest",a))
  assert.equal(privateView(s,"driver",false,false).rides[0].rating,undefined)
  run("driver",a)
  assert.equal(privateView(s,"driver",false,false).rides[0].rated,true)
})
test("deviation uses distinct positions, segment projection and recovery hysteresis",()=>{
  const legs=[[[12,77],[12,77.1]]]
  assert.ok(routeDistance([12,77.05],legs)<1)
  const point=[12.01,77.05],first=checkRoute(null,point,legs)
  assert.equal(checkRoute(first,point,legs).alert,false)
  const alert=checkRoute(first,[12.02,77.05],legs)
  assert.equal(alert.alert,true)
  assert.equal(checkRoute(alert,[12.004,77.05],legs).alert,true)
  assert.equal(checkRoute(alert,[12.001,77.05],legs).alert,false)
  assert.equal(checkRoute(null,point,[]).unavailable,true)
})
test("blocked members cannot be approved together as passengers on a shared leg",t=>{
  const {s,run}=setup(t)
  s.trust.push({kind:"driver",user:"driver",vehicle:"Car",status:"Approved",expires:now+86400000})
  run("driver",{op:"post",activeId:"g",kind:"offer",start:"Park",end:"Lake",point:"Gate",vehicle:"Car",
    capacity:3,cost:10,date:"2030-01-01",time:"11:00",durationMinutes:45,limit:0})
  const [parent]=s.rides
  const query={gid:"g",kind:"offer",from:parent.start,to:parent.end,time:parent.time,date:parent.date}
  const join=user=>run(user,{op:"join",activeId:"g",from:parent.start,to:parent.end,id:parent.id,revision:parent.revision,query})
  const accept=r=>run("driver",{op:"approve",id:r.id,revision:r.revision})
  accept(join("guest"))
  const next=join("friend")
  s.trust.push({kind:"block",user:"friend",target:"guest"})
  assert.throws(()=>accept(next),/unavailable/)
  s.trust.pop()
  accept(next)
  assert.equal(parent.occupied.length,2)
})
