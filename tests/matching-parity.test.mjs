import test from "node:test"
import assert from "node:assert/strict"
import {driverMatches} from "../app/driver.js"
import {metres} from "../app/geo.js"

// Independent full scan of Sprint 9's default behaviour. No production index,
// ranking, route matcher, time utilities or scope resolver in the oracle.
const epoch=Date.parse("2030-01-08T23:45:00+05:30")
const here={gid:"anchor",area:"Campus"}
const joined={gid:"second",area:"Annex"}
const neighbour={gid:"near",area:"Campus"}
const distant={gid:"far",area:"Elsewhere"}
const route=["Gate A","Bus stop","Gate B"]
const point=[0,0]
const normalize=text=>text.trim().toLowerCase().replace(/\s+/g," ")
const minute=r=>(Date.parse(r.date+"T"+r.time+":00+05:30")-epoch)/60000
function at(offset){
  const date=new Date(epoch+19800000+offset*60000).toISOString()
  return {date:date.slice(0,10),time:date.slice(11,16)}
}

function reference(rows,opts,elapsed) {
  const {groupId,limit,memberships,vehicle,mode,radius,horizon=60,ignored}=opts
  const blocked=rows.filter(r=>!r.archived && (r.mine||r.joined) && r.status==="Confirmed")
  const allowedGroups=new Map(memberships.map(m=>[m.gid,m]))
  const stops=route.map(normalize)
  const output=[]
  for(const r of rows) {
    if(r.kind!=="request" || r.past || r.mine || r.joined || r.status || r.guest || r.archived || ignored.has(r.id)) continue
    const time=minute(r)
    if(time<=elapsed || time>elapsed+horizon || !(r.vehicle==="Either" || r.vehicle===vehicle)) continue
    if(blocked.some(b=>time<minute(b)+(b.durationMinutes??60) && minute(b)<time+(r.durationMinutes??60))) continue
    // These fixtures have two joined groups, one unjoined neighbour on the
    // same campus, and one unrelated group. No implied GPS-based membership.
    let via
    if(groupId===""||groupId==="discover"||groupId===r.p.gid) via=allowedGroups.get(r.p.gid)
    if(!via&&(groupId==="discover"||groupId==="range")&&allowedGroups.has(here.gid)){
      if(r.p===here || (r.p===neighbour && limit>=1 && r.limit>=1)) via=here
    }
    if(!via)continue
    let distance
    if(mode==="open"){
      if(!r.pins?.[0])continue
      const separation=metres(opts.point,r.pins[0])
      if(separation>radius)continue
      distance=Math.round(separation)
    }else{
      const start=stops.indexOf(normalize(r.start))
      if(start<0||stops.indexOf(normalize(r.end))<=start) continue
    }
    output.push([r.id,via.gid,r.start,r.end,distance,time])
  }
  return output.sort((a,b)=>(a[4]??0)-(b[4]??0)||a[5]-b[5]||a[0].localeCompare(b[0]))
}

function fixtures(dense) {
  let seed=dense?30211:59017
  function pick(values){
    seed=(1664525*seed+1013904223)>>>0
    return values[Math.floor(seed/4294967296*values.length)]
  }
  const rows=[]
  const ignored=new Set()
  const offsets=dense?[0,.001,.002,-.001,.003,-.005]:[.001,.02,-.03,.06,-.09,.35,.5]
  for(let n=0;n<700;n++){
    const id=String(n)
    const [start,end]=pick([["Gate A","Gate B"],["GATE  A","bus STOP"],["Bus stop","Gate B"],["Gate B","Gate A"],["East","Gate B"]])
    const pickup=pick([null,[pick(offsets),pick(offsets)],[pick(offsets),pick(offsets)]])
    // A nearby destination must never be substituted for a missing pickup.
    rows.push({id,start,end,...at(pick([-1,0,6,10,15,29,30,31,45,60,61,120,180,182])),
      durationMinutes:pick([5,10,30,undefined]),vehicle:pick(["Car","Bike","Either"]),
      kind:"request",p:pick([here,here,joined,neighbour,distant]),limit:pick([0,0,1,4]),
      pins:[pickup,[0,0]],...pick([{}, {}, {}, {}, {}, {}, {}, {}, {kind:"offer"}, {mine:true},
        {guest:"hold"}, {joined:true}, {past:true}, {status:"Pending"}, {archived:true}])})
    if(pick([true,false,false,false,false,false]))ignored.add(id)
  }
  // Crossing midnight, an in-progress booking, the adjacency boundary,
  // archived rides, and a booking belonging to a different user.
  rows.push(
    {kind:"offer",id:"mine",status:"Confirmed",mine:true,past:true,...at(-10),durationMinutes:16},
    {kind:"offer",id:"joined",status:"Confirmed",joined:true,...at(30),durationMinutes:15},
    {kind:"offer",id:"archive",status:"Confirmed",mine:true,archived:true,...at(0),durationMinutes:190},
    {kind:"offer",id:"other",status:"Confirmed",...at(0),durationMinutes:190})
  return {rows,ignored}
}

for(const dense of [false,true]){
  test("Sprint 9 ordered match parity on "+(dense?"dense":"sparse")+" boards, scope and time changes",()=>{
    const {rows,ignored}=fixtures(dense)
    const before=structuredClone(rows)
    const count={open:0,route:0}
    for(const mode of ["open","route"]){
      for(const [groupId,limit,memberships] of [["discover",4,[here,joined]],["",0,[here,joined]],
          ["anchor",0,[here,joined]],["second",0,[here,joined]],["range",1,[here]],["discover",0,[here]],["discover",4,[]]]){
        for(const [radius,vehicle,horizon,elapsed] of [[500,"Bike",30,0],[2000,"Car",undefined,0],[5000,"Bike",180,5]]){
          const opts={point,mode,route,groupId,memberships,limit,horizon,radius,ignored,vehicle}
          const expected=reference(rows,opts,elapsed)
          const found=driverMatches(rows,here,opts,epoch+elapsed*60000)
          const summary=found.map(r=>[r.id,r.viaGroup?.gid,r.pickup,r.drop,r.pickupMetres,minute(r)])
          assert.deepEqual(summary,expected,JSON.stringify({mode,groupId,limit,radius,horizon,elapsed}))
          count[mode]+=found.length
        }
      }
    }
    assert.ok(count.open>0 && count.route>0)
    assert.deepEqual(rows,before)
  })
}

test("Matching re-evaluates ignored IDs, audience and membership for the same board snapshot",()=>{
  const child={gid:"child",parent:here.gid,area:"Elsewhere"}
  const rows=[{id:"parent-only",kind:"request",vehicle:"Either",start:"Gate A",end:"Gate B",
    pins:[point,null],limit:5,p:child,...at(20)}]
  for(const mode of ["open","route"]){
    const opts={point,mode,route,groupId:"discover",memberships:[here],limit:0,radius:500,vehicle:"Bike",ignored:new Set()}
    const find=()=>driverMatches(rows,here,opts,epoch).map(r=>r.id)
    assert.deepEqual(find(),["parent-only"])
    opts.ignored.add("parent-only")
    assert.deepEqual(find(),[])
    opts.ignored.clear()
    opts.memberships=[]
    assert.deepEqual(find(),[])
    opts.memberships=[here]
    opts.groupId="second"
    assert.deepEqual(find(),[])
    opts.groupId="discover"
    assert.deepEqual(find(),["parent-only"])
  }
})
