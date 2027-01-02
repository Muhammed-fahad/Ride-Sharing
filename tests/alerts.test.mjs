import assert from "node:assert/strict"
import test from "node:test"
import {assess} from "../scripts/alerts.mjs"
import {report} from "../scripts/metrics.mjs"

function traffic(endpoint, n, durationMs=20, failures=0, conflicts=0) {
  return Array.from({length:n}, (_,i) => {
    const traceId = crypto.randomUUID()
    const status = i < failures ? 500 : i < failures + conflicts ? 409 : 200
    const signal = status === 500 ? "server_error" : status === 409 ? "conflict" : "ok"
    return [
      JSON.stringify({event:"wayfolk.http", endpoint, traceId, durationMs, status, signal}),
      JSON.stringify({event:"wayfolk.span", stage:"identity", traceId, durationMs:1, signal:"ok"})
    ]
  }).flat()
}

test("Missing HTTP, empty endpoint coverage and absent spans are distinct", async () => {
  for (const lines of [[], ['{"event":"wayfolk.dispatch","signal":"new"}'], ["private"]]) {
    const alerts = assess(await report(lines))
    assert.equal(alerts[0].level, "critical")
    assert.equal(alerts[0].scope, "telemetry")
    assert.ok(alerts.every(row => row.level !== "ok"))
  }
  const alerts = assess(await report([traffic("board",1)[0]]))
  assert.deepEqual(alerts.map(row => row.title),
    ["No correlated spans", "Empty endpoint coverage", "Insufficient sample"])
  assert.equal(alerts[1].scope, "mobile")
})

test("A sparse endpoint never borrows the other endpoint's sample", async () => {
  const alerts = assess(await report([...traffic("board",99,2000,99), ...traffic("mobile",100,5000)]))
  assert.deepEqual(alerts.map(row => [row.scope,row.level]), [["board","suppressed"],["mobile","ok"]])
})

test("Independent threshold breaches appear together, with critical findings first", async () => {
  const summary = await report([...traffic("board",100,1501,1,10), ...traffic("mobile",100,5001)])
  const alerts = assess(summary)
  assert.deepEqual(alerts.map(row => row.title), [
    "Server errors at or above 1%", "Slow responses", "Conflicts at or above 10%", "Slow responses"
  ])
  assert.equal(alerts[0].level, "critical")
  assert.equal(alerts[3].scope, "mobile")
  assert.deepEqual(assess(summary), alerts)
})

test("A complete window needs no fallback traffic and accepts p95 at the threshold", async () => {
  const lines = [...traffic("board",100,1500), ...traffic("mobile",100,5000)]
  assert.deepEqual(assess(await report(lines)).map(row => row.level), ["ok","ok"])
  const overflow = {...await report(lines), overflow:1}
  assert.deepEqual(assess(overflow).map(row => row.title), ["Incomplete window"])
})

test("Quality, client and dispatch prompts use allowlisted text only", async () => {
  const [http,span] = traffic("board",1)
  const signal = (type,signal) => JSON.stringify({event:"wayfolk."+type,signal})
  const r = await report([http, http, span, traffic("board",1)[1], "sensitive",
    signal("client","render_exception"), signal("dispatch","stopped"),
    ...Array(10).fill(signal("dispatch","retry")), ...Array(10).fill(signal("client","slow_render"))])
  r.flags.push("sensitive")
  const alerts = assess(r)
  for (const [scope,n] of [["client",2],["dispatch",2],["telemetry",3]])
    assert.equal(alerts.filter(row => row.scope===scope).length,n)
  assert.doesNotMatch(JSON.stringify(alerts), /sensitive|traceId|[a-f0-9]{8}-/)
  for (const row of alerts) {
    assert.deepEqual(Object.keys(row), ["level","scope","title","action"])
    assert.ok(row.action)
  }
})

test("Empty matching coverage requires 100 empty searches and no matches", async () => {
  const baseline = await report([...traffic("board",100), ...traffic("mobile",100)])
  for (const [empty_search, matched_search, expected] of [[99,0,false],[100,0,true],[101,1,false],[100,undefined,false]]) {
    const alerts = assess({...baseline, dispatch:{empty_search,matched_search}})
    assert.equal(alerts.some(row => row.scope==="dispatch" && row.level==="warning" &&
      row.title==="Empty matching coverage"), expected)
  }
})

test("High client rejection rates cannot look healthy, including all throttled traffic", async () => {
  const lines = traffic("board",100)
  for (const [count,expected] of [[49,"ok"],[50,"warning"],[100,"warning"]]) {
    const events = lines.map((line,i) => i%2 || i>=count*2 ? line :
      JSON.stringify({...JSON.parse(line),status:429,signal:"throttled"}))
    const board = assess(await report(events)).filter(row => row.scope==="board")
    assert.deepEqual(board.map(row=>row.level),[expected])
  }
})

