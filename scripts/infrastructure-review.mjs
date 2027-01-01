// Offline admission check for evidence exported by operators. No provider access.
// Supply opaque inventory aliases, never credentials or customer records.
import {pathToFileURL} from "node:url"
import {readFileSync} from "node:fs"

const stages=["dev","qa","test","production"]
const resources=["database","identity","secrets","telemetry","backup","queue","budget"]
const controls=["leastPrivilege","automaticBackup","restore","deletionReplay","rollback","regionalRecovery",
  "primaryAlert","backupAlert","invitationsOff","bookingsOff","trackingOff","pushOff","paymentsOff"]
const limits=["budgetPaise","spentPaise","reservedPaise","sampleAt","backupAt","rpoSeconds","rtoSeconds","restoreSeconds"]
const validNumber=n=>Number.isSafeInteger(n)&&n>=0
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
export function reviewInfrastructure(inventory,now=Date.now()){
  const blockers=[],warnings=[],seen=new Set()
  if(!validNumber(now)||!exact(inventory,stages))return {eligible:false,blockers:["inventory"],warnings}
  for(const stage of stages){
    const row=inventory[stage]
    const block=reason=>blockers.push(stage+"/"+reason)
    if(!exact(row,[...resources,...limits,"evidence","syntheticOnly"])){block("schema");continue}
    for(const key of resources){
      const alias=row[key]
      if(typeof alias!=="string"||!/^ref-[a-z0-9-]{1,60}$/.test(alias)||seen.has(alias))block(key)
      seen.add(alias)
    }
    if(row.syntheticOnly!==(stage!=="production"))block("data-policy")
    if(!exact(row.evidence,controls))block("evidence")
    else for(const key of controls){
      const proof=row.evidence[key]
      if(typeof proof!=="string"||!/^EV-[0-9]{4,12}$/.test(proof))block(key)
    }
    if(!limits.every(k=>validNumber(row[k]))){block("limits");continue}
    if(row.sampleAt>now||now-row.sampleAt>300000)block("stale-cost")
    const committed=row.spentPaise+row.reservedPaise
    if(!row.budgetPaise||committed>=row.budgetPaise)block("cost")
    else if(committed>=row.budgetPaise*.8)warnings.push(stage+"/cost")
    if(!row.rpoSeconds||row.backupAt>now||now-row.backupAt>row.rpoSeconds*1000)block("recovery-point")
    if(!row.rtoSeconds||!row.restoreSeconds||row.restoreSeconds>row.rtoSeconds)block("recovery-time")
  }
  return {eligible:!blockers.length,blockers,warnings}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  let inventory
  try{inventory=JSON.parse(readFileSync(0,"utf8"))}catch{ /* report only a fixed label */ }
  const result=reviewInfrastructure(inventory)
  console.log(JSON.stringify(result))
  if(!result.eligible)process.exitCode=1
}
