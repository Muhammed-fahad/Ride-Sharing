import assert from "node:assert/strict"
import {Miniflare} from "../local-runtime.mjs"
import {readFileSync,readdirSync} from "node:fs"

const config=JSON.parse(readFileSync("dist/server/wrangler.json","utf8"))
assert.deepEqual(config.triggers?.crons,["* * * * *"],"Missing one-minute cleanup trigger in built worker config")
const mf=new Miniflare({
  modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(f=>f.endsWith(".js")&&f!=="index.js")].map(f=>({type:"ESModule",path:"dist/server/"+f})),
  compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,d1Databases:["QA_DB"]})
try{
  const db=await mf.getD1Database("QA_DB")
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql).run()
  const post=async action=>(await mf.dispatchFetch("https://private.invalid/internal/maintenance",{method:"POST",headers:{"X-Wayfolk-Maintenance":"1","X-QA-Fixtures":action}})).json()
  const before=await post("seed")
  assert.ok(before.counts.every(r=>r.total===2&&r.valid===1))
  assert.equal((await post("run")).state,"completed")
  const after=await post("read")
  assert.ok(after.counts.every(r=>r.total===1&&r.valid===1))
  assert.ok(after.retry.retry>after.retry.pending)
  assert.equal((await post("run")).state,"duplicate")
  assert.equal(await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first(),null)
  for(let i=0;i<2;i++){
    const wave=await post("wave")
    assert.deepEqual([wave.posts,wave.replays,wave.visible,wave.excluded],[1,1,4,1])
  }
  console.log("QA maintenance isolation, deletion, provider outage and replay passed")
}finally{await mf.dispose()}
