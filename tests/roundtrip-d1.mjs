import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {Miniflare} from './local-runtime.mjs'
import {sync} from '../app/directory.js'
import {serveBoard,readState} from '../app/api/board/store.js'
import {day} from '../app/model.js'
import {bookingState} from '../app/booking-status.js'
const runtime=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
const real=Date.now
try{
 const db=await runtime.getD1Database("DB")
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())
   for(const q of readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(q.trim())await db.prepare(q.trim()).run()
 const names=['driver','rider','outside']
 const state={users:Object.fromEntries(names.map(name=>[name,{name}])),dir:['north','south'].map(id=>({id,co:id,area:'Area',type:'Club',aliases:[],status:'Approved'})),flags:[],rides:[],
 links:names.map(user=>({id:user,gid:user==='outside'?'south':'north',user,status:'Confirmed'})),
 trust:[{id:'d',kind:'driver',user:'driver',vehicle:'Car',plateEnd:'0101',status:'Approved',revision:1,expires:real()+30*86400000}]}
 sync(state)
 await db.prepare('INSERT INTO board VALUES(1,?,0)').bind(JSON.stringify(state)).run()
 async function call(userId,action={op:'read'},key=crypto.randomUUID()){
   const res=await serveBoard(new Request('https://qa.invalid/api/board',{method:'POST',headers:{'x-wayfolk':'1','Idempotency-Key':key},body:JSON.stringify(action)}),db,{userId},false)
   const data=await res.json()
   assert.equal(res.status,200,[action.op,userId,res.status,data.error].join(' '))
   return data.rides
 }
 const date=day(1)
 let now=0
 Date.now=()=>now
 for(const kind of ['offer','request']){
   const offer=kind==='offer',owner=offer?'driver':'rider',guest=offer?'rider':'driver'
   const [from,to,time]=offer?['Lake','Tower','09:00']:['Tower','Lake','17:00']
   now=Date.parse(date+'T'+time+':00+05:30')-600000
   const query={kind,from,to,date,time,gid:'north'}
   const posted=await call(owner,{op:'post',kind,start:from,end:to,time,date,activeId:'north',vehicle:'Car',point:'North gate',durationMinutes:40,limit:0,cost:0})
   const parent=posted.find(x=>x.time===time)
   assert.ok(parent)
   assert.ok(!(await call('outside',{op:'read',query})).some(x=>x.id===parent.id))
   assert.ok((await call(guest,{op:'read',query})).some(x=>x.id===parent.id))
   const join={op:'join',id:parent.id,revision:0,activeId:'north',from,to,query}
   const key=crypto.randomUUID()
   await db.prepare("INSERT OR REPLACE INTO community_records VALUES('receipt/scheduled-maintenance',json_object('slot',17,'until',0)),('receipt/obsolete',json_object('until',1))").run()
   await call(guest,join,key)
   assert.equal(await db.prepare("SELECT count(*) n FROM community_records WHERE id='receipt/obsolete'").first("n"),0)
   assert.equal(await db.prepare("SELECT json_extract(payload,'$.slot') n FROM community_records WHERE id='receipt/scheduled-maintenance'").first("n"),17)
   await new Promise(resolve=>setTimeout(resolve,1200))
   const repeated=await call(guest,join,key)
   const pending=repeated.filter(x=>x.time===time)
   assert.equal(pending.length,1)
   const id=pending[0].id
   const read=async u=>(await call(u)).find(r=>r.id===id)
   const step=async(u,op,extra={})=>call(u,{op,id,revision:(await read(u)).revision,...extra})
   await step(owner,'approve')
   await step('driver','arrive')
   assert.equal((await read('rider')).pickupCode,undefined)
   const pickupCode=(await read('driver')).pickupCode
   assert.match(pickupCode,/^[0-9]{6}$/)
   await step('rider','board',{pickupCode})
   now+=3600000
   await step('driver','finish')
   for(const actor of ['rider','driver'])assert.equal(bookingState(await read(actor),now).status,'Completed')
   assert.equal(await read('outside'),undefined)
   assert.equal((await readState(db)).state.rides.filter(x=>x.parentRide===parent.id).length,1)
   console.log(kind,'completed, histories agree, outside account excluded, delayed replay retained one booking')
 }
}finally{Date.now=real;await runtime.dispose()}
