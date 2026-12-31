import {cleanupReady,expireOnAccess} from "../app/api/maps/cleanup.js"
import assert from "node:assert/strict"
import {Miniflare} from "miniflare"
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
  for(let i=0;i<2;i++){
    const result=await worker.scheduled({cron:"* * * * *"})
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
  await db.prepare("DROP TABLE trip_cleanup").run()
  assert.equal(await cleanupReady(db),false)
  console.log("Built worker cleanup passed twice. Expired fix deleted, unexpired fix preserved.")
}finally{await mf.dispose()}
