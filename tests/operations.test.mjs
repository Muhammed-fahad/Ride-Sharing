import test from "node:test"
import assert from "node:assert/strict"
import {randomBytes} from "node:crypto"
import {once} from "node:events"
import {windowFeed,operatorServer} from "../scripts/operations.mjs"
import {observe} from "../app/api/telemetry.js"

test("live instrumentation expires, ignores private input and distinguishes silence from closure",async t=>{
  let clock=0
  const feed=windowFeed(()=>clock)
  assert.match(await feed.render(),/Waiting for HTTP/)
  t.mock.method(console,"info",feed.push)
  const res=await observe("board",span=>span("board",()=>new Response("private-message")))
  feed.push('{"event":"wayfolk.client","signal":"slow_render","name":"private-message"}')
  const html=await feed.render()
  assert.match(html,/Receiving HTTP/)
  assert.match(html,/board · 1 requests/)
  assert.match(html,/1 spans/)
  assert.doesNotMatch(html,/private-message|traceId|<script|https?:/)
  assert.ok(!html.includes(res.headers.get("X-Wayfolk-Trace")))
  clock=90000
  assert.match(await feed.render(),/No recent HTTP/)
  clock=300000
  assert.match(await feed.render(),/board · 0 requests/)
  feed.end()
  assert.match(await feed.render(),/Stream closed/)
})

test("bounded stream marks evictions and clears the warning on expiry",async()=>{
  let clock=0
  const feed=windowFeed(()=>clock)
  for(let i=0;i<8193;i++)feed.push("bad")
  assert.match(await feed.render(),/Older events were dropped/)
  clock=301000
  assert.doesNotMatch(await feed.render(),/Older events were dropped/)
})

test("only authenticated same-site reads are accepted and audited without secrets",async t=>{
  const actions=[],key=randomBytes(32).toString("hex")
  assert.throws(()=>operatorServer(windowFeed(),"",()=>{}))
  const server=operatorServer(windowFeed(),key,x=>actions.push(x))
  server.listen(0,"127.0.0.1")
  await once(server,"listening")
  t.after(()=>server.close())
  const url="http://127.0.0.1:"+server.address().port+"/"
  const headers={authorization:"Basic "+Buffer.from("ops:"+key).toString("base64")}
  assert.equal((await fetch(url)).status,401)
  assert.equal((await fetch(url,{headers:{authorization:"Basic incorrect"}})).status,401)
  assert.equal((await fetch(url+"?key="+key,{headers})).status,404)
  assert.equal((await fetch(url,{method:"POST",headers})).status,404)
  const ok=await fetch(url,{headers})
  assert.equal(ok.status,200)
  assert.match(ok.headers.get("cache-control"),/no-store/)
  assert.match(ok.headers.get("content-security-policy"),/frame-ancestors 'none'/)
  assert.ok(!(await ok.text()).includes(key))
  assert.deepEqual(actions,["denied","denied","denied","denied","view"])
})

test("operator sees an outage and a healthy replacement window",async t=>{
  let clock=0
  const feed=windowFeed(()=>clock),key=randomBytes(32).toString("hex")
  const server=operatorServer(feed,key,()=>{})
  server.listen(0,"127.0.0.1")
  await once(server,"listening")
  t.after(()=>server.close())
  t.mock.method(console,"info",feed.push)
  async function batch(failures){
    for(let i=0;i<100;i++)
      await observe("board",()=>new Response(null,{status:i<failures?503:200}))
    const res=await fetch("http://127.0.0.1:"+server.address().port+"/",{
      headers:{authorization:"Basic "+Buffer.from("ops:"+key).toString("base64")}
    })
    assert.equal(res.status,200)
    return res.text()
  }
  assert.match(await batch(3),/Server errors at or above/)
  clock=301000
  const healthy=await batch(0)
  assert.match(healthy,/board · 100 requests/)
  assert.doesNotMatch(healthy,/Server errors at or above/)
})

test("Cleanup monitoring detects failure, silence and closure without trusting malformed signals",async()=>{
  let clock=0
  const feed=windowFeed(()=>clock)
  feed.push('{"event":"wayfolk.cleanup","signal":"ok","session":"private"}')
  assert.match(await feed.render(),/Cleanup unverified/)
  feed.push('{"event":"wayfolk.cleanup","signal":"ok"}')
  clock=149999
  assert.match(await feed.render(),/Recent cleanup signal/)
  clock++
  assert.match(await feed.render(),/Cleanup overdue/)
  feed.push('{"event":"wayfolk.cleanup","signal":"failed"}')
  feed.push('{"event":"wayfolk.cleanup","signal":"ok"}')
  assert.match(await feed.render(),/Scheduled cleanup failed/)
  feed.end()
  assert.match(await feed.render(),/Cleanup unverified/)
})

test("Provider warnings and missing native heartbeat escalate locally without exposing input",async()=>{
  let now=0
  const feed=windowFeed(()=>now)
  for(const row of [
    {event:"wayfolk.delivery",signal:"provider_deferred",count:1},
    {event:"wayfolk.maps",operation:"route",outcome:"rate_limit",durationMs:12},
    {event:"wayfolk.verify_provider",provider:"twilio",op:"send",status:503},
    {event:"wayfolk.delivery",signal:"provider_deferred",count:1,phone:"secret"}
  ])feed.push(JSON.stringify(row))
  const html=await feed.render()
  for(const warning of ["Push attempts deferred","Map provider errors","Verification provider errors"])assert.ok(html.includes(warning))
  assert.ok(!html.includes("secret"))
  now=150000
  assert.ok((await feed.incidents()).some(a=>a.scope==="cleanup"&&a.to==="primary"))
  now=450000
  assert.ok((await feed.incidents()).some(a=>a.scope==="cleanup"&&a.to==="backup"))
})
