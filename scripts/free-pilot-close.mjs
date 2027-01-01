import {score} from "./free-pilot.mjs"
import {preflight} from "./free-pilot-entry.mjs"
import {launch} from "./launch-review.mjs"
import {readFileSync} from "node:fs"
import {pathToFileURL} from "node:url"

function requireMatch(ok){if(!ok)throw Error("Invalid or inconsistent review")}
function date(s){
  requireMatch(typeof s==="string" && /^\d{4}-\d\d-\d\d$/.test(s) && new Date(s).toISOString().slice(0,10)===s)
  return Date.parse(s)/86400000
}
export function close(sha,plan,previous,current,summary){
  const holds=[...preflight(plan,sha).missing]
  const reports=[previous,current].map(w=>{
    requireMatch(Object.keys(w).sort().join()==="checks,counts,from,mode,scope,to,version" &&
      w.version===2 && w.mode==="review" && w.scope===plan.proof.candidate && w.scope!=="EV-9999" &&
      typeof w.scope==="string" && /^EV-(?!0+$)[0-9]{4,10}$/.test(w.scope) &&
      Array.isArray(w.checks) && w.checks.length===5 && w.checks.every(v=>typeof v==="boolean") &&
      date(w.to)>=date(w.from) && w.counts.drivers===plan.scope.drivers && w.counts.passengers===plan.scope.passengers)
    const result=score(w.counts)
    if(!w.checks.every(Boolean))holds.push(w.from+" incomplete review")
    if(w.counts.completed<summary.limits.minCompleted)holds.push(w.from+" insufficient completions")
    for(const reason of [...result.holds,...result.stop])holds.push(w.from+" "+reason)
    return result
  })
  const x=current.counts,p=previous.counts
  requireMatch(date(previous.to)+1===date(current.from) &&
    date(previous.to)-date(previous.from)===date(current.to)-date(current.from) &&
    x.priorDrivers===p.activeDrivers && x.priorPassengers===p.activePassengers)
  const {stage,measures:m,pilot}=summary,c=pilot.counts
  requireMatch(stage==="closedPilot" && Object.entries(plan.beta.checks).every(([k,v])=>pilot.checks[k]===v))
  const expected={drivers:x.activeDrivers,riders:x.activePassengers,seatsOffered:x.offered,seatsRequested:x.requested,
    seatsMatched:x.matched,priorDrivers:x.priorDrivers,repeatDrivers:x.returnDrivers,priorRiders:x.priorPassengers,
    repeatRiders:x.returnPassengers,referrals:x.referrals,activations:x.activated,partners:x.partners,
    activePartners:x.engaged,supportCases:x.cases,overdueCases:x.overdue,revenuePaise:0,costPaise:x.cost,
    acquisitionPaise:x.acquisition,newParticipants:x.newUsers}
  requireMatch(Object.entries(expected).every(([k,v])=>m[k]===v) &&
    c.attempts===x.attempts && c.confirmed===x.confirmed && c.completed===x.completed &&
    c.feedback===reports[1].details.ratings && c.active>=Math.max(x.activeDrivers,x.activePassengers) &&
    c.active<=x.activeDrivers+x.activePassengers && c.consented<=x.drivers+x.passengers &&
    c.cancelled===x.driverCancels+x.riderCancels+x.otherCancels)
  const gate=launch(summary,sha)
  holds.push(...gate.holds)
  return {expansion:"HOLD",stop:reports.some(r=>r.stop.length>0),holds,
    readyForHumanReview:!holds.length && gate.readyForHumanReview,
    previous:reports[0].details,current:reports[1].details,metrics:gate.metrics}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    requireMatch(process.argv.length===7)
    const result=close(process.argv[2],...process.argv.slice(3).map(f=>JSON.parse(readFileSync(f,"utf8"))))
    console.log(JSON.stringify(result,null,2))
    if(!result.readyForHumanReview)process.exitCode=1
  }catch{console.error("Invalid inputs or mismatched records. Hold expansion.");process.exitCode=2}
}
