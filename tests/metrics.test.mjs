import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {report} from "../scripts/metrics.mjs"

const id=i=>"abcdefab-0000-4000-9000-"+String(i).padStart(12,"0")
const http=(i,changes={})=>JSON.stringify({event:"wayfolk.http",endpoint:"board",
  traceId:id(i),status:200,signal:"ok",durationMs:i,...changes})
const span=(i,changes={})=>JSON.stringify({event:"wayfolk.span",stage:"identity",
  traceId:id(i),durationMs:1,signal:"ok",...changes})
const signal=(event,value)=>JSON.stringify({event:"wayfolk."+event,signal:value})

test("Interleaved requests join in either order, suppress duplicate records and hide trace IDs",async()=>{
  const r=await report([span(1),http(2,{endpoint:"mobile"}),span(2),span(2),http(1),http(1),
    span(1,{stage:"verification",signal:"exception",durationMs:9}),span(3)])
  assert.equal(r.correlated,2)
  assert.equal(r.duplicates,2)
  assert.equal(r.orphanSpans,1)
  assert.equal(r.http.board.requests,1)
  assert.equal(r.http.board.spans.identity.count,1)
  assert.equal(r.http.board.spans.verification.exceptions,1)
  assert.equal(r.http.board.spans.verification.p95Ms,9)
  assert.equal(r.http.mobile.spans.identity.count,1)
  assert.equal(r.http.mobile.spans.verification.p95Ms,null)
  assert.ok(!JSON.stringify(r).includes("abcdefab"))
})
test("Endpoint thresholds apply only after 100 requests and use nearest-rank percentiles",async()=>{
  const lines=Array.from({length:100},(_,i)=>http(i,{durationMs:1500+i,
    ...(i===0?{status:500,signal:"exception"}:i<=10?{status:409,signal:"conflict"}:{})}))
  assert.deepEqual((await report(lines.slice(1))).http.board.flags,["insufficient_sample"])
  const {board}= (await report(lines)).http
  assert.deepEqual([board.p50Ms,board.p95Ms,board.p99Ms],[1549,1594,1598])
  assert.deepEqual([board.rejected,board.conflicts,board.errors],[10,10,1])
  assert.deepEqual(board.flags,["server_errors","slow_responses","high_conflict_rate"])
  const mobile=(await report(lines.map((_,i)=>http(i,{endpoint:"mobile",durationMs:5000})))).http.mobile
  assert.deepEqual(mobile.flags,[])
})
test("Malformed, unknown and extra fields never leak or count",async()=>{
  const lines=[null,"{","null","[]",http(1,{status:403}),http(1,{endpoint:["board"]}),
    http(1,{traceId:"secret"}),span(2,{durationMs:600001}),span(2,{durationMs:1.5}),
    span(2,{traceId:id(2).replace("-4000","-5000")}),span(2,{stage:"secret"}),
    http(1,{phone:"secret"}),signal("client","secret"),signal("dispatch","__proto__"),
    '{"event":"wayfolk.client","signal":"secret","signal":"slow_render"}']
  const r=await report(lines)
  assert.equal(r.invalid,lines.length)
  assert.equal(r.http.board.requests,0)
  assert.equal(r.client.slow_render,0)
  assert.ok(!JSON.stringify(r).includes("secret"))
})
test("Bounded window explicitly surfaces incompleteness, retaining tracked IDs",async()=>{
  async function* source(){
    for(let i=0;i<8193;i++)yield http(i)
    yield span(0)
  }
  const r=await report(source())
  assert.equal(r.overflow,1)
  assert.equal(r.correlated,1)
  assert.equal(r.http.board.requests,8192)
  assert.ok(r.flags.includes("incomplete_window"))
})
test("JSONL command drops oversized lines and resumes with redacted dispatch and client metrics",()=>{
  const input=["secret".repeat(20000),signal("client","render_exception"),
    ...Array(10).fill(signal("dispatch","retry")),signal("dispatch","stopped"),http(1)].join("\r\n")
  const raw=execFileSync(process.execPath,["scripts/metrics.mjs"],{input,encoding:"utf8"})
  const r=JSON.parse(raw)
  assert.equal(r.invalid,1)
  assert.equal(r.http.board.requests,1)
  assert.equal(r.dispatch.retry,10)
  assert.equal(r.client.render_exception,1)
  assert.deepEqual(r.flags,["inspect_connection_failures","inspect_repeated_retries","inspect_client_errors"])
  assert.doesNotMatch(raw,/secret|abcdefab/)
})

test("Incompatible stages cannot inflate trace coverage regardless of arrival order",async()=>{
  const r=await report([span(1,{stage:"mobile"}),http(1),http(2,{endpoint:"mobile"}),
    span(2,{stage:"board"}),http(3,{endpoint:"other"}),span(3)])
  assert.equal(r.invalid,3)
  assert.equal(r.correlated,0)
  assert.equal(r.http.board.spans.mobile.count,0)
})
