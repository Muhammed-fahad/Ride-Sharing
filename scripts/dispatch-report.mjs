// Summarize an operator-selected JSONL window locally. Never echo a raw event.
import {createInterface} from "node:readline"
import {pathToFileURL} from "node:url"
import {outcomes} from "../app/dispatch-health.js"

export async function report(lines){
  const counts=Object.fromEntries(outcomes.map(key=>[key,0]))
  for await(const line of lines){
    if(typeof line!=="string"||line.length>256)continue
    try{
      const row=JSON.parse(line)
      if(row?.event==="wayfolk.dispatch"&&Object.keys(row).length===2&&outcomes.includes(row.signal))
        counts[row.signal]++
    }catch{ /* discard malformed lines */ }
  }
  const flags=[]
  if(counts.stopped)flags.push("inspect_connection_failures")
  if(counts.retry>=10)flags.push("inspect_repeated_retries")
  return {counts,flags}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(await report(createInterface({input:process.stdin}))))
}
