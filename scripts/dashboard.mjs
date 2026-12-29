// Local snapshots only. Never accept arbitrary HTML or a precomputed summary.
import {pathToFileURL} from "node:url"
import {readLines,report} from "./metrics.mjs"
import {assess} from "./alerts.mjs"

const drills = [
  ["Baseline","Both endpoints have enough traffic to evaluate."],
  ["Slow board","The board stage accounts for most of the delay."],
  ["Failure burst","Eight mobile requests failed in one window."],
  ["Empty routes","One hundred searches returned no eligible matches."],
  ["Missing endpoint","Mobile has no samples. Check coverage before declaring an outage."],
  ["Sparse traffic","Even a visible failure does not trigger a rate alert below 100 requests."],
  ["Lost telemetry","No HTTP events arrived. Availability is unknown."],
  ["Recovery","Compare this independent window with the failure burst."]
]

function* fixture(name) {
  if(name==="Lost telemetry") return
  let n=0
  for(const endpoint of ["board","mobile"]) {
    if(name==="Missing endpoint"&&endpoint==="mobile") continue
    const total=name==="Sparse traffic"?99:100
    for(let i=0;i<total;i++){
      const traceId="00000000-0000-4000-8000-"+String(++n).padStart(12,"0")
      const fail=endpoint==="mobile"&&((name==="Failure burst"&&i<8)||(name==="Sparse traffic"&&i===0))
      const slow=name==="Slow board"&&endpoint==="board"&&i>=90
      const stages=endpoint==="board"?["identity","verification","board","matching","query","command"]:["identity","mobile"]
      for(const stage of stages) yield JSON.stringify({event:"wayfolk.span",stage,traceId,
        signal:"ok",durationMs:stage===endpoint?(slow?2100:90+i):15})
      yield JSON.stringify({event:"wayfolk.http",endpoint,traceId,signal:fail?"unavailable":"ok",
        status:fail?503:200,durationMs:slow?2200:150+i})
    }
  }
  if(name==="Empty routes"||name==="Baseline"||name==="Recovery")
    for(let i=0;i<100;i++)yield JSON.stringify({event:"wayfolk.dispatch",
      signal:name==="Empty routes"||i<12?"empty_search":"matched_search"})
}

const ms=value=>value==null?"—":value.toLocaleString("en-US")+" ms"
const ratio=(a,b)=>b?a+" / "+b:"—"
const tile=(label,value)=>`<div><small>${label}</small><strong>${value}</strong></div>`

async function panel(title,description,lines,open) {
  const summary=await report(lines)
  const alerts=assess(summary)
  const {http,dispatch,client}=summary
  const endpoints=Object.entries(http)
  const total=endpoints.reduce((n,[,r])=>n+r.requests,0)
  const failures=endpoints.reduce((n,[,r])=>n+r.errors,0)
  const searches=dispatch.empty_search+dispatch.matched_search
  const lead=alerts[0]
  return `<details ${open?"open":""}><summary><b>${title}</b><span class="${lead.level}">${lead.level}</span></summary>
  <section><p>${description}</p><article>
  ${tile("HTTP requests",total)}${tile("Server errors",ratio(failures,total))}
  ${tile("Traced requests",ratio(summary.correlated,total))}${tile("Searches with matches",ratio(dispatch.matched_search,searches))}
  </article>
  <h2>Operator checks</h2>
  ${alerts.map(a=>`<div class="finding"><span class="${a.level}">${a.level}</span><div><b>${a.scope} · ${a.title}</b><p>${a.action}</p></div></div>`).join("")}
  <h2>Request performance</h2>
  ${endpoints.filter(([key,r])=>!["other","maps","payment","tracker"].includes(key)||r.requests).map(([key,r])=>`
    <h3>${key} · ${r.requests} requests</h3>
    <article>${tile("p50",ms(r.p50Ms))}${tile("p95",ms(r.p95Ms))}${tile("p99",ms(r.p99Ms))}${tile("5xx",r.errors)}</article>
    <p>${r.rejected} rejected (4xx), including ${r.conflicts} conflicts.</p>
    ${Object.entries(r.spans).filter(([,s])=>s.count).map(([name,s])=>`
      <div class="stage"><b>${name}</b><meter aria-label="${name} p95 in milliseconds" min="0" max="${Math.max(r.p95Ms,s.p95Ms,1)}" value="${s.p95Ms}"></meter>${ms(s.p95Ms)} · ${s.count} spans</div>`).join("")}`).join("")}
  <p>Bars compare stage p95 with endpoint p95. Percentiles do not add together.</p>
  <h2>Input quality</h2><article>${tile("Invalid",summary.invalid)}${tile("Duplicates",summary.duplicates)}
  ${tile("Unmatched spans",summary.orphanSpans)}${tile("Over limit",summary.overflow)}</article>
  <p>Driver retries ${dispatch.retry} · Recovered ${dispatch.recovered} · Stopped ${dispatch.stopped}</p>
  <p>Browser errors ${client.render_exception+client.unhandled_error+client.unhandled_rejection} · Slow renders ${client.slow_render}</p>
  </section></details>`
}

