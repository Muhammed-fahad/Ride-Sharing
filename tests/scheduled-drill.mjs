import {cleanupReady,expireOnAccess} from "../app/api/maps/cleanup.js"
import assert from "node:assert/strict"
import {Miniflare} from "./local-runtime.mjs"
import {readFileSync,readdirSync} from "node:fs"

const config=JSON.parse(readFileSync("dist/server/wrangler.json","utf8"))
assert.deepEqual(config.triggers?.crons,["* * * * *"],"Missing one-minute cleanup trigger in built worker config")
const mf=new Miniflare({
  modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(f=>f.endsWith(".js")&&f!=="index.js")].map(f=>({type:"ESModule",path:"dist/server/"+f})),
  compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,d1Databases:["DB"]})
try{
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql).run()
  const worker=await mf.getWorker()
  assert.equal(await cleanupReady(db),false)
  const now=Date.now()
  await db.prepare("INSERT INTO trip_message VALUES(?,?,?,?,?,?)").bind("m","test","driver","test",now-100,now-1).run()
  for(const [ride,expires] of [["expired",now-1],["active",now+120000]])
    await db.prepare("INSERT INTO trip_fix(ride,session,driver,rider,lat,lng,sampled,expires) VALUES(?, 'session', 'driver','guest', 10,20,?,?)").bind(ride,now-100,expires).run()
  for(const [id,kind,expires] of [["code","contact",now-1],["signal","signal",now-1],["old","share",now-1],["live","share",now+120000],["review","driver",now-1]])
    await db.prepare("INSERT INTO community_records VALUES(?,?)").bind("trust/"+id,JSON.stringify({kind,expires})).run()
  await db.prepare("INSERT INTO event_outbox(id,kind,created,due) VALUES('sample','hold',?,0)").bind(now).run()
  const scheduledTime=now-60000
  const tables=["trip_call","route_watch","trip_push","search_draft","trip_message","trip_fix","event_outbox"]
  const counts=()=>Promise.all(tables.map(table=>db.prepare("SELECT count(*) n FROM "+table).first("n")))
  for(const [id,expires] of [["old",now-1],["live",now+120000]]){
    await db.batch([
      db.prepare("INSERT INTO trip_call VALUES(?,'token','driver','offer',NULL,?)").bind(id,expires),
      db.prepare("INSERT INTO route_watch(account,watch_route,watch_at,expires) VALUES(?,'route',0,?)").bind(id,expires),
      db.prepare("INSERT INTO trip_push(account,endpoint,expires) VALUES(?1,?1,?2)").bind(id,expires),
      db.prepare("INSERT INTO search_draft VALUES(?,'group','{}',?)").bind(id,expires),
      db.prepare("INSERT INTO event_outbox(id,kind,created,due,attempts) VALUES(?,'hold',?,0,5)").bind(id,expires-604800000),
    ])
  }
  await db.prepare("INSERT INTO trip_message VALUES('live','ride','driver','fixture',?,?)").bind(now,now+120000).run()
  assert.deepEqual(await counts(),[2,2,2,2,2,2,3])
  const tickAt=time=>worker.scheduled({cron:"* * * * *",scheduledTime:time})
  for(const invalid of [now-180000,now+120000]){
    await tickAt(invalid)
    assert.equal(await cleanupReady(db),false)
    assert.deepEqual(await counts(),[2,2,2,2,2,2,3])
  }
  for(const [account,expires,next] of [["expired",0,0],["sending",0,now+60000],["valid",now+60000,0]]){
    await db.prepare("INSERT INTO mobile_verification(account,challenge,expires,next_send,verified_until,sessions,send_count,linked_hash) VALUES(?,'sample',?,?,?,'[1]',4,'linked')").bind(account,expires,next,expires).run()
  }
  await db.prepare("CREATE TRIGGER outage BEFORE INSERT ON trip_cleanup BEGIN SELECT RAISE(ABORT,'outage'); END").run()
  try { await tickAt(scheduledTime) } catch { /* runtime can surface a failed invocation */ }
  assert.equal(await cleanupReady(db),false)
  assert.deepEqual(await counts(),[2,2,2,2,2,2,3])
  assert.equal(await db.prepare("SELECT json_extract(payload,'$.until') n FROM community_records WHERE id='receipt/scheduled-maintenance'").first("n"),0)
  await db.prepare("DROP TRIGGER outage").run()
  for(let i=0;i<2;i++){
    const time=scheduledTime+i*60000
    const [result,duplicate]=await Promise.all([tickAt(time),tickAt(time)])
    assert.equal(duplicate.outcome,"ok")
    if(!i){
      const auth=await db.prepare("SELECT account,challenge,sessions,send_count,linked_hash FROM mobile_verification ORDER BY account").raw()
      assert.deepEqual(auth,[["expired",null,"[]",4,"linked"],["sending","sample","[]",4,"linked"],["valid","sample","[1]",4,"linked"]])
      assert.deepEqual(await counts(),[1,1,1,1,1,1,1])
      for(const [table,key] of [["trip_call","ride"],["route_watch","account"],["trip_push","account"],["search_draft","account"],["trip_message","id"],["event_outbox","id"]]){
        assert.equal(await db.prepare("SELECT "+key+" FROM "+table).first(key),"live")
        await db.prepare("DELETE FROM "+table).run()
      }
      await db.prepare("INSERT INTO trip_call VALUES('retry','t','d','o',NULL,0)").run()
      await tickAt(time)
      assert.equal(await db.prepare("SELECT count(*) n FROM trip_call").first("n"),1,"replay must skip cleanup")
      await db.prepare("UPDATE trip_cleanup SET completed=?").bind(now-155000).run()
      assert.equal(await cleanupReady(db),false)
      continue
    }
    assert.equal(await db.prepare("SELECT count(*) n FROM trip_call").first("n"),0)
    assert.equal(result.outcome,"ok")
    assert.equal(await db.prepare("SELECT sum(count) n FROM event_totals").first("n"),1)
    assert.equal(await db.prepare("SELECT count(*) n FROM event_outbox").first("n"),0)
    assert.deepEqual((await db.prepare("SELECT id FROM community_records WHERE id GLOB 'trust/*' ORDER BY id").all()).results,[{id:"trust/live"},{id:"trust/review"}])
    assert.equal(await db.prepare("SELECT count(*) n FROM trip_message").first("n"),0)
    const tick=await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first("completed")
    assert.ok(tick>=now)
    assert.equal(await cleanupReady(db,tick-1),false)
    assert.equal(await cleanupReady(db,tick+149999),true)
    assert.equal(await cleanupReady(db,tick+150000),false)
    assert.deepEqual((await db.prepare("SELECT ride FROM trip_fix").all()).results,[{ride:"active"}])
  }
  // A stale scheduler still blocks tracking after verified foreground traffic.
  const stale=Date.now()-180000
  await db.prepare("UPDATE trip_cleanup SET completed=?").bind(stale).run()
  const check=Date.now()
  await db.prepare("INSERT INTO trip_fix(ride,session,driver,rider,sampled,expires) VALUES('stale','s','d','r',0,?)").bind(check).run()
  await db.prepare("INSERT INTO trip_push(account,endpoint,expires) VALUES('d','fixture',?)").bind(check).run()
  await db.prepare("INSERT INTO community_records VALUES('trust/stale',?)").bind(JSON.stringify({kind:'contact',expires:check})).run()
  await db.prepare("INSERT INTO event_outbox(id,kind,created,due) VALUES('late-job','hold',?,0)").bind(check).run()
  await db.prepare("INSERT INTO trip_call VALUES('test','token','driver','test',NULL,?)").bind(check).run()
  await db.prepare("INSERT INTO community_records VALUES('receipt/match-expired',json_object('until',?))").bind(check).run()
  await db.prepare("INSERT INTO trip_push(account,endpoint,expires,pending,retry) VALUES('fresh','fixture-2',?,?,?)").bind(check+60000,check-300000,check+1).run()
  const claims=await Promise.all([expireOnAccess(db,check),expireOnAccess(db,check)])
  assert.equal(await db.prepare("SELECT count(*) n FROM trip_call").first("n"),0)
  assert.equal(await db.prepare("SELECT count(*) n FROM community_records WHERE id='receipt/match-expired'").first("n"),0)
  assert.deepEqual(await db.prepare("SELECT pending,retry FROM trip_push WHERE account='fresh'").first(),{pending:0,retry:0})
  await db.prepare("DELETE FROM trip_push WHERE account='fresh'").run()
  assert.equal(claims.filter(Boolean).length,1)
  assert.equal(await db.prepare("SELECT count(*) n FROM event_outbox WHERE id='late-job'").first("n"),0)
  assert.equal(await db.prepare("SELECT completed FROM trip_cleanup").first("completed"),stale)
  assert.equal(await cleanupReady(db,check),false)
  assert.equal(await db.prepare("SELECT count(*) n FROM trip_push").first("n"),0)
  assert.deepEqual((await db.prepare("SELECT ride FROM trip_fix").all()).results,[{ride:"active"}])
  assert.deepEqual((await db.prepare("SELECT id FROM community_records WHERE id GLOB 'trust/*' ORDER BY id").all()).results,[{id:"trust/live"},{id:"trust/review"}])
  assert.equal(await expireOnAccess(db,check+59999),false)
  assert.equal(await expireOnAccess(db,check+60000),true)
  console.log("Concurrent foreground expiry preserved the stale heartbeat and unexpired records")
  const request=(headers={})=>mf.dispatchFetch("https://private.invalid/internal/maintenance",{
    method:"POST",headers:{"X-Wayfolk-Maintenance":"1",...headers}})
  assert.equal((await request({origin:"https://private.invalid"})).status,403)
  assert.equal((await request({"oai-authenticated-user-id":"visitor"})).status,403)
  await db.prepare("UPDATE community_records SET payload=json_object('slot',0,'until',?) WHERE id='receipt/scheduled-maintenance'").bind(Date.now()+60000).run()
  assert.equal((await (await request()).json()).state,"duplicate")
  await db.prepare("UPDATE community_records SET payload=json_object('slot',0,'until',0) WHERE id='receipt/scheduled-maintenance'").run()
  const competing=await Promise.all([request(),request()])
  const outcomes=await Promise.all(competing.map(r=>r.json()))
  assert.deepEqual(outcomes.map(r=>r.state).sort(),["completed","duplicate"])
  assert.equal(await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first("completed"),stale)
  assert.ok(await db.prepare("SELECT completed FROM trip_cleanup WHERE id=2").first("completed"))
  assert.equal(await cleanupReady(db),false)
  const fallbackSlot=await db.prepare("SELECT json_extract(payload,'$.slot') n FROM community_records WHERE id='receipt/scheduled-maintenance'").first("n")
  await tickAt(fallbackSlot*60000)
  assert.equal(await cleanupReady(db),true,"backup must not starve native recovery")
  // Exercise the packaged scheduler without a board request or live push.
  await db.prepare("DELETE FROM community_records").run()
  const local=new Date(Date.now()+19800000+240000).toISOString()
  const trip={kind:"offer",owner:"d",guest:"p",status:"Confirmed",parentRide:"post",
    start:"Gate",end:"Park",p:{gid:"g"},peer:{gid:"g"},date:local.slice(0,10),time:local.slice(11,16)}
  const records={"users/d":{name:"D"},"users/p":{name:"P"},"dir/g":{id:"g",status:"Approved"},
    "links/d":{id:"d",user:"d",gid:"g",status:"Confirmed"},"links/p":{id:"p",user:"p",gid:"g",status:"Confirmed"},
    "rides/due":{...trip,id:"due"},"rides/arrived":{...trip,id:"arrived",arrivedAt:Date.now()},
    "rides/closed":{...trip,id:"closed",archived:true},"rides/boarded":{...trip,id:"boarded",boardedAt:Date.now()}}
  await db.prepare("INSERT INTO community_records VALUES('head','fixture')").run()
  await db.batch(Object.entries(records).map(([id,data])=>db.prepare("INSERT INTO community_records VALUES(?,?)").bind(id,JSON.stringify(data))))
  for(const offset of [-60000,0]){
    assert.equal((await tickAt(Date.now()+offset)).outcome,"ok")
    for(const id of ["users/d","users/p"]){
      const row=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(id).first()
      assert.deepEqual(JSON.parse(row.payload).activity.map(x=>x.bookingId),["due"])
    }
  }
  console.log("Built scheduler reminded both participants once and skipped arrived, boarded and closed rides")
  await db.prepare("DROP TABLE trip_cleanup").run()
  assert.equal(await cleanupReady(db),false)
  console.log("Built worker cleanup passed twice. Expired fix deleted, unexpired fix preserved.")
}finally{await mf.dispose()}
