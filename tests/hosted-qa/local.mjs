import {wave} from "./wave.mjs"
import {Miniflare} from "../local-runtime.mjs"
import {readdirSync,readFileSync} from "node:fs"
import assert from "node:assert/strict"
import {searchView} from "../../app/api/board/d1-board.ts"
import {allowSearch} from "../../app/api/board/quota.js"
import {runStep,report,readProbe} from "./checks.mjs"
const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["QA_DB"]})
try{
 const db=await mf.getD1Database("QA_DB")
 for(const file of readdirSync("drizzle").sort().filter(x=>x.endsWith(".sql")))
   for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))if(sql.trim())await db.prepare(sql).run()
 await assert.rejects(runStep({DB:db,QA_DB:db},0),/binding/)
 const {labels}=await report(db)
 for(let i=0;i<labels.length;i++){
   const data=await runStep({QA_DB:db},i)
   assert.equal(data.results.length,i+1)
   console.log(labels[i],data.results.at(-1).summary)
 }
 await assert.rejects(runStep({QA_DB:db},0),/sequence/)
 assert.deepEqual(await Promise.all([0,1,2,3].map(slot=>readProbe({QA_DB:db},slot))),Array(4).fill({ok:true}))
 await assert.rejects(readProbe({QA_DB:db},4),/index/)
 // A batch must share the same counter as road searches. A denied read
 // must return zero rows even inside the database adapter.
 await assert.rejects(wave({QA_DB:db,DB:db}),/scope/)
 for(let i=0;i<2;i++){
   const result=await wave({QA_DB:db})
   assert.deepEqual([result.posts,result.replays,result.visible,result.excluded],[1,1,4,1])
 }
 assert.deepEqual(await report(db).then(row=>row.results.length),labels.length)
 const viewer={userId:"quota-fixture",admin:false,safety:false}
 const sizes=[]
 const adapter={prepare:sql=>db.prepare(sql),batch:async queries=>{
   const replies=await db.batch(queries)
   sizes.push(replies[1].results.length)
   return replies
 }}
 for(let n=0;n<23;n++)assert.equal(await allowSearch(db,viewer.userId),true)
 const pair=await Promise.all([1,2].map(()=>searchView(adapter,viewer,"g",{kind:"offer",date:"2030-01-01",time:"10:00"})))
 assert.equal(pair.filter(Boolean).length,1)
 assert.equal(sizes.filter(n=>n===0).length,1)
 assert.equal(await allowSearch(db,viewer.userId),false)
 console.log("Batched search shared quota and returned no rows on denial")
}finally{await mf.dispose()}
