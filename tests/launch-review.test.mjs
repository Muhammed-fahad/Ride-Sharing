import test from "node:test"
import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {entry,exit} from "../scripts/beta-review.mjs"
import {launch} from "../scripts/launch-review.mjs"

const revision="a".repeat(40)
const checks=Object.fromEntries([...entry,...exit].map((key,i)=>[key,"EV-"+(1000+i)]))
const counts={invited:60,consented:50,active:40,attempts:40,confirmed:32,cancelled:2,completed:30,feedback:20,blockers:0}
const measures={drivers:15,riders:25,seatsOffered:60,seatsRequested:50,seatsMatched:40,
  priorDrivers:10,repeatDrivers:8,priorRiders:20,repeatRiders:14,referrals:12,activations:3,
  partners:4,activePartners:3,supportCases:3,overdueCases:0,openSafety:0,satisfied:18,
  revenuePaise:0,costPaise:15000,acquisitionPaise:4000,newParticipants:8}
const limits={minCompleted:30,minMatchPct:80,maxCancellationPct:7,minSatisfactionPct:90,
  minDriverRetentionPct:80,minRiderRetentionPct:70,maxLossPerTripPaise:500}
const sample={stage:"closedPilot",pilot:{revision,counts,checks},measures,limits}
const run=patch=>launch({...sample,measures:{...measures,...patch}},revision)

test("Launch review separates seat supply, bookings, retention and platform economics",()=>{
  const {metrics,readyForHumanReview}=run({})
  assert.ok(readyForHumanReview)
  assert.equal(metrics.matchPct,80)
  assert.equal(metrics.unmatchedSeats,10)
  assert.equal(metrics.cancellationPct,6.25)
  assert.equal(metrics.utilizationPct,66.67)
  assert.equal(metrics.driverRetentionPct,80)
  assert.equal(metrics.riderRetentionPct,70)
  assert.equal(metrics.referralActivationPct,25)
  assert.equal(metrics.partnerActivityPct,75)
  assert.equal(metrics.casesPer100Trips,10)
  assert.equal(metrics.netPerTripPaise,-500)
  assert.equal(metrics.acquisitionPerNewParticipantPaise,500)
  assert.equal(run({referrals:0,activations:0}).metrics.referralActivationPct,null)
})
test("Safety, support, retention, demand, customer feedback and budget independently block expansion",()=>{
  for(const patch of [{openSafety:1},{overdueCases:1},{repeatDrivers:7},{priorRiders:0,repeatRiders:0},
    {seatsMatched:39},{satisfied:17},{costPaise:15001}]){
    const result=run(patch)
    assert.equal(result.readyForHumanReview,false)
    assert.equal(result.holds.length,1)
  }
})
test("Release approval, candidate binding and consistent aggregates are required",()=>{
  assert.throws(()=>launch(sample,"b".repeat(40)))
  const pilot={...sample.pilot,checks:{...checks,releaseApproval:""}}
  assert.deepEqual(launch({...sample,pilot},revision).holds,["releaseApproval"])
  for(const patch of [{seatsMatched:51},{activations:9},{drivers:41},{revenuePaise:1.2},{overdueCases:-1}])
    assert.throws(()=>run(patch))
  const result=spawnSync(process.execPath,["scripts/launch-review.mjs",revision],
    {encoding:"utf8",input:JSON.stringify({...sample,contact:"private-identifier"})})
  assert.equal(result.status,2)
  assert.doesNotMatch(result.stdout+result.stderr,/private-identifier/)
})

import {reviewInfrastructure} from "../scripts/infrastructure-review.mjs"
test("Infrastructure review rejects shared resources, stale evidence, missing switches and exhausted budgets",()=>{
  const now=2000000
  const inventory=Object.fromEntries(["dev","qa","test","production"].map(stage=>[stage,{
    ...Object.fromEntries(["database","identity","secrets","telemetry","backup","queue","budget"].map(k=>[k,"ref-"+stage+"-"+k])),
    syntheticOnly:stage!=="production",budgetPaise:100,spentPaise:65,reservedPaise:15,sampleAt:now,
    backupAt:now-5000,rpoSeconds:60,rtoSeconds:120,restoreSeconds:90,
    evidence:Object.fromEntries(["leastPrivilege","automaticBackup","restore","deletionReplay","rollback","regionalRecovery",
      "primaryAlert","backupAlert","invitationsOff","bookingsOff","trackingOff","pushOff","paymentsOff"].map((k,i)=>[k,"EV-"+(2000+i)]))
  }]))
  const review=()=>reviewInfrastructure(inventory,now)
  assert.equal(review().eligible,true)
  assert.equal(review().warnings.length,4)
  inventory.qa.database=inventory.dev.database
  inventory.test.secrets="sensitive"
  Object.assign(inventory.production,{spentPaise:85,sampleAt:0,backupAt:0,restoreSeconds:121})
  inventory.dev.evidence.trackingOff=null
  const result=review()
  assert.equal(result.eligible,false)
  assert.deepEqual(result.blockers,["dev/trackingOff","qa/database","test/secrets","production/stale-cost","production/cost",
    "production/recovery-point","production/recovery-time"])
  assert.ok(!JSON.stringify(result).includes("sensitive"))
  delete inventory.production
  assert.equal(review().eligible,false)
})
