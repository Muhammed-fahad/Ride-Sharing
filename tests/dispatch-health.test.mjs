import test from "node:test"
import assert from "node:assert/strict"
import {retryDelay,dispatchSignal,allowAlerts,showAlert} from "../app/dispatch-health.js"

test("Retry temporary reads only, with finite backoff",()=>{
  for(const status of [0,408,500,503,504]){
    assert.deepEqual([1,2,3,4].map(i=>retryDelay(i,status)),[2000,4000,8000,null])
  }
  for(const status of [200,400,401,403,409,429,600])assert.equal(retryDelay(1,status),null)
  for(const n of [NaN,Infinity,0,-1,1.5])assert.equal(retryDelay(n,503),null)
})
test("Unsupported and blocked notifications leave the in-app option available",async()=>{
  for(const api of [undefined,{permission:"denied"},{permission:"default",requestPermission(){throw Error()}}]){
    assert.equal(await allowAlerts(api),false)
    assert.equal(showAlert(api),null)
  }
  class Mobile {static permission="granted";constructor(){throw Error()}}
  assert.equal(showAlert(Mobile),null)
})
test("Permission prompt is optional and browser payload is fixed",async()=>{
  let prompts=0
  class Notice{
    static permission="default"
    static async requestPermission(){prompts++;return this.permission="granted"}
    constructor(title,options){this.title=title;this.options=options}
  }
  assert.equal(showAlert(Notice),null)
  assert.ok(await allowAlerts(Notice))
  assert.ok(await allowAlerts(Notice))
  assert.equal(prompts,1)
  assert.deepEqual({...showAlert(Notice,"sensitive")},{title:"Wayfolk",options:{
    body:"Matching requests available. Check Drive when parked.",silent:true,tag:"wayfolk-drive"
  }})
})
test("Dispatch monitoring admits only fixed outcomes and cannot block delivery",t=>{
  const events=[]
  t.mock.method(console,"info",line=>events.push(JSON.parse(line)))
  for(const value of ["retry","recovered","new","reopened","in_app","browser","access_lost","offline","stopped",
    {id:42},"my-ride-123",undefined])dispatchSignal(value)
  assert.equal(events.length,9)
  assert.ok(events.every(row=>row.event==="wayfolk.dispatch"&&Object.keys(row).length===2))
  assert.doesNotMatch(JSON.stringify(events),/my-ride|42/)
  t.mock.method(console,"info",()=>{throw Error()})
  assert.doesNotThrow(()=>dispatchSignal("retry"))
})

test("Local report counts only bounded signals and flags interrupted sessions",async()=>{
  const {report}=await import("../scripts/dispatch-report.mjs")
  const event=signal=>JSON.stringify({event:"wayfolk.dispatch",signal})
  const summary=await report([...Array(10).fill(event("retry")),event("stopped"),event("recovered"),
    event("secret"),event("__proto__"),"invalid",JSON.stringify({event:"wayfolk.dispatch",signal:"retry",user:"secret"})])
  assert.equal(summary.counts.retry,10)
  assert.equal(summary.counts.recovered,1)
  assert.deepEqual(summary.flags,["inspect_connection_failures","inspect_repeated_retries"])
  assert.doesNotMatch(JSON.stringify(summary),/secret|__proto__/)
  assert.deepEqual((await report([])).flags,[])
})
