// Run with Node 24 and the path to a trusted, extracted Sprint 9 Wayfolk directory.
import {resolve} from "node:path"
import {pathToFileURL} from "node:url"
import assert from "node:assert/strict"
import {createDriverMatcher} from "../app/driver.js"
if(!process.argv[2])throw Error("Pass the path to the Sprint 9 checkout")
const {driverMatches}=await import(pathToFileURL(resolve(process.argv[2],"app/driver.js")))
const now=Date.parse("2030-03-02T23:30:00+05:30")
const member={gid:"test",area:"Synthetic"}
const opts={vehicle:"Car",groupId:"test",memberships:[member],limit:0,mode:"open",radius:1000,horizon:60}
const stats=times=>{
  const values=times.toSorted((a,b)=>a-b)
  const p=n=>+values[Math.ceil(n*values.length)-1].toFixed(3)
  return {p50Ms:p(.5),p95Ms:p(.95)}
}
const results=[]
for(const density of ["sparse","dense"]){
  const rows=Array.from({length:3000},(_,i)=>{
    const range=density==="sparse"?401:19
    const coord=n=>((n%range)-(range-1)/2)/1000
    return {id:String(i),p:member,kind:"request",vehicle:"Either",limit:0,start:"Gate",end:"Square",
      pins:[[coord(i),coord(Math.floor(i/range)*13+i*7)],null],date:"2030-03-03",time:"00:"+String(i%30).padStart(2,"0"),durationMinutes:30}
  })
  const baseline=[],cold=[],warm=[],counts=[]
  const reuse=createDriverMatcher(rows,member,opts)
  for(let i=-3;i<30;i++){
    const query={...opts,point:[(i%5)/1000,(i%7)/1000]}
    function timed(times,run){
      const begin=performance.now(),matches=run()
      if(i>=0)times.push(performance.now()-begin)
      return matches.map(r=>r.id)
    }
    const old=timed(baseline,()=>driverMatches(rows,member,query,now))
    assert.deepEqual(timed(cold,()=>createDriverMatcher(rows,member,opts)(query,now)),old)
    assert.deepEqual(timed(warm,()=>reuse(query,now)),old)
    if(i>=0)counts.push(old.length)
  }
  results.push({density,requests:rows.length,queries:counts.length,orderedParity:true,minMatches:Math.min(...counts),
    maxMatches:Math.max(...counts),sprint9:stats(baseline),sprint10Rebuild:stats(cold),sprint10Reuse:stats(warm)})
}
console.log(JSON.stringify({node:process.version,localSynthetic:true,results},null,2))
