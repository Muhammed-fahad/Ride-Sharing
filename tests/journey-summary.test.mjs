import test from "node:test"
import assert from "node:assert/strict"
import {journeySummary} from "../app/journey-summary.js"

const trip={kind:"offer",start:"Gate",via:"Park",via2:"City Hall",end:"Metro",date:"2030-12-31",time:"23:50",durationMinutes:60,viaMinutes:15,via2Minutes:30,cost:80,
  pins:[[0,0],[0,.01],[0,.03],[0,.09]]}

test("Selected segment uses the posted stop offsets, exact pins and full trip contribution",()=>{
  const result=journeySummary(trip," PARK ","City   Hall")
  assert.match(result.pickup,/1 Jan.*12:05.*IST/i)
  assert.match(result.arrival,/1 Jan.*12:20.*IST/i)
  assert.equal(result.minutes,15)
  assert.equal(result.distance,"2.2 km")
  assert.equal(result.amount,"₹80")
  assert.match(result.note,/full trip/)
  assert.deepEqual(journeySummary({...trip,from:"Park",to:"City Hall"}),result)
})

test("Request budgets retain zero, free offers are explicit and missing amounts stay unknown",()=>{
  const request={...trip,kind:"request",cost:"0"}
  const result=journeySummary(request)
  assert.equal(result.label,"Passenger budget")
  assert.equal(result.amount,"₹0")
  assert.equal(result.minutes,60)
  assert.match(result.pickup,/31 Dec.*11:50.*IST/i)
  assert.match(result.arrival,/1 Jan.*12:50.*IST/i)
  assert.equal(journeySummary({...trip,cost:0}).amount,"Free")
  for (const cost of [undefined,null,"",false,"1.5",-1,1000]) assert.equal(journeySummary({...trip,cost}).amount,null)
})

test("Missing timetable, bad dates or unreliable pins never create a false ETA or road length",()=>{
  for(const viaMinutes of [undefined,0,31,NaN]){
    const result=journeySummary({...trip,viaMinutes},"Park","Metro")
    assert.equal(result.pickup,null)
    assert.equal(result.minutes,null)
    assert.match(result.arrival,/IST/)
  }
  for(const date of ["2030-02-29","bad",null]) assert.equal(journeySummary({...trip,date}).arrival,null)
  assert.equal(journeySummary({...trip,time:"24:00"}).pickup,null)
  assert.equal(journeySummary({...trip,durationMinutes:undefined}).arrival,null)
  for(const pins of [null,[[0,0],[0,.09]],[[0,0],null,null,null],[[0,0],null,null,[91,0]]])
    assert.equal(journeySummary({...trip,pins}).distance,null)
  assert.equal(journeySummary({...trip,pins:[[0,0],null,null,[0,0]]}).distance,"Under 100 m")
})

test("Unknown, reverse, ambiguous and zero-length stop pairs have no valid journey",()=>{
  for (const [from,to] of [["Metro","Park"],["Unknown","Metro"],["Gate","Gate"]])
    assert.equal(journeySummary(trip,from,to),null)
  assert.equal(journeySummary({...trip,via:"Gate"}),null)
  assert.equal(journeySummary({}),null)
})

import {dashboard,bookingState,otherMember} from "../app/booking-status.js"
const start=Date.parse("2030-12-31T23:50:00+05:30")
const booking={...trip,id:"leg",parentRide:"post",mine:true,kind:"offer",status:"Confirmed",
  p:{name:"Alex",co:"Club"},peer:{name:"Sam",co:"Club"}}
test("Booking profile is role-specific and absent until confirmed",()=>{
  assert.equal(otherMember({...booking,status:"Pending"}),null)
  assert.equal(otherMember({...booking,mine:false}),null)
  assert.deepEqual(otherMember(booking),{name:"Sam",co:"Club",role:"Passenger"})
  assert.equal(otherMember({...booking,kind:"request"}).role,"Driver")
  assert.equal(otherMember({...booking,mine:false,joined:true}).name,"Alex")
  assert.equal(otherMember({...booking,mine:false,joined:true,kind:"request"}).role,"Passenger")
})
test("Dashboard prioritises current pickups, pending decisions, plans and listings",()=>{
  const pending={...booking,id:"ask",status:"Pending",time:"23:59",pendingUntil:start+100}
  const groups=dashboard([pending,{...pending,id:"first",pendingUntil:start+50},booking,
    {...booking,time:"23:59",date:"2031-01-01"},{...trip,mine:true,time:"23:59"},
    {...booking,boardedAt:start-1,finishedAt:start},{...booking,mine:false}],start)
  assert.deepEqual(groups.map(g=>g.title),["Active trips","Pending","Upcoming","Listings","History"])
  assert.deepEqual(groups[1].rows.map(x=>x.ride.id),["first","ask"])
  assert.equal(groups.flatMap(g=>g.rows).length,6)
  assert.equal(bookingState(pending,start+100).status,"Expired")
  assert.equal(bookingState({...booking,arrivedAt:start},start).step,2)
  assert.equal(bookingState({...booking,boardedAt:start},start).step,3)
  assert.equal(bookingState({...booking,noShowAt:start,finishedAt:start},start).step,null)
})
