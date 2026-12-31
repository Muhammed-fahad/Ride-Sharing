import {withBackground} from "../app/api/background.js"
import {testPush,pushConfig,subscription,flushPush} from "../app/api/board/push.js"
import assert from 'node:assert/strict'
import {Miniflare} from './local-runtime.mjs'
import {readFileSync,readdirSync} from 'node:fs'
import {serveBoard,alertIds,readView,allowSearch} from '../app/api/board/store.js'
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
 s.trust=Object.keys(s.users).map(user=>({id:"car-"+user,kind:"driver",user,vehicle:"Car",status:"Approved",revision:1,expires:Date.now()+320*86400000}))
 sync(s)
 await db.prepare('INSERT INTO board VALUES(1,?,1)').bind(JSON.stringify(s)).run()
 const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"])
 const cfg=pushConfig({WAYFOLK_PUSH_JWK:JSON.stringify(await crypto.subtle.exportKey("jwk",pair.privateKey)),WAYFOLK_PUSH_CONTACT:"mailto:ops@example.invalid"})
 const sent=[]
 const endpoint="https://web.push.apple.com/"+"z".repeat(24)
 cfg.transport=async(url,options)=>{sent.push({url,options});return new Response(null,{status:201})}
 const now=Date.now()
 assert.equal((await subscription(db,"owner",{op:"pushOn",endpoint})).enabled,false)
 await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind("owner",now+3600000).run()
 assert.ok((await subscription(db,"owner",{op:"pushOn",endpoint})).enabled)
 const webConfig=pushConfig({WAYFOLK_PUSH_JWK:JSON.stringify(cfg.key),WAYFOLK_PUSH_CONTACT:"https://example.org/contact"})
 const probes=[]
 webConfig.transport=async(url,options)=>{probes.push(options);return new Response(null,{status:201})}
 assert.equal((await testPush(db,"first",endpoint,webConfig,now)).state,"expired")
 assert.equal((await testPush(db,"owner",endpoint+"x",webConfig,now)).state,"expired")
 assert.equal((await testPush(db,"owner",endpoint,webConfig,now+3600000)).state,"expired")
 const checks=await Promise.all([1,2].map(()=>testPush(db,"owner",endpoint,webConfig,now)))
 assert.deepEqual(checks.map(r=>r.state).sort(),["accepted","wait"])
 assert.equal(probes.length,1)
 assert.equal(probes[0].headers.Urgency,"high")
 assert.equal(probes[0].headers.Topic,"wayfolk-test")
 assert.equal(probes[0].body.byteLength,0)
 const probeTasks=[]
 const schedule=async task=>{probeTasks.push(task)}
 const pause=async ms=>assert.equal(ms,15000)
 const delayed={...webConfig,transport:async()=>{delivered++;return new Response(null,{status:201})}}
 let delivered=0
 for(const [index,cancel] of [false,true].entries()){
   const start=now+(index+1)*61000
   const result=await testPush(db,"owner",endpoint,delayed,start,schedule,pause,()=>start+15000)
   assert.equal(result.state,"scheduled")
   assert.equal(delivered,index)
   const status=async at=>(await subscription(db,"owner",{op:"pushStatus",endpoint},at)).test
   assert.deepEqual(await status(start),{state:"queued",started:start})
   assert.equal((await status(start+61000)).state,"unknown")
   if(cancel)await subscription(db,"owner",{op:"pushOff"})
   await probeTasks.shift()()
   assert.equal(delivered,1)
   assert.deepEqual(await status(start+16000),cancel?undefined:{state:"accepted",started:start})
   assert.equal(await status(start+600001),undefined)
 }
 await subscription(db,"owner",{op:"pushOn",endpoint})
 const failedAt=now+183000
 await testPush(db,"owner",endpoint,{...webConfig,transport:async()=>new Response(null,{status:503})},failedAt,schedule,pause,()=>failedAt+15000)
 await probeTasks.shift()()
 assert.deepEqual((await subscription(db,"owner",{op:"pushStatus",endpoint},failedAt+20000)).test,{state:"failed",started:failedAt})
 const prefs={op:"pushPreferences",endpoint,categories:15,quietStart:1320,quietEnd:420}
 assert.equal(await subscription(db,"owner",{...prefs,categories:16}),null)
 assert.equal((await subscription(db,"first",prefs)).enabled,false)
 assert.equal((await subscription(db,"owner",prefs)).quietEnd,420)
 const midnight=Date.parse("2026-01-01T00:00:00+05:30")
 const probe=async at=>{
   await db.prepare("UPDATE trip_push SET pending=?,retry=0 WHERE account='owner'").bind(at).run()
   await flushPush(db,webConfig,at)
 }
 await probe(midnight)
 await probe(midnight-7200000)
 assert.equal(probes.length,1)
 await probe(midnight+420*60000)
 assert.equal(probes.length,2)
 await subscription(db,"owner",{...prefs,quietStart:0,quietEnd:0})
 async function call(userId,a,status=200,key){
   const req=new Request('https://example.test/api/board',{method:'POST',
     headers:{'x-wayfolk':'1',...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(a)})
   const res=await serveBoard(req,db,{userId},false,false,undefined,cfg)
   const answer=await res.json()
   assert.equal(res.status,status,JSON.stringify([a.op,answer.error]))
   assert.match(res.headers.get('cache-control'),/no-store/)
   return a.op==="contactCode"||a.op==="read"&&a.safetyView?answer.trust:answer.rides
 }
 const date=day(1),post={op:'post',activeId:'g',kind:'offer',start:'School',via:'Market',end:'Park',
   viaMinutes:25,detourMinutes:5,durationMinutes:60,point:'Secret gate',limit:0,vehicle:'Car',cost:20,
   date,time:'10:00',pins:[[11,12],[12,13],[13,14]]}
 const [listing]=await call('owner',post)
 for(const limit of [1,2,3,4,5])await call('owner',{...post,limit,start:'Another'},400)
 await call('owner',{...post,activeId:'h'},400)
 const q={gid:'g',kind:'offer',date,time:'10:00',from:'School',to:'Market'}
 const read=(u,query)=>call(u,{op:'read',query})
 for(const query of [undefined,{},...['h','i','j','k'].map(gid=>({...q,gid})),
    {...q,time:'10:31'},{...q,from:''},{...q,to:'Mar'},{...q,time:''},{...q,kind:'request'},{...q,date:day(2)}])
   assert.deepEqual(await read('first',query),[])
 assert.deepEqual(await read('outsider',q),[])
 const near={gid:"g",kind:"request",mode:"nearby",area:[12,13],radius:2,fixAt:Date.now(),vehicle:"Car"}
 assert.deepEqual(await read("outsider",near),[])
 const hidden=r=>assert.doesNotMatch(JSON.stringify(r),/Private |Secret gate|pins|Park|owner|guest|peer/)
 const [match]=await read('first',{...q,time:'10:30'})
 assert.equal(match.id,listing.id)
 hidden(match)
 const join={op:'join',activeId:'g',id:match.id,revision:0,from:q.from,to:q.to,query:q}
 await call('outsider',join,400)
 await call('first',{...join,query:undefined},400)
 await call('first',{...join,activeId:'h'},400)
 const token=crypto.randomUUID()
 const tasks=[]
 const gate=Promise.withResolvers()
 const transport=cfg.transport
 cfg.transport=async(...args)=>{await gate.promise;return transport(...args)}
 const [response]=await withBackground({waitUntil:task=>tasks.push(task)},()=>call('first',join,200,token))
 assert.equal(tasks.length,1)
 assert.equal(sent.length,0)
 assert.ok(await db.prepare("SELECT pending FROM trip_push WHERE account='owner'").first("pending"))
 gate.resolve()
 await Promise.all(tasks)
 cfg.transport=transport
 assert.equal(await alertIds(db,"owner"),null)
 assert.equal(await alertIds(db,"first"),null)
 const poll=async userId=>(await serveBoard(new Request("https://example.test/api/board",{
   method:"POST",headers:{"x-wayfolk":"1"},body:JSON.stringify({op:"read",activityOnly:true})}),db,{userId},false)).json()
 for(const account of ["owner","first","outsider"]){
   const expected=(await readView(db,account,false,false)).me.activity||[]
   assert.deepEqual(await poll(account),{events:expected.map(x=>x.id)})
 }
 hidden(response)
 hidden(await call('first',join,200,token))
 assert.equal(sent.length,1)
 assert.equal(sent[0].url,endpoint)
 assert.equal(sent[0].options.body.byteLength,0)
 assert.equal(sent[0].options.redirect,"error")
 const [header,payload,sig]=sent[0].options.headers.Authorization.split(",")[0].slice(8).split(".")
 assert.equal(JSON.parse(Buffer.from(payload,"base64url")).aud,"https://web.push.apple.com")
 assert.ok(await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pair.publicKey,Buffer.from(sig,"base64url"),Buffer.from(header+"."+payload)))
 await db.prepare("UPDATE trip_push SET pending=?").bind(now).run()
 await flushPush(db,cfg,now,async()=>new Response(null,{status:503}))
 await flushPush(db,cfg,now+1000)
 assert.equal(sent.length,1)
 await flushPush(db,cfg,now+60001,async()=>{
   await db.prepare("UPDATE trip_push SET pending=?,retry=0").bind(now+60002).run()
   return new Response(null,{status:410})
 })
 assert.equal(await db.prepare("SELECT pending FROM trip_push WHERE account='owner'").first("pending"),now+60002)
 await flushPush(db,cfg,now+60003,async()=>new Response(null,{status:410}))
 assert.equal((await subscription(db,"owner",{op:"pushStatus",endpoint})).enabled,false)
 console.log("Push opt-in, signed empty delivery, replay suppression, retry and invalidation passed")
 await call('first',join,400)
 assert.equal((await read('second',q)).length,1)
 await call('second',join)
 const next={...q,from:'Market',to:'Park',time:'10:25'}
 const [later]=await call('third',{...join,from:next.from,to:next.to,query:next})
 const owner=await read('owner')
 assert.equal(owner.filter(r=>r.status==='Pending').length,3)
 assert.doesNotMatch(JSON.stringify(owner),/Private (first|second|third)/)
 const approve=r=>call('owner',{op:'approve',id:r.id,revision:r.revision})
 await approve(response)
 const [confirmed]=await read('first')
 assert.equal(confirmed.p.name,'Private owner')
 assert.equal(confirmed.point,'Secret gate')
 assert.equal(confirmed.pins.length,2)
 assert.equal(confirmed.end,'Market')
 assert.deepEqual(await read('second',q),[])
 assert.equal((await read('second',next)).length,1)
 await approve(later)
 assert.deepEqual(await read('second',next),[])
 const [last]=await read('third')
 assert.equal(last.point,'Market')
 assert.doesNotMatch(JSON.stringify(last),/Secret gate|School|Private first/)
 await call('third',{op:'leave',id:last.id,revision:last.revision})
 assert.equal((await read('second',next)).length,1)
 assert.deepEqual(await read('second',q),[])
 const [available]=await read('second',next)
 const [pending]=await call('second',{...join,from:next.from,to:next.to,revision:available.revision,query:next})
 await db.prepare("UPDATE community_records SET payload=json_set(payload,'$.pendingUntil',1) WHERE id=?")
   .bind('rides/'+pending.id).run()
 const [reopened]=await read('second',next)
 assert.equal(reopened.id,listing.id)
 assert.doesNotMatch(JSON.stringify(reopened),/Secret gate|Private |pins|School/)
 await call('owner',{op:'approve',id:pending.id,revision:pending.revision},400)
 await call('first',{op:'resign',lid:'firstg'})
 assert.deepEqual(await read('first',q),[])
 assert.equal((await read('second',q)).length,1)
 const [newMatch]=await read('second',q)
 await call('second',{...join,revision:newMatch.revision})
 await call('owner',{op:'cancel',id:listing.id,revision:newMatch.revision})
 assert.deepEqual(await read('second',q),[])
 const weekly={...post,date:day(10),weeks:3,activeId:'k'}
 const receipt=crypto.randomUUID()
 for(let i=0;i<2;i++){
   const posted=await call('outsider',weekly,200,receipt)
   assert.deepEqual(posted.map(r=>r.date).sort(),[10,17,24].map(n=>day(n)))
 }
 await call('outsider',{...weekly,date:day(3),weeks:2},400)
 assert.equal((await read('outsider')).length,3)
 console.log('Weekly D1 publish, retry and conflict rollback passed')
 // Two competing parties each need two of three seats. Only one approval can commit.
 const groupPost={...post,activeId:"h",capacity:3,date:day(6)}
 const [pool]=(await call("owner",groupPost)).filter(r=>r.capacity===3)
 const groupQuery={...q,gid:"h",date:groupPost.date}
 const party={...join,activeId:"h",id:pool.id,query:groupQuery,seats:2}
 const pendingParties=[]
 for(const user of ["second","third"]){
   const rides=await call(user,party)
   pendingParties.push(rides.find(r=>r.status==="Pending"&&r.seats===2))
 }
 const responses=await Promise.all(pendingParties.map(r=>serveBoard(new Request("https://example.test/api/board",{
   method:"POST",headers:{"x-wayfolk":"1"},body:JSON.stringify({op:"approve",id:r.id,revision:r.revision})}),db,{userId:"owner"},false)))
 assert.equal(responses.filter(res=>res.ok).length,1)
 assert.ok(responses.some(res=>[400,409].includes(res.status)))
 const findPool=async()=> (await read("outsider",groupQuery)).find(r=>r.id===pool.id)
 const remaining=await findPool()
 assert.equal(remaining.available,1)
 await call("outsider",{...party,revision:remaining.revision},400)
 const [winner]=(await read("owner")).filter(r=>r.parentRide===pool.id&&r.status==="Confirmed")
 const contact=await call("outsider",{op:"contactCode"})
 await call("owner",{op:"shareTrip",id:winner.id,code:contact.contactCode.code})
 const following=async()=> (await call("outsider",{op:"read",safetyView:true})).following
 assert.equal((await following())[0].start,winner.start)
 assert.doesNotMatch(JSON.stringify(await following()),/owner|guest|Secret|pins|Private|pickupCode/)
 assert.equal((await call("first",{op:"read",safetyView:true})).following.length,0)
 await call("owner",{op:"cancel",id:winner.id,revision:winner.revision})
 assert.deepEqual(await following(),[])
 assert.equal((await findPool()).available,3)
 const alerts=await serveBoard(new Request("https://example.test/api/board",{method:"POST",
   headers:{"x-wayfolk":"1"},body:JSON.stringify({op:"read",activityOnly:true})}),db,{userId:"owner"},false)
 const updates=await alerts.json()
 assert.deepEqual(Object.keys(updates),["events"])
 assert.ok(updates.events.length>0)
 assert.doesNotMatch(JSON.stringify(updates),/Private |School|Market|Secret gate/)
 console.log("Competing parties, cancellation, seat restoration and restricted alert polling passed")
 for(let i=0;i<24;i++)assert.equal(await allowSearch(db,"isolated","settlement"),true)
 assert.equal(await allowSearch(db,"isolated","settlement"),false)
 assert.equal(await allowSearch(db,"isolated","search"),true)
 const roadPost={...post,kind:"request",activeId:"i",via:"",viaMinutes:undefined,detourMinutes:undefined,date:day(4),
   pins:[[12.74,77.7],[11.96,78]],allowRouting:true}
 const [roadRide]=(await call("third",roadPost)).filter(r=>r.allowRouting)
 const roadQuery={mode:"road",gid:"i",kind:"request",date:roadPost.date,time:"10:00",
   vehicle:"Car",cap:5,pins:[[13,77.6],[11.7,78.1]]}
 let routeCalls=0
 async function roadCall(action){
   const res=await serveBoard(new Request("https://example.test/api/board",{method:"POST",
     headers:{"x-wayfolk":"1"},body:JSON.stringify(action)}),db,{userId:"second"},false,false,
     async job=>{routeCalls++;return {seconds:job.points.length===2?10000:10251,legs:[roadQuery.pins]}})
   const result=await res.json()
   assert.equal(res.status,200,result.error)
   return result.rides
 }
 const roadMatch=(await roadCall({op:"read",query:roadQuery})).find(r=>r.id===roadRide.id)
 assert.equal(roadMatch.roadExtra,5)
 assert.doesNotMatch(JSON.stringify(roadMatch),/Private |pins|Secret gate/)
 const roadResponse=await roadCall({op:"join",activeId:"i",query:roadQuery,id:roadRide.id,revision:roadMatch.revision,from:"School",to:"Park"})
 assert.ok(roadResponse.some(r=>r.joined&&r.status==="Pending"&&r.date===roadPost.date))
 assert.equal(routeCalls,4)
 console.log("D1 road match rechecked before response and protected public pins")
 // Exercise the real HTTP boundary with an independent reviewer, including a fresh scoped GET-equivalent read.
 const reviewAction=async(action,safety=false)=>{
   const res=await serveBoard(new Request("https://example.test/api/board",{method:"POST",
     headers:{"x-wayfolk":"1"},body:JSON.stringify(action)}),db,{userId:"owner"},false,safety)
   const answer=await res.json()
   assert.equal(res.status,200,answer.error)
   return answer.trust.reviews
 }
 const bikePost={...post,activeId:"k",vehicle:"Bike",date:day(8)}
 await call("outsider",bikePost,400)
 await call("outsider",{op:"applyDriver",vehicle:"Bike",attest:true})
 assert.equal((await reviewAction({op:"read",safety:true})).some(x=>!x.mine),false)
 const bike=(await reviewAction({op:"read"},true)).find(x=>x.vehicle==="Bike")
 assert.equal(bike.name,"Private outsider")
 const approval={op:"reviewDriver",ref:bike.id,revision:0,decision:"Approved",identity:true,licence:true,registration:true,insurance:true,authorized:true,plateEnd:"0123",licenceUntil:day(60),registrationUntil:day(60),insuranceUntil:day(60),until:day(30)}
 await call("outsider",{...approval,admin:true,safety:true},400)
 await reviewAction(approval,true)
 const offered=(await call("outsider",bikePost)).find(x=>x.vehicle==="Bike")
 assert.equal(offered.reviewed,true)
 await reviewAction({...approval,decision:"Revoked",revision:1},true)
 assert.equal((await read("outsider")).some(x=>x.id===offered.id),false)
 await call("outsider",{op:"blockMember",id:pool.id,query:groupQuery})
 assert.equal(await findPool(),undefined)
 await call("outsider",{...party,seats:1,revision:remaining.revision+1},400)
 const [block]=(await call("outsider",{op:"read",safetyView:true})).blocks
 await call("outsider",{op:"unblock",ref:block.id})
 assert.equal((await findPool()).available,3)
 await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind("outsider",now+3600000).run()
 await call("outsider",{op:"deleteAccount",confirm:"DELETE"})
 assert.equal(await db.prepare("SELECT account FROM mobile_verification WHERE account='outsider'").first(),null)
 assert.equal(await db.prepare("SELECT id FROM community_records WHERE id='users/outsider' OR json_valid(payload) AND json_extract(payload,'$.user')='outsider'").first(),null)
 console.log("Trusted contact access, cancellation, block, unblock and account erasure passed")
 for(let i=0;i<24;i++)await read('rate-test',q)
 await call('rate-test',{op:'read',query:q},429)
 assert.deepEqual(await read('rate-test'),[])
 console.log('Expiry, revocation, cancellation and per-account search limits passed')
 console.log('Private D1 board passed five-group isolation, redaction, retries, competing requests and seat reuse')
}finally{await mf.dispose()}
