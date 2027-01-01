import assert from "node:assert/strict"
import {keys,score} from "../scripts/free-pilot.mjs"
const clean={...Object.fromEntries(keys.map(k=>[k,0])),drivers:5,passengers:10,available:5,activeDrivers:5,activePassengers:10,
  attempts:100,offered:100,requested:100,matched:70,accepted:70,confirmed:70,shortage:30,completed:63,
  driverCancels:6,riderCancels:1,stars4:7,stars5:3}
const run=patch=>score({...clean,...patch})
assert.ok(run({}).results.every(r=>r.status==="Met"))
assert.equal(run({}).enrollment,"HOLD")
for(const [index,patch] of [[0,{requested:101}],[1,{completed:62,noShows:1}],[2,{driverCancels:7,riderCancels:0}],
  [3,{failures:1,shortage:29,searchErrors:1}],[4,{duplicates:1}],[5,{disclosures:1}],[6,{stars4:8,stars5:2}],[7,{critical:1}]])
  assert.equal(run(patch).results[index].status,"Missed")
assert.equal(run({attempts:101,requested:101,other:1,failures:1}).results[3].status,"Met")
for(const key of ["charges","severe","gaps","unsafe","unauthorized","duplicates","disclosures","critical"])
  assert.equal(run({[key]:1}).decision,"STOP")
for(const invalid of [{failures:1},{phone:1},{drivers:4},{passengers:21},{confirmed:71},{shortage:0},{matched:69},{completed:62},
  {requested:-1},{cost:1.2},{stars5:12},{actual:1},{failures:31},{returnDrivers:1},{disclosures:null}])
  assert.throws(()=>run(invalid))
const blank=score({...Object.fromEntries(keys.map(k=>[k,0])),drivers:5,passengers:10})
assert.equal(blank.results.filter(r=>r.status==="No data").length,5)
assert.equal(blank.details.costPerTripPaise,null)
assert.equal(run({savingsTrips:1,baseline:3000,actual:4000}).details.savingsPaise,-1000)
assert.equal(run({priorDrivers:4,returnDrivers:3}).details.driverRetention,.75)
assert.equal(run({priorPassengers:8,returnPassengers:4}).details.passengerRetention,.5)
assert.equal(run({cases:1,overdue:1}).decision,"REVIEW")
console.log("Free pilot thresholds, missing data, eight stop conditions, retention and reconciliation passed")

import {entry} from "../scripts/beta-review.mjs"
import {preflight,proofKeys} from "../scripts/free-pilot-entry.mjs"
const ids=(keys,start)=>Object.fromEntries(keys.map((k,i)=>[k,"EV-"+(start+i)]))
const revision="a".repeat(40)
const beta={revision,counts:{blockers:0},checks:ids(entry,1000)}
const proof=ids(proofKeys,2000)
const scope={drivers:5,passengers:10,reviewedDrivers:5,consentingDrivers:5,consentingPassengers:10,driverLimit:5,passengerLimit:10,
 communities:1,corridors:1,commuteWindows:1,seatsReady:10,seatsPlanned:10,paymentsEnabled:0,primaryOnDuty:1,backupOnDuty:1}
const check=(changes={},other={})=>preflight({beta,proof,scope:{...scope,...changes},...other},revision)
assert.ok(check().readyForHumanReview)
assert.equal(check().enrollment,"HOLD")
for(const change of [{corridors:2},{communities:2},{commuteWindows:2},{paymentsEnabled:1},{driverLimit:4},
 {consentingPassengers:9},{reviewedDrivers:4},{consentingDrivers:4},{passengerLimit:9},{backupOnDuty:0},{primaryOnDuty:0},{seatsReady:9},{seatsPlanned:0}])
 assert.equal(check(change).readyForHumanReview,false)
for(const other of [{beta:{...beta,checks:{}}},{beta:{...beta,counts:{blockers:8}}},
 {proof:{...proof,capacity:proof.candidate}},{proof:{...proof,dryRun:beta.checks.androidDevice}}])
 assert.equal(check({},other).readyForHumanReview,false)
assert.throws(()=>check({user:"private"}))
assert.throws(()=>check({},{beta:{...beta,revision:"b".repeat(40)}}))
console.log("Preflight scope, staffing, consent, evidence, capacity and payment holds passed")

import {close} from "../scripts/free-pilot-close.mjs"
import {exit} from "../scripts/beta-review.mjs"
const windowFor=day=>({from:day,to:day,mode:"review",scope:proof.candidate,version:2,checks:Array(5).fill(true),counts:{...clean}})
const previous=windowFor("2027-01-01"),current=windowFor("2027-01-02")
Object.assign(current.counts,{priorDrivers:5,returnDrivers:4,priorPassengers:10,returnPassengers:8})
const summary={stage:"closedPilot",pilot:{revision,checks:{...beta.checks,...ids(exit,3000)},
 counts:{invited:15,consented:15,active:15,attempts:100,confirmed:70,cancelled:7,completed:63,feedback:10,blockers:0}},
 measures:{drivers:5,riders:10,seatsOffered:100,seatsRequested:100,seatsMatched:70,priorDrivers:5,repeatDrivers:4,
 priorRiders:10,repeatRiders:8,referrals:0,activations:0,partners:0,activePartners:0,supportCases:0,overdueCases:0,
 openSafety:0,satisfied:10,revenuePaise:0,costPaise:0,acquisitionPaise:0,newParticipants:0},
 limits:{minCompleted:50,minMatchPct:70,maxCancellationPct:10,minSatisfactionPct:80,minDriverRetentionPct:70,
 minRiderRetentionPct:70,maxLossPerTripPaise:0}}
const runClose=(a={},b={},s=summary)=>close(revision,{beta,proof,scope},{...previous,...a},{...current,...b},s)
assert.ok(runClose().readyForHumanReview)
assert.equal(runClose().expansion,"HOLD")
for(const patch of [{mode:"sample"},{mode:"dry"},{scope:"EV-5000"},{to:"2027-01-03"},{from:"2027-01-01"},
 {counts:{...current.counts,priorPassengers:11}},{email:"x"}])assert.throws(()=>runClose({},patch))
for(const patch of [{revenuePaise:1},{seatsMatched:69}])assert.throws(()=>runClose({},{},{...summary,measures:{...summary.measures,...patch}}))
for(const patch of [{duplicates:1},{cases:1,overdue:1},{completed:62,outstanding:1},{unsafe:1}])
 assert.ok(!runClose({counts:{...clean,...patch}}).readyForHumanReview)
assert.ok(!runClose({checks:Array(5).fill(false)}).readyForHumanReview)
assert.ok(!runClose({},{},{...summary,limits:{...summary.limits,minCompleted:64}}).readyForHumanReview)
assert.ok(!runClose({},{},{...summary,pilot:{...summary.pilot,checks:beta.checks}}).readyForHumanReview)
console.log("Equal periods, scope, sample exclusion, daily review, release evidence, trip closure and minimum volume passed")
