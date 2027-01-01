import {pollNearby,pairNearby} from "../app/api/tracker/nearby.js"
import vm from "node:vm"
import {recoverMatches,routeAlert,notifyRoutes,postMatches} from "../app/api/board/route-alerts.js"
import {soon} from "../app/schedule.js"
import {withBackground} from "../app/api/background.js"
import {pushConfig,subscription,flushPush} from "../app/api/board/push.js"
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
 const crowd=Array.from({length:26},(_,i)=>"watch"+i)
 for(const id of ['g' ,'h','i','j','k']){
   s.dir.push({id,co:'Club '+id,type:'Club',area:'Same area',aliases:[],status:'Approved'})
   for(const user of ['owner','first','second','third','outsider',...crowd]){
     s.users[user]={name:'Private '+user}
     if(user==='outsider'&&id==='g')continue
     s.links.push({id:user+id,user,gid:id,status:'Confirmed'})
   }
 }
 s.trust=Object.keys(s.users).map(user=>({id:"car-"+user,kind:"driver",user,vehicle:"Car",status:"Approved",revision:1,expires:Date.now()+320*86400000}))
 s.trust.push({id:"bike-first",kind:"driver",user:"first",vehicle:"Bike",status:"Approved",revision:1,expires:Date.now()+320*86400000})
 s.trust.push({id:"block",kind:"block",user:"second",target:"watch0"})
 sync(s)
 await db.prepare('INSERT INTO board VALUES(1,?,1)').bind(JSON.stringify(s)).run()
 const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"])
 const cfg=pushConfig({WAYFOLK_PUSH_JWK:JSON.stringify(await crypto.subtle.exportKey("jwk",pair.privateKey)),WAYFOLK_PUSH_CONTACT:"mailto:ops@example.invalid"})
 // Execute the real service worker without a page or a network provider.
 const displayed=[],handlers={}
 vm.runInNewContext(readFileSync("public/trip-worker.js","utf8"),{self:{
   addEventListener:(name,fn)=>handlers[name]=fn,
   registration:{showNotification:async(title,opts)=>displayed.push([title,opts.body])}
 }})
 const sent=[]
 const endpoint="https://web.push.apple.com/"+"z".repeat(24)
 cfg.transport=async(url,options)=>{
   assert.equal(options.body.byteLength,0)
   sent.push({url,options})
   let task
   handlers.push({waitUntil:p=>task=p})
   await task
   return new Response(null,{status:201})
 }
 const now=Date.now()
 assert.equal((await subscription(db,"owner",{op:"pushOn",endpoint})).enabled,false)
 await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind("owner",now+3600000).run()
 assert.ok((await subscription(db,"owner",{op:"pushOn",endpoint})).enabled)
 async function call(userId,a,status=200,key){
   const req=new Request('https://example.test/api/board',{method:'POST',
     headers:{'x-wayfolk':'1',...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(a)})
   const res=await serveBoard(req,db,{userId},false,false,undefined,cfg)
   const answer=await res.json()
   assert.equal(res.status,status,JSON.stringify([a.op,answer.error]))
   assert.match(res.headers.get('cache-control'),/no-store/)
   return a.op==="contactCode"||a.op==="read"&&a.safetyView?answer.trust:answer.rides
 }
 const query={...soon(now,25),from:"School",to:"Market",gid:"g",kind:"offer"}
 const on={op:"routeOn",query},status={op:"routeStatus"}
 const post={op:"post",activeId:"g",kind:"offer",start:"School",end:"Market",durationMinutes:30,
   point:"Secret gate",limit:0,vehicle:"Car",cost:20,date:query.date,time:query.time}
 assert.equal(await routeAlert(db,"outsider",on),null)
 assert.equal(await routeAlert(db,"owner",{...on,query:{...query,gid:"unknown"}}),null)
 assert.ok((await routeAlert(db,"owner",on)).active)
 assert.doesNotMatch(JSON.stringify(await db.prepare("SELECT * FROM route_watch").first()),/School|Market|Secret gate/)
 await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind("third",now+3600000).run()
 assert.ok((await routeAlert(db,"third",on)).active)
 await db.batch(crowd.flatMap((user,i)=>[
   db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind(user,i===1?now-1000:now+3600000),
   db.prepare("INSERT INTO route_watch(account,watch_route,watch_at,expires) SELECT ?,watch_route,watch_at,expires FROM route_watch WHERE account='owner'").bind(user)
 ]))
 await call("first",{...post,start:"Other"})
 assert.equal(sent.length,0)
 // Simulate losing the delivery batch after a successful post. A partial
 // watch claim would prevent a retry from notifying the waiting passenger.
 await db.prepare(`CREATE TRIGGER interrupt_match BEFORE DELETE ON community_records
   WHEN OLD.id GLOB 'receipt/match-*' BEGIN SELECT RAISE(ABORT,'interrupted'); END`).run()
 await call("second",post)
 const jobs=()=>db.prepare("SELECT id,payload FROM community_records WHERE id GLOB 'receipt/match-*'").all()
 const pending=(await jobs()).results
 assert.equal(pending.length,1)
 assert.deepEqual(Object.keys(JSON.parse(pending[0].payload)),["until"])
 assert.equal(sent.length,0)
 assert.equal((await db.prepare("SELECT count(*) AS n FROM route_watch WHERE watch_hit IS NOT NULL").first()).n,0)
 assert.equal((await db.prepare("SELECT count(*) AS n FROM trip_push WHERE pending>0").first()).n,0)
 await db.prepare("DROP TRIGGER interrupt_match").run()
 const started=performance.now()
 const counts=await Promise.all([recoverMatches(db,cfg),notifyRoutes(db,null,cfg)])
 assert.equal(await recoverMatches(db,cfg),0)
 assert.equal(counts[0]+counts[1],1)
 assert.equal((await jobs()).results.length,0)
 console.log("Concurrent match recovery ms",Math.round(performance.now()-started))
 assert.equal(sent.length,1)
 const hits=await db.prepare("SELECT account FROM route_watch WHERE watch_hit IS NOT NULL AND account GLOB 'watch*'").all()
 assert.deepEqual(hits.results.map(r=>r.account).sort(),crowd.slice(2).sort())
 assert.ok((await routeAlert(db,"watch25",status)).match)
 assert.equal(sent[0].options.body.byteLength,0)
 assert.ok((await routeAlert(db,"third",status)).match)
 assert.equal((await routeAlert(db,"third",status,now+3600001)).active,false)
 const result=await routeAlert(db,"owner",status)
 assert.deepEqual(result.match,{gid:"g",start:"School",end:"Market",date:query.date,time:query.time})
 const rows=(await db.prepare("SELECT payload FROM community_records WHERE id GLOB 'rides/*'").all()).results
 await notifyRoutes(db,rows.map(r=>JSON.parse(r.payload)),cfg)
 assert.equal(sent.length,1)
 const slot=soon(now,80)
 const legQuery={...query,...slot,from:"Library",to:"Station"}
 assert.ok((await routeAlert(db,"third",{op:"routeOn",query:legQuery})).active)
 assert.ok((await routeAlert(db,"watch2",{op:"routeOn",query:{...legQuery,...soon(now,35)}})).active)
 assert.ok((await routeAlert(db,"watch3",{op:"routeOn",query:{...legQuery,from:"Station",to:"Library"}})).active)
 await call("second",{...post,start:"Private origin",end:"Private destination",via:"Library",via2:"Station",
   durationMinutes:90,viaMinutes:55,via2Minutes:70,detourMinutes:4})
 const legMatch=await routeAlert(db,"third",status)
 assert.deepEqual(legMatch.match,{gid:"g",start:"Library",end:"Station",...slot})
 assert.ok((await routeAlert(db,"watch2",status)).active)
 assert.ok((await routeAlert(db,"watch3",status)).active)

 const membership=await db.prepare("SELECT payload FROM community_records WHERE id='links/ownerg'").first("payload")
 await db.prepare("DELETE FROM community_records WHERE id='links/ownerg'").run()
 assert.equal((await routeAlert(db,"owner",status)).match,undefined)
 await db.prepare("INSERT INTO community_records(id,payload) VALUES('links/ownerg',?)").bind(membership).run()
 await routeAlert(db,"owner",{op:"routeOff"})
 assert.deepEqual(await routeAlert(db,"owner",status),{active:false})
 const slot2=soon(now,20)
 const offer={...post,...slot2,start:"North station",end:"University"}
 const request={...offer,kind:"request",vehicle:"Either",allowNearby:true,pins:[[12.971,77.594],[12.99,77.6]]}
 await call("owner",offer)
 const before=sent.length
 const rq={...query,...slot2,kind:"request",from:offer.start,to:offer.end}
 assert.ok((await routeAlert(db,"owner",{op:"routeOn",query:rq})).active)
 await call("first",{...request,vehicle:"Bike",activeId:"h"})
 await call("first",{...request,start:request.end,end:request.start})
 assert.equal(sent.length,before)
 await call("second",request,200,"8c67efb9-0c25-40eb-ae91-e5c350d858ba")
 await call("second",request,200,"8c67efb9-0c25-40eb-ae91-e5c350d858ba")
 {
   const t=Date.now()
   const env={DB:db,WAYFOLK_PHONE_TRACKING:"enabled",WAYFOLK_PASSIVE_PHONE:"enabled"}
   await db.prepare("INSERT OR REPLACE INTO trip_cleanup VALUES(1,?)").bind(t).run()
   const opts={op:"nearbyPair",gid:"g",vehicle:"Car",radius:1}
   assert.equal(await pairNearby(db,"outsider",opts,t),null)
   const {code}=await pairNearby(db,"owner",opts,t)
   const claim=()=>pollNearby(env,{op:"nearbyClaim",code},t)
   const winners=(await Promise.all([claim(),claim()])).filter(Boolean)
   assert.equal(winners.length,1)
   const {token}=winners[0]
   const fix=(ms,point=[12.97,77.59])=>pollNearby(env,{op:"nearbyFix",point,token,sampled:t+ms,accuracy:12},t+ms)
   assert.deepEqual(await fix(0),{expires:t+45000,alert:true})
   assert.equal(await fix(0),null)
   assert.equal((await fix(12000)).alert,false)
   assert.equal((await fix(24000,[13,78])).alert,false)
   const stored=await db.prepare("SELECT payload FROM community_records WHERE id GLOB 'receipt/nearby-*'").first("payload")
   assert(!stored.includes(token)&&!stored.includes(code)&&!stored.includes("12.97"))
   await pairNearby(db,"owner",{op:"nearbyOff"},t+25000)
   assert.equal(await fix(36000),null)
   console.log("Nearby paired alert, deduplication, distance, single claim and withdrawal passed")
 }
 assert.equal(sent.length,before+1,"posted offer and explicit watch give one push")
 assert.deepEqual((await routeAlert(db,"owner",status)).match,{kind:"request",gid:"g",start:offer.start,end:offer.end,...slot2})
 const notices=await postMatches(db,"owner")
 assert.equal(notices.matches.length,1)
 assert.equal(notices.matches[0].kind,"request")
 assert.doesNotMatch(JSON.stringify(notices),/Secret gate|Private |owner|point|pins/)
 assert.equal((await postMatches(db,"second")).matches[0].kind,"offer")
 assert.deepEqual((await postMatches(db,"outsider")).matches,[])
 assert.equal(sent.at(-1).options.body.byteLength,0)
 await routeAlert(db,"owner",{op:"routeOff"})
 const android="https://fcm.googleapis.com/wp/"+"a".repeat(32)
 assert.ok((await subscription(db,"owner",{op:"pushOn",endpoint:android})).enabled)
 const reverse={...offer,start:"Library West",end:"Central gate"}
 await call("owner",{...reverse,kind:"request"})
 await call("first",{...reverse,vehicle:"Bike"})
 assert.equal(sent.length,before+1,"wrong vehicle ignored")
 await call("third",reverse)
 assert.equal(sent.length,before+2,"driver offer alerts passenger without a saved search")
 assert.deepEqual(sent.slice(before).map(s=>s.url),[endpoint,android])
 assert.deepEqual(displayed.slice(before),Array(2).fill(["Wayfolk","Open My rides to see an update."]))
 assert.equal((await postMatches(db,"owner")).matches.filter(m=>m.kind==="offer").length,1)
 // A provider outage after job acknowledgement leaves a pending device
 // notification. A later foreground refresh must respect the retry lease.
 const retryAt=Date.now()+90000
 await db.prepare("UPDATE trip_push SET pending=?,retry=? WHERE account='owner'").bind(retryAt-60000,retryAt).run()
 await recoverMatches(db,cfg,retryAt-1)
 assert.equal(sent.length,before+2)
 await Promise.all([recoverMatches(db,cfg,retryAt),recoverMatches(db,cfg,retryAt)])
 assert.equal(sent.length,before+3)
 assert.equal(await db.prepare("SELECT pending FROM trip_push WHERE account='owner'").first("pending"),0)
 await db.prepare("UPDATE trip_push SET categories=13 WHERE account='owner'").run()
 await call("owner",{...offer,start:"Muted"})
 await call("second",{...request,start:"Muted"})
 assert.equal(sent.length,before+3,"muted route push suppressed")
 assert.ok((await postMatches(db,"owner")).matches.some(m=>m.start==="Muted"))
 await db.prepare("DELETE FROM community_records WHERE id='links/ownerg'").run()
 assert.deepEqual((await postMatches(db,"owner")).matches,[])
 assert.equal((await routeAlert(db,"owner",status)).match,undefined)
 // Lose a snapshot race between job selection and acknowledgement. A fresh
 // read must settle the job without waiting for an unrelated request.
 await db.prepare("INSERT INTO community_records VALUES('receipt/match-orphan',json_object('until',?))").bind(Date.now()+60000).run()
 let reads=0
 const raced={prepare(sql){
   const statement=db.prepare(sql)
   if(!sql.includes("h.payload AS head"))return statement
   return {bind(...args){return {async all(){
     const result=await statement.bind(...args).all()
     if(++reads===1)result.results[0].head="stale"
     return result
   }}}}
 }}
 await notifyRoutes(raced,null,null)
 assert.equal(reads,2)
 assert.equal((await jobs()).results.length,0)
 // Drain more than one six-device page. Competing workers must not duplicate.
 const tick=Date.now()+100000
 const devices=crowd.slice(2,18)
 for(const user of devices)await subscription(db,user,{op:"pushOn",endpoint:android+user})
 await db.prepare("UPDATE trip_push SET pending=?,retry=0 WHERE account GLOB 'watch*'").bind(tick).run()
 const deliveries=[]
 const record=async url=>{deliveries.push(url);return new Response(null,{status:201})}
 await flushPush(db,cfg,tick,record)
 assert.equal(deliveries.length,devices.length)
 assert.equal(new Set(deliveries).size,devices.length)
 const queue=()=>db.prepare("UPDATE trip_push SET pending=?,retry=0 WHERE account='owner'").bind(tick).run()
 const pendingAt=()=>db.prepare("SELECT pending FROM trip_push WHERE account='owner'").first("pending")
 await queue()
 let clock=tick,attempts=0
 const timer={clock:()=>clock,pause:async ms=>{clock+=ms}}
 const transient=async()=>new Response(null,{status:++attempts===1?503:201})
 await Promise.all([1,2].map(()=>flushPush(db,cfg,tick,transient,timer)))
 assert.equal(attempts,2)
 assert.equal(await pendingAt(),0)
 await queue()
 await flushPush(db,cfg,tick,async()=>new Response(null,{status:429,headers:{"Retry-After":"90"}}))
 await flushPush(db,cfg,tick+89999,record)
 assert.equal(await pendingAt(),tick)
 await flushPush(db,cfg,tick+90000,record)
 assert.equal(await pendingAt(),0)
 await queue()
 attempts=0
 await flushPush(db,cfg,tick,transient,{...timer,pause:async ms=>{
   clock+=ms
   await subscription(db,"owner",{op:"pushOff"})
 }})
 assert.equal(attempts,1,"opt-out during backoff cancels retry")
 console.log("Multi-page delivery, provider backoff, competing retries and opt-out passed")
 console.log("Both directions of posted matches, one push, vehicle filtering, privacy and mute passed")
 console.log("D1 route alerts passed consent, isolation, redaction, duplicate suppression and revocation")
}finally{await mf.dispose()}
