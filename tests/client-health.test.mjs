import test from "node:test"
import assert from "node:assert/strict"
import {installClientHealth,reportClient} from "../app/client-health.js"

function capture(t,initial){
  let now=initial
  const rows=[]
  t.mock.method(Date,"now",()=>now)
  for(const method of ["error","info"])t.mock.method(console,method,(...args)=>rows.push(args))
  return {advance:ms=>{now+=ms},rows}
}
const expected=signal=>[JSON.stringify({event:"wayfolk.client",signal})]

test("Only fixed signals are logged and bursts are bounded independently",t=>{
  const {rows,advance}=capture(t,0)
  for(const value of ["gate 12","__proto__",{toJSON(){throw Error()}},undefined])reportClient(value)
  assert.deepEqual(rows,[])
  for(let i=0;i<100;i++)reportClient("render_exception")
  reportClient("unhandled_error")
  advance(9999)
  reportClient("render_exception")
  assert.deepEqual(rows,[expected("render_exception"),expected("unhandled_error")])
  advance(1)
  reportClient("render_exception")
  assert.equal(rows.length,3)
})

test("Browser listeners never inspect event details or prevent default handling and detach on cleanup",t=>{
  const {rows,advance}=capture(t,100000)
  const target=new EventTarget()
  const cleanup=installClientHealth(target)
  let inspected=false
  for(const type of ["error","unhandledrejection"]){
    const event=new Event(type,{cancelable:true})
    for(const field of ["reason","message","stack","filename","error"])
      Object.defineProperty(event,field,{get(){inspected=true;return "private stop"}})
    assert.equal(target.dispatchEvent(event),true)
  }
  assert.equal(inspected,false)
  cleanup()
  cleanup()
  advance(10000)
  for(const name of ["error","unhandledrejection"])target.dispatchEvent(new Event(name))
  assert.deepEqual(rows,[expected("unhandled_error"),expected("unhandled_rejection")])
})

test("Navigation load is observed once per window before or after mount",t=>{
  const {rows,advance}=capture(t,200000)
  let elapsed=0
  const target=new EventTarget()
  target.performance={getEntriesByType:type=>type==="navigation"?[{loadEventStart:elapsed}]:[]}
  const cleanup=installClientHealth(target)
  assert.deepEqual(rows,[])
  elapsed=4000
  target.dispatchEvent(new Event("load"))
  cleanup()
  advance(20000)
  installClientHealth(target)()
  assert.deepEqual(rows,[expected("slow_render")])
  for(elapsed of [undefined,Infinity,NaN,3999,"5000",5000]){
    const other=new EventTarget()
    other.performance=target.performance
    installClientHealth(other)()
  }
  assert.deepEqual(rows,[expected("slow_render"),expected("slow_render")])
})

test("Broken log sinks, blocked timing APIs and partial listener installation fail safely",t=>{
  const {rows,advance}=capture(t,300000)
  const broken=t.mock.method(console,"error",()=>{throw Error("sink unavailable")})
  assert.doesNotThrow(()=>reportClient("render_exception"))
  assert.equal(broken.mock.callCount(),1)
  broken.mock.restore()
  const target=new EventTarget()
  Object.defineProperty(target,"performance",{get(){throw Error("blocked")}})
  installClientHealth(target)()
  installClientHealth(undefined)()
  const attached=new Set()
  installClientHealth({
    addEventListener(type){if(type==="load")throw Error("blocked");attached.add(type)},
    removeEventListener(type){attached.delete(type)}
  })()
  assert.equal(attached.size,0)
  advance(10000)
  target.dispatchEvent(new Event("error"))
  assert.deepEqual(rows,[])
})
