import {tmpdir} from "node:os"
import {join as pathJoin} from "node:path"
import {bookingState} from "../app/booking-status.js"
import assert from 'node:assert/strict'
import {Miniflare} from './local-runtime.mjs'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {serveBoard,readState} from '../app/api/board/store.js'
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
   const res=await serveBoard(new Request("https://example.test/api/board",{method:"POST",headers:{"x-wayfolk":"1","Idempotency-Key":key},body:JSON.stringify(body)}),db,{userId},false,userId==="third")
   const result=await res.json()
   if(expected===null)return res.status
   assert.equal(res.status,expected,JSON.stringify([userId,body.op,result.error]))
   return result
 }
 const query={gid:'g',kind:'offer',date,time:'10:00',from:'School',to:'Park'}
 const post={op:"post",activeId:"g",kind:"offer",start:"School",end:"Park",durationMinutes:60,point:"Gate",limit:0,vehicle:"Car",cost:0,date,time:"10:00"}
 const [offer]=(await call("owner",post)).rides
 const lookup=async(user,q=query)=>(await call(user,{op:"read",query:q})).rides.filter(r=>!r.mine&&!r.joined)
 for(const patch of [{vehicle:"Bike"},{from:"Park",to:"School"},{time:"11:00"},{gid:"h"}])
   assert.equal((await lookup("first",{...query,...patch})).length,0)
 assert.equal((await lookup("outsider")).length,0)
 const join={op:"join",id:offer.id,activeId:"g",revision:0,from:query.from,to:query.to,query}
 const key=crypto.randomUUID()
 await call("first",join,200,key) // response lost
 const [one]=(await call("first",join,200,key)).rides
 await call("first",join,400)
 const [two]=(await call("second",join)).rides
 const approve=r=>({op:"approve",id:r.id,revision:r.revision})
 const results=await Promise.all([one,two].map(r=>call("owner",approve(r),null)))
 assert.equal(results.filter(x=>x===200).length,1)
 assert.ok(results.every(x=>[200,400,409].includes(x)))
 const i=results.indexOf(200), winner=["first","second"][i], loser=i?"first":"second"
 const id=[one,two][i].id
 await call("owner",approve([one,two][1-i]),400)
 assert.equal((await lookup(loser)).length,0)
 assert.equal((await call(loser)).rides.length,0)
 const read=async user=>(await call(user)).rides.find(r=>r.id===id)
 const check=async(label,used)=>{
   const {state}=await readState(db)
   const parent=state.rides.find(x=>x.id===offer.id)
   const booking=state.rides.find(x=>x.id===id)
   assert.equal(parent.occupied?.length??0,used)
   const views=[]
   for(const name of ["owner",winner]){
     const board=await call(name)
     const r=board.rides.find(x=>x.id===id)
     const events=(board.me.activity||[]).filter(x=>x.bookingId===id)
     assert.equal(events.filter(x=>x.message==="Your ride is confirmed").length,name===winner?1:0)
     assert.equal(r?.revision,booking?.revision)
     const status=r?bookingState(r,now).status:"Closed"
     assert.equal(status,label)
     views.push([status,events.length])
   }
   console.log("Lifecycle",JSON.stringify({views,used,revision:booking?.revision}))
 }
 await check("Confirmed",1)
 await call(winner,{...post,time:"10:15"},400)
 const step=async(user,op,expected=200,extra={})=>call(user,{op,id,revision:(await read(user)).revision,...extra},expected)
 await step("owner","finish",400)
 await step("owner","arrive")
 await check("At pickup",1)
 const pickupCode=(await read("owner")).pickupCode
 assert.equal((await read(winner)).pickupCode,undefined)
 await step(winner,"board",200,{pickupCode:pickupCode==="000000"?"000001":"000000"})
 await check("At pickup",1)
 await step(winner,"board",200,{pickupCode})
 await check("In progress",1)
 await mf.dispose()
 mf=boot()
 db=await mf.getD1Database("DB")
 await check("In progress",1)
 assert.equal((await read("owner")).pickupCode,undefined)
 await step("owner","cancel",400)
 await step(winner,"finish",400)
 const finish={op:"finish",id,revision:(await read("owner")).revision}, receipt=crypto.randomUUID()
 now=start+3600000
 await call("owner",finish,200,receipt)
 await call("owner",finish,200,receipt)
 await call("owner",finish,400)
 await check("Completed",1)
 await call(winner,{op:"rateTrip",id,score:4})
 await call(winner,{op:"rateTrip",id,score:5},400)
 const [ticket]=(await call(winner,{op:"reportRide",id,category:"Incorrect trip completion"})).incidents
 const review={op:"reviewIncident",fid:ticket.id}
 await call("third",{...review,action:"claim",revision:0})
 await call("third",{...review,action:"resolve",revision:1,outcome:"Action taken"})
 assert.equal((await call(winner)).incidents[0].status,"Resolved")
 assert.deepEqual((await call("owner")).incidents,[])
 await check("Completed",1)
 // Replay the same handoff with opposite posting roles and independent schedules.
 for(const [index,scenario] of ["driver cancels","missing passenger","missing driver","driver withdraws","expired","declined"].entries()){
   const dayStart=start+(index+1)*86400000
   now=dayStart-1200000
   const kind=index===3?"request":"offer", date=day()
   const q={...query,kind,date}
   const listing=(await call("owner",{...post,kind,date})).rides.find(x=>x.date===date)
   const action={...join,query:q,id:listing.id}
   const child=(await call("first",action)).rides.find(x=>x.date===date)
   const id=child.id,driver=kind==="offer"?"owner":"first"
   const doStep=(user,op,revision,status=200)=>call(user,{op,id,revision},status)
   if(scenario==="expired"){
     now+=960000
     await doStep("owner","approve",1,400)
     await call("first",{op:"read"})
     await call("first",{op:"profile",adult:true,name:"Private first"})
   }else if(scenario==="declined"){
     await doStep("owner","leave",1)
   }else{
     await doStep("owner","approve",1)
     now=dayStart+60000
     if(index!==2)await doStep(driver,"arrive",2)
     if(index===0||index===3){
       await doStep(driver,index===0?"cancel":"leave",3)
       await doStep(index===0?"first":"owner","board",3,400)
     }else{
       const actor=index===1?driver:"first",rev=index===1?3:2
       await doStep(actor,"noShow",rev,400)
       now+=300000
       await doStep(actor,"noShow",rev)
       await doStep(actor,"noShow",rev,400)
       await call("first",{op:"rateTrip",id,score:4},400)
     }
   }
   const {state}=await readState(db)
   const used=state.rides.find(x=>x.id===listing.id).occupied?.length??0
   assert.equal(used,0)
   const views=[]
   for(const participant of ["owner","first"]){
     const board=await call(participant)
     const ride=board.rides.find(x=>x.id===id)
     const status=ride?bookingState(ride,now).status:"Closed"
     assert.equal(status,[1,2].includes(index)?"Pickup missed":"Closed")
     const events=board.me.activity.filter(x=>x.bookingId===id)
     if(index===0||index===3)assert.match(events[0].message,/cancelled/)
     if(index===4)assert.match(events[0].message,/expired/)
     if(index===5)assert.match(events[0].message,/declined/)
     if(status==="Closed"){
       const outcome=["Driver cancelled",null,null,"Driver cancelled","Expired before approval","Declined"][index]
       const saved={id,date,time:query.time,outcome}
       assert.deepEqual(board.me.closedBookings.find(x=>x.id===id),saved)
       await call(participant,{op:"clearActivity",ids:events.map(x=>x.id)})
       assert.deepEqual((await call(participant)).me.closedBookings.find(x=>x.id===id),saved)
     }
     views.push([status,events.length])
   }
   assert.equal((await lookup("second",q)).length,index>=4?1:0)
   console.log("Lifecycle",JSON.stringify({scenario,views,used}))
   if(index===1){
     const replacement=(await call("second",{...post,date,time:"10:20"})).rides.find(x=>x.date===date)
     const query={...q,time:"10:20"}
     assert.ok((await lookup("first",query)).some(x=>x.id===replacement.id))
     assert.equal((await call("first")).rides.filter(x=>x.parentRide===replacement.id).length,0)
     const retry=(await call("first",{...action,query,id:replacement.id})).rides.find(x=>x.status==="Pending")
     assert.ok(retry)
     await call("second",approve(retry))
     assert.equal((await call("first")).rides.find(x=>x.id===retry.id).status,"Confirmed")
   }
 }
} finally {
 await mf.dispose()
 rmSync(store,{recursive:true,force:true})
}