export async function dashboard(lines,stream=false) {
  const demo=lines===undefined
  const live=!demo && stream===true
  const panels=[]
  if(demo) for(const [name,note] of drills)panels.push(await panel(name,note,fixture(name),!panels.length))
  else panels.push(await panel(live?"Last five minutes":"Local snapshot","Only accepted events in this input window are counted.",lines,true))
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Wayfolk · Service health</title><style>
  *{box-sizing:border-box}body{background:#f4f6f4;color:#142b30;font:16px/1.5 system-ui;margin:0}
  main{max-width:960px;margin:auto;padding:32px 16px}header{font-weight:750;color:#006456;letter-spacing:.08em;text-transform:uppercase}
  h1{font-size:clamp(2rem,6vw,3.5rem);letter-spacing:-.045em;margin:.2em 0}h2{font-size:1.2rem;margin:26px 0 12px}
  p{color:#465962;margin:.25em 0 .9em}details{background:white;border:1px solid #ccd9d6;border-radius:14px;margin:14px 0}
  summary{cursor:pointer;padding:18px;font-size:1.1em}summary span{float:right}section{padding:0 18px 18px}
  span{display:inline-block;padding:4px 10px;border-radius:20px;font-weight:700;text-transform:uppercase;font-size:.72rem}
  .ok{background:#d4f6eb;color:#005344}.critical{background:#ffdedf;color:#96132e}.warning{background:#fff0c4;color:#774900}.suppressed{background:#e7eafa;color:#39406b}
  article{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}article div{background:#f1f6f5;border-radius:9px;padding:12px}
  strong{display:block;font-size:1.3rem}small{color:#39525b}.finding,.stage{display:flex;align-items:baseline;gap:12px;border-top:1px solid #e2e9e7;padding:12px 0}
  .finding p{margin:0}.stage{font-size:.85rem;align-items:center;flex-wrap:wrap}meter{flex:1;min-width:55px}
  @media(max-width:620px){article{grid-template-columns:repeat(2,1fr)}.finding{display:block}.stage b{width:100%}summary{font-size:1rem;padding:14px 10px}strong{font-size:1.1rem}}
  </style><main><header>Wayfolk · ${demo?"Synthetic drills":live?"Development stream":"Offline window"}</header><h1>Service health</h1>
  <p>${demo?"Open a scenario to rehearse the operator response. All events are simulated.":"This report cannot establish freshness or system-wide availability."} No alerts are sent.</p>
  <p>Rates and latency require 100 requests per endpoint. An em dash indicates missing data. Search counts reflect server matches before local filters.</p>
  ${panels.join("")}</main></html>`
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  if(args.length!==1||!["--drills","--window","--check"].includes(args[0])){
    console.error("Usage: node scripts/dashboard.mjs --drills | --window | --check")
    process.exitCode=64
  }else if(args[0]==="--check"){
    const alerts=assess(await report(readLines(process.stdin)))
    console.log(JSON.stringify(alerts))
    process.exitCode={critical:2,warning:1,suppressed:3,ok:0}[alerts[0].level]
  }else console.log(await dashboard(args[0]==="--drills"?undefined:readLines(process.stdin)))
}
