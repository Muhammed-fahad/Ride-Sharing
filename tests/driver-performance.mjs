// Local matching only. The signed-in board has already filtered the audience.
import assert from "node:assert/strict"
import {driverMatches} from "../app/driver.js"
const group={gid:"demo",area:"Test"}
const now=Date.parse("2030-01-01T10:00:00+05:30")
const rows=Array.from({length:4000},(_,i)=>({
  id:String(i),p:group,limit:0,date:"2030-01-01",time:"10:30",kind:"request",vehicle:"Bike",
  pins:[[i%10===0?.001:.03,.001],null],start:i%10===0?"Gate":"Park",end:"Station"
}))
for (const mode of ["open","route"]){
  const options={mode,point:[0,0],radius:2000,route:["Gate","Station"],vehicle:"Bike",groupId:"demo",memberships:[group]}
  const timings=[]
  for(let i=0;i<25;i++){
    const t=performance.now()
    const result=driverMatches(rows,group,options,now)
    if(i>=5)timings.push(performance.now()-t)
    assert.equal(result.length,400)
    assert.ok(result.every(r=>r.start==="Gate"))
  }
  timings.sort((a,b)=>a-b)
  console.log(JSON.stringify({mode,requests:rows.length,matched:400,runs:20,p50Ms:+timings[9].toFixed(2),p95Ms:+timings[18].toFixed(2)}))
}
