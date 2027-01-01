import {Response as WorkerResponse,convertV4MiniflareOptions} from "miniflare"
import assert from "node:assert/strict"
import {Miniflare} from "./local-runtime.mjs"
import {readFileSync,readdirSync} from "node:fs"

const config=JSON.parse(readFileSync("dist/server/wrangler.json","utf8"))
assert.ok(config.compatibility_flags.includes("fetch_redirect_error"))
assert.deepEqual(config.triggers?.crons,["* * * * *"],"Missing one-minute cleanup trigger in built worker config")
const stable={
  modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(f=>f.endsWith(".js")&&f!=="index.js")].map(f=>({type:"ESModule",path:"dist/server/"+f})),
  compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,d1Databases:["DB"],
  bindings:{WAYFOLK_PHONE_KEY:"x".repeat(32),WAYFOLK_VERIFY_URL:"https://provider.invalid",WAYFOLK_VERIFY_TOKEN:"synthetic"},
  outboundService:async req=>{
    assert.equal(new URL(req.url).hostname,"provider.invalid")
    const {op,code,challenge}=await req.json()
    return WorkerResponse.json({challenge,sent:op==="send",verified:op==="verify"&&code==="012345"})
  }
}
const mf=new Miniflare(stable)
try{
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql).run()
  const nonce=crypto.randomUUID()
  const {viewerFor}=await import("../app/api/session.js")
  const viewer=await viewerFor(nonce,"member")
  const call=(path,op,cookie="",user="member")=>mf.dispatchFetch("https://app.invalid/api/"+path,{
    method:"POST",headers:{"content-type":"application/json","x-wayfolk":"1",
      "oai-authenticated-user-id":user,"oai-authenticated-user-email":user+"@example.invalid",
      "x-wayfolk-session":nonce,"x-wayfolk-viewer":viewer,cookie},
    body:JSON.stringify(path==="mobile"?{op,phone:"+919000000001",code:"012345"}:{op})})
  assert.equal((await call("mobile","send")).status,200)
  const verified=await call("mobile","verify")
  assert.equal(verified.status,200)
  const cookie=verified.headers.get("set-cookie").split(";")[0]
  assert.equal((await (await call("mobile","status",cookie,"other")).json()).verified,false)
  for(const [endpoint,op] of [["board","read"],["maps","capabilities"]]){
    assert.equal((await call(endpoint,op)).status,403)
    assert.equal((await call(endpoint,op,cookie)).status,200)
  }
  // Replace the local deployment while retaining its original database binding.
  const started=performance.now()
  await mf.setOptions(convertV4MiniflareOptions({modules:true,d1Databases:["DB"],
    script:"export default {fetch(){return new Response(null,{status:503})}}"}))
  assert.equal((await call("board","read",cookie)).status,503)
  await mf.setOptions(convertV4MiniflareOptions(stable))
  assert.equal((await call("board","read",cookie)).status,200)
  assert.equal((await call("board","read")).status,403)
  console.log("Local Worker rollback restored protected access in",Math.ceil(performance.now()-started),"ms including fault injection")
  assert.equal((await call("mobile","revokeAll",cookie)).status,200)
  assert.equal((await call("board","read",cookie)).status,403)
  assert.equal((await call("maps","capabilities",cookie)).status,403)
  console.log("Built worker accepted a verified browser and denied missing, mismatched and revoked access.")
}finally{await mf.dispose()}
