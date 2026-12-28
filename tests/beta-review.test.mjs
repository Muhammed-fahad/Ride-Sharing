import test from "node:test"
import assert from "node:assert/strict"
import {entry,exit,review} from "../scripts/beta-review.mjs"
const revision="a".repeat(40)
const checks=Object.fromEntries([...entry,...exit].map((k,i)=>[k,"EV-"+(1000+i)]))
const counts={invited:5,consented:4,active:3,attempts:10,confirmed:8,completed:6,cancelled:2,feedback:2,blockers:0}
const input={revision,checks,counts}
test("A beta checklist cannot substitute for release review",()=>{
  const first={revision,checks:Object.fromEntries(entry.map(k=>[k,checks[k]])),counts:{blockers:0}}
  assert.ok(review(first,revision,"beta").readyForHumanReview)
  assert.ok(!review(first,revision,"release").readyForHumanReview)
  assert.equal(review(input,revision,"release").confirmationPercent,80)
  assert.equal(review(input,revision,"release").cancellationPercent,25)
})
test("Missing evidence, open issues and inconsistent pilot counts block review",()=>{
  for(const k of [...entry,...exit]){
    assert.deepEqual(review({...input,checks:{...checks,[k]:true}},revision,"release").missing,[k])
  }
  for(const patch of [{active:5},{blockers:1},{confirmed:11},{completed:7},{feedback:0},{cancelled:-1},{attempts:NaN}])
    assert.ok(!review({...input,counts:{...counts,...patch}},revision,"release").readyForHumanReview)
})
test("No stale revision, unknown mode or personal fields in pilot summaries",()=>{
  assert.throws(()=>review(input,"b".repeat(40),"beta"))
  assert.throws(()=>review(input,revision,"publish"))
  assert.throws(()=>review({...input,phone:"private"},revision,"release"))
})
