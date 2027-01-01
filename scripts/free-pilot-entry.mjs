// Private evidence references only. A pass queues human review, never enrollment.
import {review,entry} from "./beta-review.mjs"
import {pathToFileURL} from "node:url"
import {readFileSync} from "node:fs"

export const proofKeys=["candidate","insurance","adultReview","driverReview","seatPlan","pickupPlan","staffRoster",
  "withdrawal","feedback","noCollection","dryRun","capacity","monitoring","rollbackExercise","samplingPlan"]
const levels=["drivers","passengers","reviewedDrivers","consentingDrivers","consentingPassengers","driverLimit","passengerLimit",
  "communities","corridors","commuteWindows","seatsReady","seatsPlanned","paymentsEnabled","primaryOnDuty","backupOnDuty"]
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
export function preflight(input,sha){
  if(!exact(input,["beta","scope","proof"])||!exact(input.scope,levels)||!exact(input.proof,proofKeys))throw Error("Incomplete private preflight")
  const gate=review(input.beta,sha,"beta")
  const missing=[...gate.missing]
  const s=input.scope
  if(levels.some(k=>!Number.isSafeInteger(s[k])||s[k]<0))throw Error("Invalid scope counts")
  if(["communities","corridors","commuteWindows"].some(k=>s[k]!==1))missing.push("Single scope")
  if(s.drivers<5||s.drivers>10||s.drivers>s.driverLimit||s.reviewedDrivers!==s.drivers||s.consentingDrivers!==s.drivers)
    missing.push("Driver roster")
  if(s.passengers<10||s.passengers>20||s.passengers>s.passengerLimit||s.consentingPassengers!==s.passengers)
    missing.push("Passenger roster")
  if(!s.seatsPlanned||s.seatsPlanned<s.passengers||s.seatsReady<s.seatsPlanned)missing.push("Seat coverage")
  if(!s.primaryOnDuty||!s.backupOnDuty)missing.push("Staffing")
  if(s.paymentsEnabled!==0)missing.push("Payment collection")
  const refs=new Set(entry.map(k=>input.beta.checks[k]))
  for(const key of proofKeys){
    const id=input.proof[key]
    if(typeof id!=="string"||!/^EV-(?!0+$)[0-9]{4,10}$/.test(id)||refs.has(id))missing.push(key)
    refs.add(id)
  }
  return {missing,readyForHumanReview:gate.readyForHumanReview&&!missing.length,enrollment:"HOLD"}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const verdict=preflight(JSON.parse(readFileSync(0,"utf8")),process.argv[2])
    console.log(JSON.stringify(verdict))
    if(!verdict.readyForHumanReview)process.exitCode=1
  }catch{console.error("Invalid evidence, scope or revision. Hold enrollment.");process.exitCode=2}
}
