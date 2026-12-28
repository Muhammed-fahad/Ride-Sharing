// Private, offline aggregate review. No contact data, automatic cohort changes or payouts.
import {readFileSync} from "node:fs"
import {pathToFileURL} from "node:url"
import {review} from "./beta-review.mjs"

const measures=["drivers","riders","seatsOffered","seatsRequested","seatsMatched",
  "priorDrivers","repeatDrivers","priorRiders","repeatRiders","referrals","activations",
  "partners","activePartners","supportCases","overdueCases","openSafety","satisfied",
  "revenuePaise","costPaise","acquisitionPaise","newParticipants"]
const limits=["minCompleted","minMatchPct","maxCancellationPct","minSatisfactionPct",
  "minDriverRetentionPct","minRiderRetentionPct","maxLossPerTripPaise"]
const stages=["closedPilot","singleCommunity","additionalCommunity"]
const percent=(n,d)=>d?100*n/d:null
const positiveCount=n=>Number.isSafeInteger(n)&&n>=0
function check(ok){if(!ok)throw Error("Invalid aggregate review")}
function exact(obj,keys){
  check(obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&
    keys.every(k=>Object.hasOwn(obj,k)))
}
export function launch(input,revision){
  exact(input,["stage","pilot","measures","limits"])
  const {stage,pilot,measures:m,limits:t}=input
  check(stages.includes(stage))
  const gate=review(pilot,revision,"release")
  const c=pilot.counts
  exact(m,measures)
  exact(t,limits)
  check(measures.every(k=>positiveCount(m[k]))&&limits.every(k=>positiveCount(t[k])&&
    (!k.endsWith("Pct")||t[k]<=100))&&t.minCompleted>0)
  const holds=[...gate.missing]
  if(!gate.readyForHumanReview)return {stage,holds,readyForHumanReview:false}
  check(m.drivers<=c.active&&m.riders<=c.active&&m.drivers>0&&m.riders>0&&
    m.seatsMatched<=Math.min(m.seatsOffered,m.seatsRequested)&&m.seatsMatched>=c.confirmed&&
    m.seatsRequested>=c.attempts&&m.repeatDrivers<=Math.min(m.priorDrivers,m.drivers)&&
    m.repeatRiders<=Math.min(m.priorRiders,m.riders)&&m.newParticipants<=c.active&&
    m.activations<=Math.min(m.referrals,m.newParticipants)&&m.activePartners<=m.partners&&
    m.overdueCases<=m.supportCases&&m.satisfied<=c.feedback&&m.acquisitionPaise<=m.costPaise)
  const net=m.revenuePaise-m.costPaise
  const metrics={
    offeredSeats:m.seatsOffered,requestedSeats:m.seatsRequested,unmatchedSeats:m.seatsRequested-m.seatsMatched,
    matchPct:percent(m.seatsMatched,m.seatsRequested),utilizationPct:percent(m.seatsMatched,m.seatsOffered),
    bookingPct:percent(c.confirmed,c.attempts),cancellationPct:percent(c.cancelled,c.confirmed),
    driverRetentionPct:percent(m.repeatDrivers,m.priorDrivers),riderRetentionPct:percent(m.repeatRiders,m.priorRiders),
    referralActivationPct:percent(m.activations,m.referrals),partnerActivityPct:percent(m.activePartners,m.partners),
    feedbackPct:percent(c.feedback,c.active),satisfactionPct:percent(m.satisfied,c.feedback),
    casesPer100Trips:percent(m.supportCases,c.completed),netPaise:net,netPerTripPaise:net/c.completed,
    acquisitionPerNewParticipantPaise:m.newParticipants?m.acquisitionPaise/m.newParticipants:null
  }
  if(m.openSafety)holds.push("Open safety incidents")
  if(m.overdueCases)holds.push("Overdue support cases")
  if(c.confirmed-c.completed-c.cancelled)holds.push("Outstanding confirmed bookings")
  if(c.completed<t.minCompleted)holds.push("Insufficient completed trips")
  if(metrics.matchPct<t.minMatchPct)holds.push("Insufficient seat matches")
  if(metrics.cancellationPct>t.maxCancellationPct)holds.push("Excess cancellations")
  if(metrics.satisfactionPct<t.minSatisfactionPct)holds.push("Low satisfaction")
  for(const role of ["Driver","Rider"]){
    const rate=metrics[role.toLowerCase()+"RetentionPct"]
    if(rate===null||rate<t["min"+role+"RetentionPct"])holds.push(role+" retention missing or below target")
  }
  if(metrics.netPerTripPaise < -t.maxLossPerTripPaise)holds.push("Loss exceeds budget")
  for(const [key,value] of Object.entries(metrics))if(value!==null)metrics[key]=+value.toFixed(2)
  return {stage,holds,metrics,readyForHumanReview:!holds.length}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const result=launch(JSON.parse(readFileSync(0,"utf8")),process.argv[2])
    console.log(JSON.stringify(result,null,2))
    if(!result.readyForHumanReview)process.exitCode=1
  }catch{
    console.error("Invalid launch summary or revision. Expansion blocked.")
    process.exitCode=2
  }
}
