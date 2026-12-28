import test from "node:test"
import assert from "node:assert/strict"
import {driverMatches} from "../app/driver.js"
import {metres} from "../app/geo.js"

const now=Date.parse("2030-03-02T23:30:00+05:30")
const member={gid:"a",area:"Test Campus"}
const other={gid:"b",area:member.area}
const request={id:"r",p:member,kind:"request",vehicle:"Either",limit:0,
  start:"East Gate",end:"West Park",pins:[[0,.002],null],date:"2030-03-03",time:"00:00",durationMinutes:30}
const options={mode:"open",point:[0,0],radius:500,vehicle:"Bike",groupId:"a",memberships:[member],limit:0,horizon:60}
function find(changes,extra={}) {
  return driverMatches(changes.map(row=>({...request,...row})),member,{...options,...extra},now)
}
const ids=matches=>matches.map(r=>r.id)

test("Open Ride uses only origin pins and compares distance before rounding",()=>{
  const distance=metres(options.point,request.pins[0])
  assert.deepEqual(find([{}],{radius:distance-.01}),[])
  const [r]=find([{}],{radius:distance})
  assert.equal(r.pickupMetres,Math.round(distance))
  assert.deepEqual([r.pickup,r.drop,r.viaGroup],[request.start,request.end,member])
  for (const pin of [null,undefined,[Infinity,0],[0,360],[0],[0,"0"],[0,.01]]) {
    assert.deepEqual(find([{pins:[pin,[0,0]]}]),[])
    assert.deepEqual(find([{}],{point:pin,radius:100}),[])
  }
  for(const extra of [{mode:"other"},{radius:NaN},{radius:0},{vehicle:"Any vehicle"},{horizon:Infinity}])
    assert.deepEqual(find([{}],extra),[])
})

test("Open Ride ranks nearest first, then earliest departure and stable IDs without mutating the board",()=>{
  const rides=[{...request,id:"far",time:"00:01"},{...request,id:"near",pins:[[0,0],null],time:"00:20"},
    {...request,id:"b"},{...request,id:"a"}]
  const copy=structuredClone(rides)
  const matches=driverMatches(rides,member,options,now)
  assert.deepEqual(ids(matches),["near","a","b","far"])
  assert.deepEqual(rides,copy)
  assert.equal(matches.some(m=>m.point===options.point),false)
})

test("Route Ride needs the full ordered passenger journey, no GPS or pins",()=>{
  const route=["First"," east  gate ","Next","WEST PARK","Last"]
  const plan={mode:"route",route,point:null}
  const matches=find([{pins:null,id:"later",time:"00:01"},{pins:null,id:"early"},{id:"partial",end:"West"},
    {id:"reverse",start:request.end,end:request.start},{id:"unknown",start:"East"}],plan)
  assert.deepEqual(ids(matches),["early","later"])
  assert.equal("pickupMetres" in matches[0],false)
  for(const invalid of [null,[],["East Gate"],["East Gate","","West Park"],[...route,"east gate"]])
    assert.deepEqual(find([{}],{...plan,route:invalid}),[])
})

test("Both driver modes preserve community choice and membership even for identical stops",()=>{
  const row={p:other}
  for(const changes of [{},{mode:"route",route:[request.start,request.end]}]){
    assert.deepEqual(find([row],{...changes,groupId:"discover",limit:4}),[])
    assert.deepEqual(find([row],{...changes,memberships:[member,other]}),[])
    assert.deepEqual(find([row],{...changes,memberships:[]}),[])
    const [r]=find([row],{...changes,groupId:"",memberships:[member,other]})
    assert.equal(r.viaGroup.gid,"b")
    assert.deepEqual(find([{...row,limit:1}],{...changes,groupId:"range",limit:0}),[])
    assert.equal(find([{...row,limit:1}],{...changes,groupId:"range",limit:1})[0].viaGroup.gid,"a")
  }
})

test("Only open, compatible, unignored future requests inside the selected horizon appear",()=>{
  const rows=[{kind:"offer"},{mine:true},{joined:true},{status:"Pending"},{status:"Confirmed"},{guest:"held"},
    {past:true},{archived:true},{vehicle:"Car"},{date:"2030-03-02",time:"23:30"},{time:"00:31"}]
  assert.deepEqual(find(rows.map((r,i)=>({...r,id:String(i)}))),[])
  assert.deepEqual(find([{}],{ignored:new Set(["r"])}),[])
  assert.deepEqual(ids(find([{time:"00:30",vehicle:"Bike"},{}])),["r"])
})

test("Existing confirmed trips block overlaps across midnight including departures already underway",()=>{
  const booking={id:"booked",kind:"offer",status:"Confirmed",past:true,date:"2030-03-02",time:"23:15",durationMinutes:60}
  for(const involvement of [{mine:true},{joined:true}]) {
    const own={...booking,...involvement}
    assert.deepEqual(find([{},own]),[])
    assert.deepEqual(ids(find([{time:"00:15"},own])),["r"])
    assert.deepEqual(ids(find([{}, {...own,archived:true}])),["r"])
  }
  assert.deepEqual(ids(find([{},booking])),["r"])
})
