import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { observe } from "../app/api/telemetry.js";

const marker = "private-ride-name-9800000000";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function capture(t) {
  const logs = [];
  t.mock.method(console, "info", (...args) => {
    logs.push(args);
  });
  return () => logs.map(args => {
    assert.equal(args.length, 1);
    const [line] = args;
    assert.ok(line.length < 256);
    assert.ok(!line.includes(marker));
    const event = JSON.parse(line);
    if(event.event==="wayfolk.span"){
      assert.deepEqual(Object.keys(event).sort(),["durationMs","event","signal","stage","traceId"]);
      assert.match(event.traceId,uuid);
      assert.ok(["identity","verification","board","matching","query","command","mobile"].includes(event.stage));
      assert.ok(["ok","exception"].includes(event.signal));
      return event;
    }
    assert.deepEqual(Object.keys(event).sort(),
      ["durationMs", "endpoint", "event", "signal", "status", "traceId"]);
    assert.match(event.traceId, uuid);
    assert.equal(event.event, "wayfolk.http");
    assert.ok(Number.isInteger(event.durationMs) && event.durationMs >= 0 && event.durationMs <= 600000);
    return event;
  });
}

test("HTTP outcomes have bounded timing, no request content and fresh trace IDs", async t => {
  const logs = capture(t);
  let time = 100;
  t.mock.method(performance, "now", () => time);
  const outcomes = [
    [200, "ok"], [400, "invalid"], [401, "unauthorized"], [403, "forbidden"],
    [409, "conflict"], [429, "throttled"], [500, "server_error"], [503, "unavailable"],
  ];
  for (const [status, signal] of outcomes) {
    const res = await observe("board", () => {
      time += status === 503 ? 999999 : 12;
      return Response.json({ marker }, { status, headers: { "x-wayfolk-trace": marker } });
    });
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), { marker });
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(logs().at(-1), {
      event: "wayfolk.http", endpoint: "board", traceId: res.headers.get("x-wayfolk-trace"),
      status, signal, durationMs: status === 503 ? 600000 : 12,
    });
  }
  assert.equal(new Set(logs().map(e => e.traceId)).size, outcomes.length);
  assert.equal(logs().length, outcomes.length);
});

test("Exceptions never disclose private data or repeat a potentially committed action", async t => {
  const logs = capture(t);
  let calls = 0;
  const res = await observe(marker, async () => {
    calls++;
    throw new Error(marker);
  });
  assert.equal(calls, 1);
  assert.equal(res.status, 500);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.ok(!(await res.text()).includes(marker));
  assert.equal(logs().length, 1);
  assert.equal(logs()[0].endpoint, "other");
  assert.equal(logs()[0].signal, "exception");
  assert.equal(logs()[0].traceId, res.headers.get("x-wayfolk-trace"));
});

test("Logging failures preserve a successful outcome", async t => {
  t.mock.method(console, "info", () => { throw new Error(marker); });
  const res = await observe("mobile", () => Response.json({verified:true}));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {verified:true});
});

test("Both hosted routes record authorization failures without logging client identifiers", async t => {
  const logs = capture(t);
  const sources = {
    "../../chatgpt-auth":"export const getChatGPTUser=()=>null",
    "cloudflare:workers":"export const env={}",
  };
  const hook = registerHooks({resolve(id, ctx, next) {
    if (ctx.parentURL?.endsWith("/route.js") && Object.hasOwn(sources, id))
      return {url:"data:text/javascript,"+encodeURIComponent(sources[id]),shortCircuit:true};
    return next(id,ctx);
  }});
  try {
    for (const endpoint of ["board", "mobile"]) {
      const {POST} = await import("../app/api/"+endpoint+"/route.js");
      const req = new Request("https://example.invalid/api/"+endpoint+"?name="+marker, {
        method:"POST", headers:{"x-wayfolk":"1","x-wayfolk-trace":marker,"idempotency-key":marker},
        body:JSON.stringify({phone:marker,code:marker,route:marker}),
      });
      const res = await POST(req);
      assert.equal(res.status,401);
      assert.equal(logs().at(-1).signal,"unauthorized");
      assert.equal(logs().at(-1).endpoint,endpoint);
      assert.equal(logs().at(-1).traceId,res.headers.get("x-wayfolk-trace"));
      assert.equal(req.bodyUsed,false);
    }
    assert.deepEqual(logs().filter(e=>e.stage).map(e=>e.stage),["identity","identity","mobile"]);
    assert.equal(logs().filter(e=>e.endpoint).length,2);
  } finally { hook.deregister(); }
});

