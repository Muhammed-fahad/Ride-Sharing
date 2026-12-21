import test from "node:test"
import assert from "node:assert/strict"
import {trackPickup} from "../app/driver-location.js"
const position={coords:{latitude:.00114,longitude:.00398,accuracy:30},timestamp:100000}
test("Tracking rounds points and discards callbacks after leaving Drive",()=>{
  let accept,deny
  const seen=[]
  const close=trackPickup({getCurrentPosition(a,b){accept=a;deny=b}},p=>seen.push(p),assert.fail,()=>100000)
  accept(position)
  close()
  accept(position)
  deny()
  assert.deepEqual(seen,[[.001,.004]])
})
test("Denied, unavailable, stale and imprecise GPS never produce a match",()=>{
  for(const outcome of [null,{...position,timestamp:0},{...position,coords:{...position.coords,accuracy:800}}, {...position,coords:{...position.coords,latitude:99}}]){
    let reason
    const geo={getCurrentPosition(ok,err){if(outcome)ok(outcome);else err({code:1})}}
    const close=trackPickup(geo,assert.fail,msg=>reason=msg,()=>100000)
    assert.match(reason,/Route Ride/)
    close()
  }
})
test("Moving and stationary fixes use different intervals and missing fixes stop tracking",t=>{
  t.mock.timers.enable({apis:["setTimeout"]})
  let calls=0,failed=0
  const geo={getCurrentPosition(ok){if(++calls<3)ok(position)}}
  trackPickup(geo,()=>{},()=>failed++,()=>100000)
  t.mock.timers.tick(12000)
  assert.equal(calls,2)
  t.mock.timers.tick(29999)
  assert.equal(calls,2)
  t.mock.timers.tick(1)
  assert.equal(calls,3)
  t.mock.timers.tick(20000)
  assert.equal(failed,1)
})
