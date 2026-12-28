import test from "node:test"
import assert from "node:assert/strict"
import {routeFit} from "../app/compatibility.js"
import {tripSeconds,compileTrips,demoRoadGraph} from "../app/roads.js"

const nodes=[[0,0],[.001,.001],[0,.002],[.001,.003],[0,.004]]
const [a,p,v,q,b]=nodes
const graph={nodes,edges:[
  [0,4,500,31,31],[0,2,300,60,50],[2,4,300,60,50],
  [0,1,100,40,40],[1,2,100,50,50],[2,3,100,40,40],[3,4,100,50,50],
  [1,3,200,30,null],[3,1,200,30,15]
]}
const request={start:"North gate",end:"Station",pins:[p,q]}
const plan={route:["A","Via","B"],routePins:[a,v,b],vehicle:"Car",graph,maxDetourMinutes:1}

test("Exact ordered stops remain eligible without graph coverage, including longer itineraries",()=>{
  const route=["first","NORTH   gate","middle","Station","last"]
  assert.deepEqual(routeFit({...request,pins:null},{route}),{exact:true,detourMinutes:0})
  assert.equal(routeFit(request,{route:route.toReversed()}),null)
  for(const invalid of [[],["A","A"],["A"," a "],["A",null],["A",,"B"]])
    assert.equal(routeFit(request,{...plan,route:invalid}),null)
})

test("Both inserted stops keep the original via and compare raw extra seconds before rounding",()=>{
  assert.equal(tripSeconds([a,v,b],graph,"Car"),120)
  assert.equal(tripSeconds([a,p,v,q,b],graph,"Car"),180)
  assert.deepEqual(routeFit(request,plan),{exact:false,detourMinutes:1})
  assert.equal(routeFit(request,{...plan,vehicle:"Bike"}),null)
  const changed=structuredClone(graph)
  changed.edges[3][3]++
  assert.equal(routeFit(request,{...plan,graph:changed}),null)
  assert.deepEqual(routeFit(request,{...plan,graph:changed,maxDetourMinutes:2}),{exact:false,detourMinutes:2})
  for(const cap of [0,-1,Infinity,NaN,1.2,null,undefined])
    assert.equal(routeFit(request,{...plan,maxDetourMinutes:cap}),null)
})

test("No detour may reverse order or move behind a planned stop, even on two-way roads",()=>{
  const relaxed={...plan,maxDetourMinutes:100}
  assert.equal(routeFit({...request,pins:[q,p]},relaxed),null)
  assert.equal(routeFit({...request,start:"Via",pins:[null,p]},relaxed),null)
  assert.equal(routeFit({...request,end:"Via",pins:[q,null]},relaxed),null)
  assert.equal(routeFit({...request,end:"Via",pins:[p,null]},relaxed).detourMinutes,1)
  assert.equal(routeFit({...request,start:"Via",pins:[null,q]},relaxed).detourMinutes,1)
  assert.equal(routeFit({...request,pins:[q,q]},relaxed),null)
  assert.equal(routeFit({...request,end:"B",pins:[p,v]},relaxed),null)
  for(const pins of [[[0,-.001],q],[p,[0,.005]]])
    assert.equal(routeFit({...request,pins},{...relaxed,trips:()=>90}),null)
})

test("Uncovered, malformed, prohibited and disconnected plans never invent an estimate",()=>{
  for(const pins of [[p,null],[],[null,q],null,undefined,[p,["0",0]],[[0,.0001],q]])
    assert.equal(routeFit({...request,pins},plan),null)
  assert.equal(routeFit(request,{...plan,graph:null}),null)
  assert.equal(routeFit(request,{...plan,routePins:[a,b]}),null)
  assert.equal(tripSeconds([p,q],graph,"Bike"),90)
  assert.equal(tripSeconds([p,q],{nodes,edges:[[1,3,200,30,null]]},"Bike"),null)
  assert.equal(tripSeconds([b,a],graph,"Car"),null)
  assert.equal(tripSeconds([a,a],graph,"Car"),0)
  assert.equal(tripSeconds([v,v],null,"Car"),null)
  assert.equal(tripSeconds([a,a],graph,"Either"),null)
  assert.equal(tripSeconds([a,a,v,b],graph,"Car"),null)
  assert.equal(tripSeconds([a,,b],graph,"Car"),null)
})

test("Shared graph compiler preserves directed times across a route crossing the date line",()=>{
  const wrapped={...graph,nodes:nodes.map(([lat,lng])=>[lat,Number((lng>=.002?lng-180.002:lng+179.998).toFixed(3))])}
  const [a,p,v,q,b]=wrapped.nodes
  const trips=compileTrips(wrapped,"Car")
  assert.equal(trips([a,b]),31)
  assert.equal(trips([b,a]),null)
  assert.deepEqual(routeFit({...request,pins:[p,q]},{...plan,routePins:[a,v,b],trips}),{exact:false,detourMinutes:1})
})

test("Demo detours require consent even if a new pair is already on the fastest route",()=>{
  const [a,,,p,,q,,b]=demoRoadGraph.nodes
  const options={...plan,route:["A","B"],routePins:[a,b],graph:demoRoadGraph}
  assert.deepEqual(routeFit({...request,pins:[p,q]},options),{exact:false,detourMinutes:0})
  assert.equal(routeFit({...request,pins:[p,q]},{...options,maxDetourMinutes:0}),null)
})

test("Pin-assisted matching rejects identical names with reversed or conflicting coordinates",()=>{
  const named={start:"A",end:"B"}
  for(const pins of [[b,a],[a,q],[p,null]])assert.equal(routeFit({...named,pins},plan),null)
  for(const pins of [[a,b],[null,b],undefined])assert.equal(routeFit({...named,pins},plan).exact,true)
  assert.equal(routeFit({...named,pins:[b,a]},{route:plan.route}).exact,true)
})
