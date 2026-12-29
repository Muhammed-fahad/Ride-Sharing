// Reproducible SQL transfer benchmark. Synthetic public pins, no GPS, no network.
import {DatabaseSync} from "node:sqlite"
import {readFileSync,readdirSync} from "node:fs"
import assert from "node:assert/strict"
import {viewQuery} from "../app/api/board/repository.js"
import {areaBand} from "../app/nearby.js"
import {day} from "../app/model.js"

const sql=new DatabaseSync(":memory:")
try{
  for(const f of readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort())sql.exec(readFileSync("drizzle/"+f,"utf8"))
  const put=sql.prepare("INSERT INTO community_records VALUES(?,?)")
  const db={prepare:q=>({bind:(...args)=>{
    const statement=sql.prepare(q)
    return ()=>statement.all(...args)
  }})}
  sql.exec("BEGIN")
  put.run("head","seed")
  put.run("users/me",JSON.stringify({groups:[{gid:"g"}]}))
  const date=day(1)
  for(let i=0;i<10000;i++){
    const id=String(i)
    const ride={id,owner:"fixture",p:{gid:"g"},limit:0,date,time:"10:00",kind:"request",
      allowNearby:true,pins:[[12.5+(i%100)*.01,77.1+Math.floor(i/100)*.01]]}
    put.run("rides/"+id,JSON.stringify(ride))
  }
  sql.exec("COMMIT")
  const q={kind:"request",mode:"nearby",area:[13,77.6],radius:5}
  const measure=area=>{
    const run=viewQuery(db,"me",false,false,"g",area)
    const samples=[]
    let rows,eligible
    for(let i=0;i<10;i++){
      const start=performance.now()
      rows=run().filter(x=>x.id.startsWith("rides/"))
      eligible=rows.filter(x=>areaBand(JSON.parse(x.payload),q)<=q.radius).map(x=>x.id)
      samples.push(performance.now()-start)
    }
    return {eligible,rows:rows.length,medianMs:Math.round(samples.sort((a,b)=>a-b)[5]*100)/100}
  }
  const full=measure(),regional=measure(q)
  assert.deepEqual(regional.eligible,full.eligible)
  assert.ok(full.eligible.length>0&&regional.rows<full.rows/10)
  console.log(JSON.stringify({synthetic:true,baselineRows:full.rows,candidateRows:regional.rows,
    within5km:full.eligible.length,baselineMs:full.medianMs,regionalMs:regional.medianMs}))
}finally{sql.close()}
