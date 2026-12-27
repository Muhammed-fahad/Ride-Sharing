import assert from "node:assert/strict"
import {Miniflare} from "miniflare"
import {readFileSync,readdirSync} from "node:fs"

const config=JSON.parse(readFileSync("dist/server/wrangler.json","utf8"))
const mf=new Miniflare({
  modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(f=>f.endsWith(".js")&&f!=="index.js")].map(f=>({type:"ESModule",path:"dist/server/"+f})),
  compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,d1Databases:["DB"]})
try{
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql).run()
  const worker=await mf.getWorker()
  const now=Date.now()
  for(const [ride,expires] of [["expired",now-1],["active",now+120000]])
    await db.prepare("INSERT INTO trip_fix VALUES(?, 'session', 'driver','guest', 10,20,?,?)").bind(ride,now-100,expires).run()
  for(let i=0;i<2;i++){
    const result=await worker.scheduled({cron:"* * * * *"})
    assert.equal(result.outcome,"ok")
    assert.deepEqual((await db.prepare("SELECT ride FROM trip_fix").all()).results,[{ride:"active"}])
  }
  console.log("Built worker cleanup passed twice. Expired fix deleted, unexpired fix preserved.")
}finally{await mf.dispose()}
