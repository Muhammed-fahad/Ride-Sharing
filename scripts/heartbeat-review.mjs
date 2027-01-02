// Read only sanitized cleanup events, oldest first, from a single deployment.
// A passing log window still requires independent database and expiry checks.
import {pathToFileURL} from "node:url"
import {createInterface} from "node:readline"
import {decode} from "./metrics.mjs"

export async function reviewHeartbeat(lines,now=Date.now()){
  let first=null,last=null,slot=null,ticks=0,backups=0,longestGapMs=0
  const faults=new Set()
  for await(const line of lines){
    const row=decode(line)
    if(!row||!["wayfolk.cleanup","wayfolk.fallback","wayfolk.delivery"].includes(row.event)){
      faults.add("invalid-record")
      continue
    }
    if(row.event==="wayfolk.delivery"){faults.add("delivery-deferred");continue}
    if(row.event==="wayfolk.fallback"){
      if(row.signal==="ok")backups++
      else faults.add("backup-failed")
      continue
    }
    if(row.signal!=="ok"){faults.add("native-"+row.signal);continue}
    const {at,slot:minute}=row
    if(!Number.isSafeInteger(at)||at>now||minute>Math.floor((at+5000)/60000)||
       minute<Math.floor((at-149999)/60000)){faults.add("invalid-time");continue}
    if(last!==null){
      if(at<=last||minute<=slot){faults.add("duplicate-or-reordered");continue}
      longestGapMs=Math.max(longestGapMs,at-last)
    }
    first??=at
    last=at
    slot=minute
    ticks++
  }
  if(!Number.isSafeInteger(now)||last===null||now-last>=150000)faults.add("stale-or-missing")
  if(first===null||last-first<86400000)faults.add("short-window")
  if(longestGapMs>=150000)faults.add("heartbeat-gap")
  return {continuous:faults.size===0,ticks,backups,longestGapMs,faults:[...faults]}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const result=await reviewHeartbeat(createInterface({input:process.stdin,crlfDelay:Infinity}))
  console.log(JSON.stringify(result))
  if(!result.continuous)process.exitCode=1
}
