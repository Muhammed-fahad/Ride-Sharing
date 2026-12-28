import test from "node:test"
import assert from "node:assert/strict"
import {metres} from "../app/geo.js"
import {pickupIndex} from "../app/spatial.js"

const ride = (point,id=0) => ({id, pins:[point,null]})

test("Pickup index rejects malformed pins, fixes and unsupported radii",()=>{
  const here=[0,0]
  const bad=[null,undefined,{},[0],Array(2),["0",0],[0,NaN],[Infinity,0],[0,181],[-91,0],[0,0,0]]
  const local=ride(here)
  const index=pickupIndex([null,{}, {pins:{0:here}}, {pins:[null,here]},...bad.map(p=>ride(p)),local])
  assert.deepEqual(index(here,5000),[local])
  for(const point of bad) assert.deepEqual(index(point,2000),[])
  for(const radius of [0,-1,"5",null,undefined,Infinity,NaN,5000.1]) assert.deepEqual(index(here,radius),[])
  for(const rows of [null,{},[],undefined]) assert.deepEqual(pickupIndex(rows)(here,1),[])
})

test("Stable source order and exact inclusive distance survive cell crossings and repeated queries",()=>{
  const here=[0,0]
  const rows=Object.freeze([[0,.024],[.01,0],[-.021,0],[0,-.024],[0,0],[0,.024]].map((p,i)=>Object.freeze(ride(p,i))))
  const index=pickupIndex(rows)
  const distance=metres(here,rows[0].pins[0])
  assert.deepEqual(index(here,distance-.001),[rows[1],rows[2],rows[4]])
  const all=index(here,distance)
  assert.equal(all.length,rows.length)
  all.forEach((r,i)=>assert.equal(r,rows[i]))
  all.pop()
  assert.deepEqual(index([10,10],5000),[])
  assert.deepEqual(index(here,5000),rows)
})

test("Nearby pickups across the date line and over either pole remain eligible",()=>{
  for (const [centre,pin] of [
    [[0,179.999],[0,-179.999]], [[90,0],[89.99,-178]],
    [[-89.999,-45],[-89.999,135]], [[89.999,60],[89.999,-120]]
  ]){
    const row=ride(pin)
    assert.equal(pickupIndex([row])(centre,metres(centre,pin))[0],row)
  }
})

test("Seeded dense and sparse global queries match an exhaustive geodesic scan",()=>{
  let seed=82173
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const world=()=>[random()*180-90,random()*360-180]
  const centres=[[0,180],[0,-180],[90,0],[-90,0],[0,0],...Array.from({length:40},world)]
  const pins=Array.from({length:500},world)
  for(const [lat,lng] of centres){
    for(let j=0;j<75;j++) pins.push([
      Math.min(90,Math.max(-90,lat+(random()-.5)*.1)),
      (540+lng+(random()-.5)*.1)%360-180
    ])
  }
  const rows=pins.map(ride)
  const index=pickupIndex(rows)
  for (const centre of centres) {
    for (const radius of [1,500,1000,2000,5000,random()*5000]) {
      const expected=rows.filter(row=>metres(centre,row.pins[0])<=radius)
      assert.deepEqual(index(centre,radius).map(r=>r.id),expected.map(r=>r.id))
    }
  }
})
