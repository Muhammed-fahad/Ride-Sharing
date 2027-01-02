// Process one sanitized JSONL window locally. No persistence, raw event output or network.
import {pathToFileURL} from "node:url"
import {outcomes} from "../app/dispatch-health.js"

const gauges=["delivered","quarantined","late","ledgerReview","expiredPush"]
const clientSignals=["render_exception","unhandled_error","unhandled_rejection","slow_render"]
const stages=["identity","verification","board","matching","query","command","mobile"]
const endpoints=["board","mobile","maps","tracker","payment","other"]
const tracePattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const traceLimit=8192, lineLimit=512
const counters=keys=>Object.fromEntries(keys.map(key=>[key,0]))

function validHttp({signal,status,endpoint}){
  if(!endpoints.includes(endpoint)||!Number.isInteger(status)||status<100||status>599)return false
  if(signal==="exception")return status===500
  const special={401:"unauthorized",403:"forbidden",409:"conflict",429:"throttled",503:"unavailable"}
  return signal===(special[status]??(status>=500?"server_error":status>=400?"invalid":"ok"))
}

export function decode(line){
  if(typeof line!=="string"||line.length>lineLimit)return
  let row
  try{row=JSON.parse(line)}catch{return}
  if(!row||typeof row!=="object"||Array.isArray(row))return
  // All accepted fields are scalars without colons. Also reject duplicate keys
  // that JSON.parse would silently overwrite.
  const count=Object.keys(row).length
  if(line.split(":").length!==count+1)return
  const {event,signal,durationMs,traceId}=row
  if(event==="wayfolk.delivery"&&signal==="deferred"&&count===2)return row
  if(event==="wayfolk.delivery")return count===3&&signal==="provider_deferred"&&Number.isInteger(row.count)&&row.count>0&&row.count<=18&&row
  if(event==="wayfolk.maps")return count===4&&["landmarks","walk","route","suggest"].includes(row.operation)&&
    ["ok","empty","network","access_denied","rate_limit","upstream","invalid_response"].includes(row.outcome)&&
    Number.isInteger(durationMs)&&durationMs>=0&&durationMs<=600000&&row
  if(event==="wayfolk.verify_provider")return count===4&&row.provider==="twilio"&&["send","verify"].includes(row.op)&&
    Number.isInteger(row.status)&&row.status>=300&&row.status<=599&&row
  if(event==="wayfolk.operations")return count===6&&gauges.every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)&&row
  if(event==="wayfolk.cleanup"||event==="wayfolk.fallback"){
    if(count===2&&["ok","failed"].includes(signal))return row
    if(event==="wayfolk.cleanup"){
      if(count===2&&signal==="invalid-time")return row
      if(count===3&&signal==="gap"&&Number.isSafeInteger(row.gapMs))return row
    }
    return count===6&&signal==="ok"&&["slot","at","expiredFixes","expiredMessages"].every(
      key=>Number.isSafeInteger(row[key])&&row[key]>=0)&&row
  }
  if(event==="wayfolk.dispatch")return count===2&&outcomes.includes(signal)&&row
  if(event==="wayfolk.client")return count===2&&clientSignals.includes(signal)&&row
  if(typeof traceId!=="string"||!tracePattern.test(traceId)||
    !Number.isInteger(durationMs)||durationMs<0||durationMs>600000)return
  if(event==="wayfolk.http")return count===6&&validHttp(row)&&row
  if(event==="wayfolk.span")return count===5&&stages.includes(row.stage)&&
    (signal==="ok"||signal==="exception")&&row
}

function latency(rows){
  const times=rows.map(row=>row.durationMs).sort((a,b)=>a-b)
  const p=q=>times[Math.ceil(q*times.length)-1]??null
  return {p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99)}
}

function summarize(rows,endpoint){
  const requests=rows.length
  const errors=rows.filter(r=>r.status>=500).length
  const conflicts=rows.filter(r=>r.status===409).length
  const rejected=rows.filter(r=>r.status>=400&&r.status<500).length
  const times=latency(rows)
  const flags=[]
  if(requests<100)flags.push("insufficient_sample")
  else{
    if(errors/requests>=.01)flags.push("server_errors")
    if(endpoint!=="other"&&times.p95Ms>(endpoint==="board"?1500:5000))flags.push("slow_responses")
    if(conflicts/requests>=.1)flags.push("high_conflict_rate")
  }
  const spans={}
  for(const stage of stages){
    const matched=rows.flatMap(row=>row.spans.get(stage)??[])
    spans[stage]={count:matched.length,exceptions:matched.filter(s=>s.signal==="exception").length,
      ...latency(matched)}
  }
  return {requests,errors,rejected,conflicts,...times,spans,flags}
}