test("one traced request cannot hide lost spans on the rest of a window", async()=>{
  const lines=[...traffic("board",100),...traffic("mobile",100)]
  const summary=await report(lines.filter((_,i)=>i===1||i%2===0))
  assert.equal(summary.correlated,1)
  assert.equal(assess(summary)[0].title,"Partial trace coverage")
})

test("Maintenance peaks survive repeated samples and reject private or malformed fields",async()=>{
  const sample={event:"wayfolk.operations",delivered:4,late:2,quarantined:1,expiredPush:2,ledgerReview:1}
  const cleanup=JSON.stringify({event:"wayfolk.cleanup",signal:"ok"})
  const lines=[sample,sample,{...sample,user:"private"},{...sample,late:-1},{...sample,late:null}]
  const summary=await report([cleanup,...lines.map(row=>JSON.stringify(row))])
  assert.equal(summary.invalid,3)
  assert.equal(summary.operations.samples,2)
  assert.equal(summary.operations.late,2)
  assert.ok(!JSON.stringify(summary).includes("private"))
  const alerts=assess(summary)
  for(const scope of ["queue","delivery","settlement"])assert.ok(alerts.some(a=>a.scope===scope))
  assert.ok(assess(await report([cleanup])).some(a=>a.title==="Missing maintenance metrics"))
})

import {incidentRouter} from "../scripts/alerts.mjs"
test("Escalation deduplicates, honors acknowledgement and reopens after recovery",async()=>{
  const route=incidentRouter()
  const outage=await report([])
  const ok=await report(traffic("board",100))
  assert.deepEqual(route(outage,0),[{scope:"telemetry",to:"primary"}])
  assert.deepEqual(route(outage,299999),[])
  assert.deepEqual(route(outage,300000),[{scope:"telemetry",to:"backup"}])
  assert.deepEqual(route(outage,600000),[])
  route(ok,610000)
  assert.equal(route(outage,620000)[0].to,"primary")
  assert.deepEqual(route(outage,630000,["telemetry"]),[])
  assert.deepEqual(route(outage,930000),[])
})

test("Backup, clock faults and delivery deferrals cannot report native success",async()=>{
  const counts={slot:20,at:1200000,expiredFixes:2,expiredMessages:0}
  const event="wayfolk.cleanup"
  const stream=[
    {event:"wayfolk.fallback",signal:"ok",...counts},
    {event:"wayfolk.fallback",signal:"failed"},
    {event,signal:"invalid-time"},{event,signal:"gap",gapMs:155000},
    {event:"wayfolk.delivery",signal:"deferred"},
    {event,signal:"ok",...counts,account:"private"},
    {event,signal:"ok",...counts,expiredFixes:-1}
  ].map(row=>JSON.stringify(row))
  const summary=await report(stream)
  assert.equal(summary.invalid,2)
  assert.equal(summary.cleanup.ok,0)
  assert.equal(summary.fallback.ok,1)
  assert.equal(summary.providers.deferred,0)
  for(const title of ["Scheduler timing fault","Backup maintenance failed","Maintenance delivery deferred"])
    assert.ok(assess(summary).some(a=>a.title===title))
  assert.equal((await report([JSON.stringify({event,signal:"ok",...counts})])).cleanup.ok,1)
})

test("24-hour heartbeat evidence requires fresh ordered native ticks and excludes manual completions",async()=>{
  const {reviewHeartbeat}=await import("../scripts/heartbeat-review.mjs")
  const now=172800000
  const tick=(at,event="wayfolk.cleanup")=>JSON.stringify({event,signal:"ok",at,slot:Math.floor(at/60000),expiredFixes:0,expiredMessages:0})
  const day=Array.from({length:1441},(_,i)=>tick(now-86400000+60000*i))
  assert.equal((await reviewHeartbeat(day,now)).continuous,true)
  const backup=tick(now,"wayfolk.fallback")
  const gaps=await reviewHeartbeat([...day.slice(0,-3),backup,day.at(-1)],now)
  assert.deepEqual(gaps.faults,["heartbeat-gap"])
  assert.equal(gaps.backups,1)
  for(const rows of [[backup],day.slice(1),[...day,day.at(-1)],[...day,tick(now+1)],
    [...day,'{"event":"wayfolk.delivery","signal":"deferred"}'],[...day,"private"]]){
    const result=await reviewHeartbeat(rows,now)
    assert.equal(result.continuous,false)
    assert.ok(!JSON.stringify(result).includes("private"))
  }
  assert.equal((await reviewHeartbeat(day,now+150000)).continuous,false)
})