test("Concurrent stage measurements join only their own HTTP traces without replaying failures",async t=>{
  const {report}=await import("../scripts/metrics.mjs")
  const logs=capture(t)
  let writes=0
  const [board,mobile]=await Promise.all([
    observe("board",async span=>{
      await span("identity",async()=>marker)
      await span("verification",async()=>true)
      return span("board",async()=>{writes++;throw Error(marker)})
    }),
    observe("mobile",async span=>{
      await span(marker,()=>null)
      await span("identity",async()=>marker)
      return span("mobile",()=>Response.json({ok:true}))
    }),
  ])
  assert.equal(writes,1)
  assert.equal(board.status,500)
  assert.equal(mobile.status,200)
  const rows=logs()
  const stages=res=>rows.filter(r=>r.stage&&r.traceId===res.headers.get("x-wayfolk-trace")).map(r=>r.stage)
  assert.deepEqual(stages(board),["identity","verification","board"])
  assert.deepEqual(stages(mobile),["identity","mobile"])
  const summary=await report(rows.map(row=>JSON.stringify(row)))
  assert.equal(summary.correlated,2)
  assert.equal(summary.invalid,0)
  assert.equal(summary.http.board.spans.board.exceptions,1)
  assert.equal(summary.http.mobile.spans.mobile.count,1)
  assert.ok(!JSON.stringify(summary).includes(marker))
})

test("Clock failure after a committed action cannot replace its successful response",async t=>{
  const logs=capture(t)
  let calls=0,writes=0
  t.mock.method(performance,"now",()=>{if(++calls===3)throw Error(marker);return calls})
  const res=await observe("board",span=>span("board",()=>{writes++;return Response.json({ok:true})}))
  assert.equal(res.status,200)
  assert.deepEqual(await res.json(),{ok:true})
  assert.equal(writes,1)
  assert.deepEqual(logs().map(r=>r.event),["wayfolk.http"])
})

test("Unavailable trace generator and timing leave the operation and cache policy intact",async t=>{
  const logs=capture(t)
  t.mock.method(crypto,"randomUUID",()=>{throw Error(marker)})
  t.mock.method(performance,"now",()=>{throw Error(marker)})
  const res=await observe("mobile",span=>span("mobile",()=>Response.json({ok:true})))
  assert.equal(res.status,200)
  assert.equal(res.headers.get("cache-control"),"no-store")
  assert.deepEqual(logs(),[])
})

test("A single tracker or payment server error warrants review without exposing payloads",async t=>{
  const logs=capture(t)
  const {report}=await import("../scripts/metrics.mjs")
  const {assess}=await import("../scripts/alerts.mjs")
  for(const endpoint of ["tracker","payment"]){
    const result=await observe(endpoint,()=>Response.json({marker},{status:503}))
    assert.equal(result.headers.get("cache-control"),"no-store")
  }
  const summary=await report(logs().map(row=>JSON.stringify(row)))
  assert.equal(summary.invalid,0)
  for(const scope of ["tracker","payment"]){
    assert.equal(summary.http[scope].errors,1)
    assert.ok(assess(summary).some(item=>item.scope===scope&&item.level==="critical"))
  }
  assert.ok(!JSON.stringify(summary).includes(marker))
})

test("Server timing is restricted to numeric durations and fixed board stages",async()=>{
 const response=await observe("board",span=>span("identity",()=>span("not-a-stage",()=>Response.json({}))))
 assert.match(response.headers.get("Server-Timing"),/^worker;dur=\d+, identity;dur=\d+$/)
})
