// Synthetic account adapter for the local Sprint 5 browser rehearsal.
// No listening socket and no hosted credentials. Account identities are fixtures.
import {createInterface} from "node:readline"
import {Miniflare} from "./local-runtime.mjs"
import {readFileSync,readdirSync} from "node:fs"
import {serveBoard} from "../app/api/board/store.js"
import {sync} from "../app/directory.js"
import {day,update} from "../app/model.js"
const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try {
 const db=await mf.getD1Database("DB")
 for(const f of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
   for(const sql of readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))
     if(sql.trim()) await db.prepare(sql.trim()).run()
 const accounts=["poster","guest","other"]
 const s={users:{},dir:[],links:[],flags:[],rides:[]}
 for(const id of ["g","h"])s.dir.push({id,co:"Club "+id,area:"Test zone "+id,type:"Club",aliases:[],status:"Approved"})
 for(const user of accounts){
   s.users[user]={name:user}
   s.links.push({id:user,user,gid:user==="other"?"h":"g",status:"Confirmed"})
 }
 s.trust=Object.keys(s.users).map(user=>({id:"car-"+user,kind:"driver",user,vehicle:"Car",status:"Approved",revision:1,expires:Date.now()+320*86400000}))
 sync(s)
 update(s,"poster",{op:"post",activeId:"g",kind:"offer",start:"Test origin",end:"Test destination",point:"Gate",
   vehicle:"Car",limit:0,date:day(1),time:"10:00",cost:0,pins:[[.018,.01],[.024,.015]]})
 await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(s)).run()
 for await (const line of createInterface({input:process.stdin})){
   const {who,body,key}=JSON.parse(line)
   if(!accounts.includes(who))throw Error("Unexpected fixture")
   const req=new Request("https://example.test/api/board",{method:"POST",headers:{"x-wayfolk":"1",...(key?{"Idempotency-Key":key}:{})},body})
   const res=await serveBoard(req,db,{userId:who},false)
   console.log(JSON.stringify({status:res.status,data:await res.json()}))
 }
} finally {await mf.dispose()}
