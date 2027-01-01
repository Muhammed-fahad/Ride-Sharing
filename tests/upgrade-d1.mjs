// Exercise the incremental upgrade with existing records, including a failed batch.
import {Miniflare} from "./local-runtime.mjs"
import {readFileSync,readdirSync} from "node:fs"
import assert from "node:assert/strict"
import {cleanupReady} from "../app/api/maps/cleanup.js"

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try{
  const db=await mf.getD1Database("DB")
  const files=readdirSync("drizzle").filter(f=>f.endsWith(".sql")).sort()
  const statements=files=>files.flatMap(f=>readFileSync("drizzle/"+f,"utf8")
    .split("--> statement-breakpoint").filter(s=>s.trim()).map(sql=>db.prepare(sql)))
  const journal=JSON.parse(readFileSync("drizzle/meta/_journal.json","utf8"))
  assert.deepEqual(journal.entries.map(e=>e.tag+".sql"),files)
  assert.equal(files[4].slice(0,4),"0004")
  await db.batch(statements(files.slice(0,5)))
  await db.batch([
    db.prepare("INSERT INTO board VALUES(1,'{}',37)"),
    db.prepare(`INSERT INTO community_records VALUES('rides/test','{"status":"Pending","owner":"a","guest":"b"}')`),
    db.prepare("INSERT INTO trip_fix VALUES('test','session','a','b',NULL,NULL,1,2)")
  ])
  assert.equal(await cleanupReady(db),false)
  const delta=statements(files.slice(5))
  await assert.rejects(db.batch([...delta,db.prepare("INSERT INTO board VALUES(1,'{}',38)")]),/UNIQUE/)
  assert.equal(await db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='trip_cleanup'").first("n"),0)
  await db.batch(delta)
  assert.equal(await db.prepare("SELECT version FROM board").first("version"),37)
  assert.equal(await db.prepare("SELECT route_consent FROM trip_fix WHERE ride='test'").first("route_consent"),0)
  assert.equal(await db.prepare("SELECT json_extract(payload,'$.status') s FROM community_records WHERE id='rides/test'").first("s"),"Pending")
  for(const name of ["trip_cleanup","trip_push","trip_session","push_due","trip_push_endpoint_unique","test_settlement","test_settlement_event","test_settlement_summary","test_settlement_transition","wf_pending_owner","wf_pending_guest","wf_direct_window","wf_via_group","wf_link_projection","wf_trust_projection"])
    assert.equal(await db.prepare("SELECT name FROM sqlite_master WHERE name=?").bind(name).first("name"),name)
  assert.equal(await cleanupReady(db),false)
  console.log("D1 incremental upgrade and failed-batch rollback passed. Legacy consent off, heartbeat required.")
}finally{await mf.dispose()}
