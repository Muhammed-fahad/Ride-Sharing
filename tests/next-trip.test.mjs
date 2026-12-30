import test from "node:test"
import assert from "node:assert/strict"
import {nextTrip} from "../app/next-trip.js"
import {departure} from "../app/model.js"
import {translate} from "../app/journey.js"
const trip={id:"1",mine:true,p:{gid:"a",name:"Private member"},parentRide:"parent",kind:"offer",
  start:"School",end:"Park",date:"2030-01-01",time:"12:00",durationMinutes:45,status:"Confirmed",
  point:"Secret gate",pickupCode:"987654",pins:[[12,77]],peer:{name:"Passenger"}}
const start=departure(trip)
const pending={...trip,id:"hold",status:"Pending",pendingUntil:start-1000}
test("shortcut requires a current community and participant, excludes unrelated, expired and completed rides",()=>{
  for(const extra of [{mine:false},{p:{gid:"b"}},{parentRide:null},{archived:true},{finishedAt:1},{noShowAt:1},{status:"Cancelled"},{date:"bad"}])
    assert.equal(nextTrip([{...trip,...extra}],"a",start),null)
  assert.equal(nextTrip([trip],undefined,start),null)
  assert.equal(nextTrip([trip],"a",start-86400001),null)
  assert.equal(nextTrip([trip],"a",start+45*60000),null)
  assert.equal(nextTrip([pending],"a",pending.pendingUntil),null)
  assert.equal(nextTrip([{...pending,pendingUntil:undefined}],"a",start-5000),null)
})
test("active travel outranks a hold, then earliest actionable deadline and upcoming ride",()=>{
  const now=start-3600000
  const first={...pending,id:"first",pendingUntil:now+1000}
  assert.equal(nextTrip([trip,pending,first],"a",now).id,"first")
  assert.equal(nextTrip([pending,trip],"a",start-10000).id,"1")
  assert.equal(nextTrip([trip,{...trip,id:"riding",boardedAt:start-1}],"a",start).id,"riding")
  assert.equal(nextTrip([trip,pending],"a",now+1000).label,"Review request")
  assert.equal(nextTrip([trip],"a",now).label,"Confirmed")
})
test("shortcut omits meeting details, pins and codes and uses the participant's stops",()=>{
  const joined={...pending,parentRide:undefined,mine:false,joined:true,from:"Market",to:"Station"}
  const result=nextTrip([joined],"a",start-5000)
  assert.equal(result.from,"Market")
  assert.equal(result.to,"Station")
  assert.equal(result.label,"Awaiting approval")
  assert.doesNotMatch(JSON.stringify(result),/987654|Private|Passenger|Secret|pins|School|Park/)
  for(const lang of ["kn","ta"])for(const word of ["Your next trip",result.label,"View trip","Approval deadline"])
    assert.notEqual(translate(lang,word),word)
})
