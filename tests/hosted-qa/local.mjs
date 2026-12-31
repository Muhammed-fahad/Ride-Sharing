import {Miniflare} from "../local-runtime.mjs"
import {readdirSync,readFileSync} from "node:fs"
import assert from "node:assert/strict"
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
}finally{await mf.dispose()}
