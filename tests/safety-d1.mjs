import assert from 'node:assert/strict'
import {Miniflare} from './local-runtime.mjs'
import {readFileSync,readdirSync} from 'node:fs'
import {serveBoard} from '../app/api/board/store.js'
import {sync} from '../app/directory.js'
import {day} from '../app/model.js'

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try {
 const db=await mf.getD1Database("DB")
 for(const f of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
   for(const sql of readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))
     if(sql.trim()) await db.prepare(sql.trim()).run()
 const s={users:{},dir:[],links:[],flags:[],rides:[]}
 for(const id of ['g','h','i','j','k']){
   s.dir.push({id,co:'Club '+id,type:'Club',area:'Same area',aliases:[],status:'Approved'})
   for(const user of ['owner','first','second','third','outsider']){
     s.users[user]={name:'Private '+user}
     if(user==='outsider'&&id==='g')continue
     s.links.push({id:user+id,user,gid:id,status:'Confirmed'})
   }
 }
 s.trust=Object.keys(s.users).map(user=>({id:"car-"+user,kind:"driver",user,vehicle:"Car",plateEnd:"0192",status:"Approved",revision:1,expires:Date.now()+320*86400000}))
 sync(s)
 await db.prepare('INSERT INTO board VALUES(1,?,1)').bind(JSON.stringify(s)).run()
 const call=async(userId,body={op:"read"},expected=200)=>{
   const res=await serveBoard(new Request("https://example.test/api/board",{method:"POST",headers:{"x-wayfolk":"1"},body:JSON.stringify(body)}),db,{userId},false,["second","third"].includes(userId))
   const json=await res.json()
   assert.equal(res.status,expected,JSON.stringify([userId,body.op,json.error]))
   return json
 }
 const date=day(1),query={gid:'g',kind:'offer',date,time:'10:00',from:'School',to:'Park'}
 const post={op:"post",activeId:"g",kind:"offer",start:"School",end:"Park",durationMinutes:60,point:"Gate",limit:0,vehicle:"Car",cost:0,date,time:"10:00"}
 const [offer]=(await call("owner",post)).rides
 const [result]=(await call("first",{op:"read",query})).rides
 assert.equal(result.plateEnd,undefined)
 const [booking]=(await call("first",{op:"join",id:offer.id,activeId:"g",revision:0,from:query.from,to:query.to,query})).rides
 const id=booking.id
 await call("owner",{op:"approve",id,revision:booking.revision})
 assert.equal((await call("first")).rides[0].plateEnd,"0192")
 const [ticket]=(await call("first",{op:"reportRide",id,category:"Suspected account fraud"})).incidents
 const action=(action,revision)=>({op:"reviewIncident",fid:ticket.id,revision,action})
 assert.deepEqual((await call("owner")).incidents,[])
 await call("second",action("claim",0))
 await call("third",action("suspend",1),400)
 await call("second",action("suspend",1))
 assert.deepEqual((await call("first")).rides,[])
 const denied=await call("owner",{...post,kind:"request",date:day(3)},400)
 assert.match(denied.error,/suspended/)
 await call("third",action("claim",2))
 assert.ok((await call("owner")).me.suspended)
 assert.equal((await call("third")).incidents[0].hold,true)
 await call("third",action("restore",3))
 assert.ok(!(await call("owner")).me.suspended)
 await call("third",{...action("resolve",4),outcome:"Action taken"})
 const [closed]=(await call("first")).incidents
 assert.equal(closed.outcome,"Action taken")
 assert.ok(!("history" in closed||"subject" in closed))
 console.log("PASS local D1 safety rehearsal",ticket.createdAt,closed.updatedAt)
}finally{await mf.dispose()}
