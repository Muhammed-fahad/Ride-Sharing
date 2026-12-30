// Offline evidence review only. Never initiates enrollment, promotion or deployment.
import {pathToFileURL} from "node:url"
import {readFileSync} from "node:fs"

export const entry=["independentQA","security","androidDevice","iphoneDevice","poorNetwork",
  "locationRevocation","safetyDrill","supportDrill","restore","privacy","legal","consentProcess","ownerApproval"]
export const exit=["storeReview","feedbackReview","incidentClosure","rollback","testSignoff","releaseApproval"]
const counts=["invited","consented","active","attempts","confirmed","cancelled","completed","feedback","blockers"]
const count=n=>Number.isSafeInteger(n)&&n>=0
const known=(obj,keys)=>obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k))
const evidence=/^EV-(?!0+$)[0-9]{4,10}$/
export function review(input,revision,phase){
  const gates=phase==="release"?[...entry,...exit]:entry
  if(!["beta","release"].includes(phase)||!known(input,["revision","checks","counts"])||
    !/^[0-9a-f]{40}$/.test(revision||"")||input.revision!==revision||
    !known(input.checks,[...entry,...exit])||!known(input.counts,counts))throw Error("Invalid review")
  const missing=gates.filter(k=>typeof input.checks[k]!=="string"||!evidence.test(input.checks[k]))
  const ids=gates.map(k=>input.checks[k]).filter(id=>typeof id==="string"&&evidence.test(id))
  if(new Set(ids).size!==ids.length)missing.push("reused evidence reference")
  const c=input.counts
  if(c.blockers!==0)missing.push("unresolved or unknown blockers")
  // Pre-enrollment may omit pilot totals. Partial reports cannot hide contradictions.
  if(phase==="release"||Object.keys(c).some(k=>k!=="blockers")){
    if(!counts.every(k=>count(c[k]))||
      (phase==="release"&&(!c.active||!c.completed||!c.feedback))||
      (c.attempts>0&&!c.active)||
      c.consented>c.invited||c.active>c.consented||c.feedback>c.active||
      c.confirmed>c.attempts||c.completed+c.cancelled>c.confirmed)missing.push("incomplete or inconsistent pilot totals")
  }
  const result={phase,missing,readyForHumanReview:missing.length===0}
  if(phase==="release"&&!missing.length){
    result.confirmationPercent=+(100*c.confirmed/c.attempts).toFixed(1)
    result.cancellationPercent=+(100*c.cancelled/c.confirmed).toFixed(1)
  }
  return result
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const result=review(JSON.parse(readFileSync(0,"utf8")),process.argv[3],process.argv[2])
    console.log(JSON.stringify(result))
    if(!result.readyForHumanReview)process.exitCode=1
  }catch{
    console.error("Invalid review input or revision mismatch. Review blocked.")
    process.exitCode=2
  }
}
