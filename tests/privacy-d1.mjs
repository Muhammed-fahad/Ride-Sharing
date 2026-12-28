import assert from 'node:assert/strict'
import {Miniflare} from 'miniflare'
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
 sync(s)
 await db.prepare('INSERT INTO board VALUES(1,?,1)').bind(JSON.stringify(s)).run()
 async function call(userId,a,status=200,key){
   const req=new Request('https://example.test/api/board',{method:'POST',
     headers:{'x-wayfolk':'1',...(key?{'Idempotency-Key':key}:{})},body:JSON.stringify(a)})
   const res=await serveBoard(req,db,{userId},false)
   const answer=await res.json()
   assert.equal(res.status,status,JSON.stringify([a.op,answer.error]))
   assert.match(res.headers.get('cache-control'),/no-store/)
   return answer.rides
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
 const hidden=r=>assert.doesNotMatch(JSON.stringify(r),/Private |Secret gate|pins|Park|owner|guest|peer/)
 const [match]=await read('first',{...q,time:'10:30'})
 assert.equal(match.id,listing.id)
 hidden(match)
 const join={op:'join',activeId:'g',id:match.id,revision:0,from:q.from,to:q.to,query:q}
 await call('outsider',join,400)
 await call('first',{...join,query:undefined},400)
 await call('first',{...join,activeId:'h'},400)
 const token=crypto.randomUUID()
 const [response]=await call('first',join,200,token)
 hidden(response)
 hidden(await call('first',join,200,token))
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
 for(let i=0;i<24;i++)await read('rate-test',q)
 await call('rate-test',{op:'read',query:q},429)
 assert.deepEqual(await read('rate-test'),[])
 console.log('Expiry, revocation, cancellation and per-account search limits passed')
 console.log('Private D1 board passed five-group isolation, redaction, retries, competing requests and seat reuse')
}finally{await mf.dispose()}
