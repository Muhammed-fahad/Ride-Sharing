import test from "node:test"
import assert from "node:assert/strict"
import {registerHooks} from "node:module"

// Replace only hosting bindings and the terminal handler. Exercise the actual
// route's gate before any board operations, including reads and role selection.
function browserRequest(url,options){
  const req=new Request(url,options)
  req.headers.set("cookie","__Host-wayfolk="+crypto.randomUUID())
  return req
}
const imports = {
  "../../chatgpt-auth":"export const getChatGPTUser=()=>globalThis.syntheticUser",
  "cloudflare:workers":"export const env={DB:{prepare:()=>({bind:account=>({first:()=>({verified_until:['verified','other'].includes(account)?Date.now()+50000:0})})})}, WAYFOLK_REVIEWER_IDS:'pending'}",
  "./store.js":"export const allowSearch=()=>false; export const serveBoard=()=>Response.json({reached:true})"
}
const hook=registerHooks({resolve(id,ctx,next){
  if(ctx.parentURL?.endsWith("/api/board/route.js")&&Object.hasOwn(imports,id))
    return {url:"data:text/javascript,"+encodeURIComponent(imports[id]),shortCircuit:true}
  return next(id,ctx)
}})
const {POST}=await import("../app/api/board/route.js")
hook.deregister()
test("Hosted board denies reads and writes before mobile verification, even for reviewers",async()=>{
  const call=(op,header="1")=>POST(browserRequest("https://example.invalid/api/board",{
    method:"POST",headers:{"x-wayfolk":header},body:JSON.stringify({op,verified:true})}))
  assert.equal((await call("read")).status,401)
  globalThis.syntheticUser={userId:"pending",email:"test@example.invalid"}
  for(const op of ["read","post","join","approve"]){
    const res=await call(op)
    assert.equal(res.status,403)
    assert.equal((await res.json()).code,"VERIFY_MOBILE")
  }
  globalThis.syntheticUser.userId="verified"
  assert.equal((await call("read","")).status,401)
  assert.deepEqual(await (await call("read")).json(),{reached:true})
  delete globalThis.syntheticUser
})

test("A second verified account cannot inherit the first driver's active tab or submit its response",async t=>{
  const {boardSession}=await import("../app/board-session.js")
  globalThis.syntheticUser={userId:"verified",email:"a@example.invalid"}
  t.after(()=>{delete globalThis.syntheticUser})
  const send=boardSession((url,options)=>POST(browserRequest(url,options)))
  const run=(op,fn=send)=>fn("https://example.invalid/api/board",{method:"POST",
    headers:{"x-wayfolk":"1"},body:JSON.stringify({op})})
  const first=(await run("read")).headers.get("X-Wayfolk-Viewer")
  assert.match(first,/^[a-f0-9]{64}$/)
  assert.equal((await run("read")).headers.get("X-Wayfolk-Viewer"),first)
  const second=boardSession((url,options)=>POST(browserRequest(url,options)))
  assert.notEqual((await run("read",second)).headers.get("X-Wayfolk-Viewer"),first)
  globalThis.syntheticUser={userId:"other",email:"b@example.invalid"}
  for(const op of ["read","join","approve"])assert.equal((await run(op)).status,401)
})

test("Test settlement requires bound session and respects account limits before gateway use",async t=>{
  const {boardSession}=await import("../app/board-session.js")
  globalThis.syntheticUser={userId:"verified",email:"a@example.invalid"}
  t.after(()=>{delete globalThis.syntheticUser})
  const send=boardSession((url,options)=>POST(browserRequest(url,options)))
  const run=(payment=true)=>send("https://example.invalid/api/board",{method:"POST",
    headers:{"x-wayfolk":"1","x-wayfolk-test-settlement":payment?"1":"0"},body:'{"op":"status"}'})
  assert.equal((await run()).status,403)
  assert.equal((await run(false)).status,200)
  const res=await run()
  assert.equal(res.status,429)
  assert.equal(res.headers.get("retry-after"),"60")
  globalThis.syntheticUser.userId="other"
  assert.equal((await run()).status,401)
})