export async function report(lines){
  const traces=new Map()
  const providers={deferred:0,mapErrors:0,verificationErrors:0}
  const operations={samples:0,...counters(gauges)}
  const cleanup=counters(["ok","failed","gap","invalid-time"]),fallback=counters(["ok","failed"])
  let maintenanceDeferred=0
  const dispatch=counters(outcomes),client=counters(clientSignals)
  let invalid=0,duplicates=0,overflow=0,orphanSpans=0,correlated=0
  for await(const line of lines){
    const row=decode(line)
    if(!row){invalid++;continue}
    if(row.event==="wayfolk.fallback"){fallback[row.signal]++;continue}
    if(row.event==="wayfolk.delivery"&&row.signal==="deferred"){maintenanceDeferred++;continue}
    if(row.event==="wayfolk.delivery"){providers.deferred+=row.count;continue}
    if(row.event==="wayfolk.verify_provider"){providers.verificationErrors++;continue}
    if(row.event==="wayfolk.maps"){
      if(!["ok","empty"].includes(row.outcome))providers.mapErrors++
      continue
    }
    if(row.event==="wayfolk.operations"){
      operations.samples++
      // Repeated gauges are not new incidents. Keep peaks for the window.
      for(const key of gauges)operations[key]=Math.max(operations[key],row[key])
      continue
    }
    if(row.event==="wayfolk.cleanup"){cleanup[row.signal]++;continue}
    if(row.event==="wayfolk.dispatch"){dispatch[row.signal]++;continue}
    if(row.event==="wayfolk.client"){client[row.signal]++;continue}
    const key=row.traceId.toLowerCase()
    if(!traces.has(key)){
      if(traces.size>=traceLimit){overflow++;continue}
      traces.set(key,{spans:new Map()})
    }
    const trace=traces.get(key)
    if(row.event==="wayfolk.http"){
      if(trace.endpoint){duplicates++;continue}
      trace.endpoint=row.endpoint
      trace.durationMs=row.durationMs
      trace.status=row.status
    }else{
      if(trace.spans.has(row.stage)){duplicates++;continue}
      trace.spans.set(row.stage,{durationMs:row.durationMs,signal:row.signal})
    }
  }
  const grouped=Object.fromEntries(endpoints.map(endpoint=>[endpoint,[]]))
  for(const trace of traces.values()){
    if(!trace.endpoint){orphanSpans+=trace.spans.size;continue}
    const allowed=trace.endpoint==="board"?["identity","verification","board","matching","query","command"]:
      trace.endpoint==="mobile"?["identity","mobile"]:[]
    for(const stage of trace.spans.keys()){
      if(!allowed.includes(stage)){
        trace.spans.delete(stage)
        invalid++
      }
    }
    if(trace.spans.size)correlated++
    grouped[trace.endpoint].push(trace)
  }
  const http=Object.fromEntries(endpoints.map(endpoint=>[endpoint,summarize(grouped[endpoint],endpoint)]))
  const flags=[]
  if(overflow)flags.push("incomplete_window")
  if(orphanSpans)flags.push("unmatched_spans")
  if(dispatch.stopped)flags.push("inspect_connection_failures")
  if(dispatch.retry>=10)flags.push("inspect_repeated_retries")
  if(client.render_exception||client.unhandled_error||client.unhandled_rejection)flags.push("inspect_client_errors")
  if(client.slow_render>=10)flags.push("inspect_slow_render")
  return {http,dispatch,client,cleanup,fallback,maintenanceDeferred,operations,providers,correlated,orphanSpans,invalid,duplicates,overflow,flags}
}

// Bound the input buffer even for an arbitrarily long line without a newline.
export async function* readLines(input){
  let line=""
  for await(const chunk of input.setEncoding("utf8")){
    const parts=chunk.split("\n")
    for(let i=0;i<parts.length;i++){
      if(i){yield line;line=""}
      if(line!==null)line=line.length+parts[i].length>lineLimit?null:line+parts[i]
    }
  }
  if(line!=="")yield line
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(await report(readLines(process.stdin))))
}
