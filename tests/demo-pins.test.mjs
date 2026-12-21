import test from "node:test"
import assert from "node:assert/strict"
import {restoreDemoPins} from "../app/demo-pins.js"
import {demoRoadGraph} from "../app/roads.js"
import {driverMatches} from "../app/driver.js"

const p={gid:"test",area:"test"}
const old={id:"5",owner:"5",p,limit:0,kind:"request",start:"West",end:"East",vehicle:"Car",
  revision:0,date:"2030-01-03",time:"18:10"}
const restore=r=>restoreDemoPins(r,"West","East")
test("Original pinless passenger requests work on the sample road network again",()=>{
  const options={mode:"route",route:["West entrance","Market square"],routePins:[[.002,.001],[.024,.015]],
    vehicle:"Car",groupId:p.gid,memberships:[p],graph:demoRoadGraph,horizon:2880,maxDetourMinutes:5}
  const restored=[old,{...old,id:"6",owner:"6",pins:[null,null]}].map(restore)
  const result=driverMatches(restored,p,options,Date.parse("2030-01-02T12:00:00+05:30"))
  assert.deepEqual(result.map(r=>r.id),["5","6"])
  assert.equal(old.pins,undefined)
  assert.equal(restore(restored[0]),restored[0])
})
test("Do not modify posted, changed, held, archived or already pinned rides",()=>{
  for(const override of [{id:"user-post"},{owner:"0"},{kind:"offer"},{start:"Other"},{guest:"2"},
    {status:"Pending"},{status:"Confirmed"},{archived:true},{via:"Extra"},{pins:[null,[0,1]]}]){
    const ride={...old,...override}
    assert.equal(restore(ride),ride)
  }
})
