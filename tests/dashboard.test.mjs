import test from "node:test"
import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {dashboard} from "../scripts/dashboard.mjs"
import {searchOutcome} from "../app/dispatch-health.js"

test("drill windows exercise the collector and recover independently",async()=>{
  const html=await dashboard()
  assert.deepEqual([...html.matchAll(/<summary><b>([^<]+)<\/b><span class="(\w+)"/g)].map(m=>m.slice(1)),[
    ["Baseline","ok"],["Slow board","warning"],["Failure burst","critical"],["Empty routes","warning"],
    ["Missing endpoint","warning"],["Sparse traffic","suppressed"],["Lost telemetry","critical"],["Recovery","ok"]
  ])
  for(const label of ["2,200 ms","8 / 200","0 / 100","Invalid","Missing HTTP telemetry","Empty matching coverage"])
    assert.ok(html.includes(label),label)
  assert.doesNotMatch(html,/traceId|00000000-0000|<script|https?:|<form/)
})

test("untrusted input cannot echo into a local report or appear as a drill",async()=>{
  const marker="PRIVATE-INPUT"
  const html=await dashboard([marker+"<script>",JSON.stringify({event:"wayfolk.dispatch",signal:marker})])
  assert.doesNotMatch(html,/PRIVATE-INPUT|<script|Synthetic drills|Within measured thresholds/)
  assert.match(html,/Invalid<\/small><strong>2/)
  assert.match(html,/p95<\/small><strong>—/)
  assert.match(html,/default-src 'none'/)
})

test("command handles missing data, invalid options and redaction",()=>{
  const run=arg=>spawnSync(process.execPath,["scripts/dashboard.mjs",arg],{input:"unknown_private_data",encoding:"utf8"})
  const check=run("--check")
  assert.equal(check.status,2)
  assert.equal(JSON.parse(check.stdout)[0].level,"critical")
  assert.doesNotMatch(check.stdout,/unknown_private_data/)
  assert.equal(run("--window").status,0)
  assert.equal(run("--unknown").status,64)
})

test("opt-in search diagnostics emit a single category, excluding participant rides",t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,"sessionStorage")
  t.after(()=>{if(before)Object.defineProperty(globalThis,"sessionStorage",before)
    else delete globalThis.sessionStorage})
  const events=[]
  t.mock.method(console,"info",s=>events.push(JSON.parse(s)))
  let enabled
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{getItem:()=>enabled}})
  searchOutcome([])
  assert.deepEqual(events,[])
  enabled="on"
  searchOutcome([{mine:true},{joined:true}])
  searchOutcome([{id:"private",start:"private"}])
  assert.deepEqual(events,["empty_search","matched_search"].map(signal=>({event:"wayfolk.dispatch",signal})))
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,get(){throw Error("blocked")}})
  assert.doesNotThrow(()=>searchOutcome([]))
  assert.equal(events.length,2)
})
