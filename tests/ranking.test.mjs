import test from "node:test"
import assert from "node:assert/strict"
import {createDriverMatcher,nextRadius} from "../app/driver.js"

const now=Date.parse("2030-03-02T23:30:00+05:30")
const member={gid:"a",area:"Test Campus"}
const nodes=[[0,0],[0,.001],[0,.002],[0,.003],[0,.004]]
const graph={nodes,edges:[[0,1,200,301,20],[0,2,300,120,null],[0,4,500,1801,100]]}
const scope={vehicle:"Car",groupId:"a",memberships:[member],limit:0,graph}
const options={mode:"open",point:nodes[0],radius:500,sortBy:"eta",horizon:60}
const rides=nodes.slice(1).map((point,i)=>({id:i+1,p:member,kind:"request",vehicle:"Either",limit:0,
  start:"East Gate",end:"West Park",pins:[point,null],date:"2030-03-03",time:"00:00",durationMinutes:30}))
const ids=rows=>rows.map(r=>r.id)

test("Reachable, unknown and late pickups remain distinct, distance order is reversible",()=>{
  const before=structuredClone(rides)
  const match=createDriverMatcher(rides,member,scope)
  assert.deepEqual(match(options,now).map(r=>[r.id,r.pickupMinutes,r.arrivalBand]),
    [[2,2,0],[1,6,0],[3,null,1],[4,31,2]])
  assert.deepEqual(ids(match({...options,sortBy:"distance"},now)),[1,2,3,4])
  assert.deepEqual(ids(match({...options,ignored:new Set([2])},now)),[1,3,4])
  assert.deepEqual(rides,before)
})
test("Vehicle permissions, uncovered points and board changes invalidate pickup assumptions",()=>{
  const bike=createDriverMatcher(rides,member,{...scope,vehicle:"Bike"})
  assert.deepEqual(ids(bike(options,now)),[1,4,2,3])
  assert.equal(bike({...options,point:nodes[3]},now)[0].pickupMinutes,0)
  assert.ok(bike({...options,point:[0,.0005]},now).every(r=>r.pickupMinutes===null))
  assert.deepEqual(createDriverMatcher([],member,scope)(options,now),[])
  assert.deepEqual(createDriverMatcher(rides,null,scope)(options,now),[])
})
test("Sliding window includes both edges across midnight, never expired trips",()=>{
  const match=createDriverMatcher(rides,member,scope)
  assert.equal(match({...options,earliest:30},now).length,4)
  assert.equal(match({...options,horizon:30},now).length,4)
  assert.deepEqual(match({...options,earliest:30},now+1),[])
  assert.deepEqual(match({...options,horizon:30},now-1),[])
  for(const earliest of [-1,60,NaN,Infinity])assert.deepEqual(match({...options,earliest},now),[])
  assert.deepEqual(match(options,now+1800000),[])
})
test("Expansion is one bounded step and never inferred from unknown input",()=>{
  assert.deepEqual([500,1000,2000,5000,700,undefined].map(nextRadius),[1000,2000,5000,null,null,null])
})

test("Arrival order uses seconds even when displayed minutes are tied",()=>{
  const timed={nodes,edges:[[0,1,200,118,null],[0,2,300,61,null]]}
  const match=createDriverMatcher(rides.slice(0,2),member,{...scope,graph:timed})
  assert.deepEqual(match(options,now).map(r=>[r.id,r.pickupMinutes]),[[2,2],[1,2]])
})

import {privateBoard} from "../app/private-board.js"
import {adjacentWindows,pickupDelta} from "../app/match-order.js"
test("Closest approved pickup wins before the result limit, with no disclosure of private stops",()=>{
  const q={gid:"a",kind:"offer",from:"School",to:"Park",date:"2031-03-02",time:"09:30"}
  const sample={p:{...member,name:"Hidden name"},kind:"offer",vehicle:"Car",date:q.date,time:"09:01",
    reviewed:true,start:"School",end:"Park",durationMinutes:40,point:"Hidden gate",cost:25}
  const board={me:{groups:[member]},directory:[{id:"a",status:"Approved"}],
    memberships:[{mine:true,gid:"a",status:"Confirmed"}],
    rides:Array.from({length:25},(_,i)=>({...sample,id:"ordinary"+i}))}
  board.rides.push({...sample,id:"connecting",start:"Hidden origin",via:"School",viaMinutes:29,detourMinutes:4},
    {...sample,id:"exact",time:q.time},{...sample,id:"expiredReview",time:q.time,reviewed:false},
    {...sample,id:"full",time:q.time,occupied:[[0,1]]},{...sample,id:"reverse",start:"Park",end:"School"},
    {...sample,id:"other",p:{gid:"b"}},{...sample,id:"mine",mine:true})
  const result=privateBoard(board,q,true).rides
  const matches=result.filter(r=>!r.mine)
  assert.equal(result.length,21)
  assert.deepEqual(ids(matches.slice(0,2)),["exact","connecting"])
  assert.equal(matches[1].durationMinutes,11)
  assert.equal(pickupDelta(matches[1],q),0)
  assert.equal(pickupDelta(matches[2],q),-29)
  assert.doesNotMatch(JSON.stringify(matches),/Hidden|expiredReview|reverse|other|full/)
  assert.deepEqual(ids(matches),ids(privateBoard({...board,rides:[...board.rides].reverse()},q,true).rides.filter(r=>!r.mine)))
})
test("Retry windows use IST, roll dates and skip past slots",()=>{
  const q={date:"2030-03-02",time:"23:30"}
  assert.deepEqual(adjacentWindows(q,now),[{date:"2030-03-03",time:"00:30"}])
  assert.deepEqual(adjacentWindows({...q,time:"00:05"},now-2*86400000)[0],{date:"2030-03-01",time:"23:05"})
})
