import {tmpdir} from "node:os"
import {join as pathJoin} from "node:path"
import {timedNotices} from "../app/api/board/timed.js"
import {subscription,flushPush,pushConfig} from "../app/api/board/push.js"
import assert from 'node:assert/strict'
import {Miniflare} from './local-runtime.mjs'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {serveBoard} from '../app/api/board/store.js'
import {sync} from '../app/directory.js'
import {day} from '../app/model.js'

const store=mkdtempSync(pathJoin(tmpdir(),"booking-drill-"))
const boot=()=>new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"],resourcePersistencePath:store})
let mf=boot()
try {
 let db=await mf.getD1Database("DB")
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
 const date=day(1), start=Date.parse(date+'T10:00:00+05:30')
 let now=start-600000
 Date.now=()=>now
 const call=async(userId,body={op:"read"},expected=200,key=crypto.randomUUID())=>{
   const res=await serveBoard(new Request("https://example.test/api/board",{method:"POST",headers:{"x-wayfolk":"1","Idempotency-Key":key},body:JSON.stringify(body)}),db,{userId},false,false,undefined,cfg)
   const result=await res.json()
   if(expected===null)return res.status
   assert.equal(res.status,expected,JSON.stringify([userId,body.op,result.error]))
   return result
 }
 const query={gid:'g',kind:'offer',date,time:'10:00',from:'School',to:'Park'}
 const post={op:"post",activeId:"g",kind:"offer",start:"School",end:"Park",durationMinutes:60,point:"Gate",limit:0,vehicle:"Car",cost:0,date,time:"10:00"}
 const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"])
 const cfg=pushConfig({WAYFOLK_PUSH_JWK:JSON.stringify(await crypto.subtle.exportKey("jwk",keys.privateKey)),WAYFOLK_PUSH_CONTACT:"mailto:test@example.invalid"})
 const deliveries=[]
 cfg.transport=async(url,options)=>{
   assert.equal(options.body.byteLength,0)
   deliveries.push(url)
   return new Response(null,{status:201})
 }
 const endpoint=id=>"https://web.push.apple.com/"+"x".repeat(20)+id
 for(const user of ["owner","first","outsider"]){
   await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind(user,start+86400000).run()
   await subscription(db,user,{op:"pushOn",endpoint:endpoint(user)})
 }
 const old=endpoint("first"),current=endpoint("new")
 await subscription(db,"first",{op:"pushPreferences",endpoint:old,categories:13,quietStart:1320,quietEnd:420})
 for(let i=0;i<2;i++){
   const prefs=await subscription(db,"first",{op:"pushOn",endpoint:current})
   assert.deepEqual([prefs.categories,prefs.quietStart,prefs.quietEnd],[13,1320,420])
 }
 await subscription(db,"first",{op:"pushOff",endpoint:old})
 assert.ok((await subscription(db,"first",{op:"pushStatus",endpoint:current})).enabled)
 const [offer]=(await call("owner",post)).rides
 const join={op:"join",id:offer.id,activeId:"g",revision:0,from:query.from,to:query.to,query}
 const [one]=(await call("first",join)).rides
 assert.deepEqual(deliveries.splice(0),[endpoint("owner")])
 await call("owner",{op:"approve",id:one.id,revision:1})
 assert.deepEqual(deliveries.splice(0),[current])
 assert.equal(await timedNotices(db),0)
 now=start-300000
 const ticks=await Promise.all([timedNotices(db),timedNotices(db)])
 assert.equal(ticks[0]+ticks[1],1)
 await Promise.all([flushPush(db,cfg),flushPush(db,cfg)])
 assert.deepEqual(deliveries.splice(0).sort(),[endpoint("owner"),current].sort())
 await mf.dispose()
 mf=boot()
 db=await mf.getD1Database("DB")
 for(const user of ["owner","first"]){
   const notices=(await call(user)).me.activity.filter(n=>n.message.includes("five minutes"))
   assert.equal(notices.length,1)
   await call(user,{op:"clearActivity",ids:[notices[0].id]})
 }
 assert.equal(await timedNotices(db),0)
 await call("owner",{op:"arrive",id:one.id,revision:2})
 assert.deepEqual(deliveries.splice(0),[current])
 await call("owner",{op:"cancel",id:one.id,revision:3})
 assert.deepEqual(deliveries.splice(0),[current])
 now=start
 await timedNotices(db)
 assert.equal((await call("owner")).me.activity.filter(n=>n.message.includes("offer expired")).length,1)
 assert.equal(await timedNotices(db),0)
 assert.equal((await call("outsider")).me.activity?.length||0,0)
 await flushPush(db,cfg)
 assert.deepEqual(deliveries.splice(0),[endpoint("owner")])
 // Reverse the posting roles. Test a rejection, then a request that expires
 // without either participant opening the application.
 for(const [index,scenario] of ["decline","timeout"].entries()){
   const date=day(index+1),kind="request"
   const startAt=Date.parse(date+"T10:00:00+05:30")
   now=startAt-1200000
   for(const account of ["owner","first"]){
     await db.prepare("UPDATE mobile_verification SET verified_until=? WHERE account=?").bind(startAt+600000,account).run()
     await subscription(db,account,{op:"pushOn",endpoint:endpoint(account)})
   }
   const listing=(await call("owner",{...post,date,kind})).rides.find(r=>r.date===date)
   const booking=(await call("first",{...join,id:listing.id,query:{...query,kind,date}})).rides.find(r=>r.date===date)
   assert.deepEqual(deliveries.splice(0),[endpoint("owner")])
   if(scenario==="decline"){
     await call("owner",{op:"leave",id:booking.id,revision:1})
     assert.deepEqual(deliveries.splice(0),[endpoint("first")])
   }else{
     now+=900000
     await timedNotices(db)
     await flushPush(db,cfg)
     assert.deepEqual(deliveries.splice(0).sort(),[endpoint("first"),endpoint("owner")].sort())
     for(const account of ["owner","first"]){
       const events=(await call(account)).me.activity.filter(n=>n.bookingId===booking.id&&/expired/.test(n.message))
       assert.equal(events.length,1)
     }
   }
   now=startAt
   await timedNotices(db)
   await flushPush(db,cfg)
   assert.deepEqual(deliveries.splice(0),[endpoint("owner")])
   assert.equal((await call("owner")).me.activity.filter(n=>n.date===date&&/request expired/.test(n.message)).length,1)
 }
 console.log("Timed pickup, dismissal, restart, expiry, transfer, arrival and cancellation passed")
}finally{
 await mf.dispose()
 rmSync(store,{recursive:true,force:true})
}
