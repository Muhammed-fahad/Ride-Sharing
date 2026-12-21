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
    assert.equal(logs().length,2);
  } finally { hook.deregister(); }
});
