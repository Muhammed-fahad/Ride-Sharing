import {DatabaseSync,backup} from "node:sqlite"
import {writeFileSync,mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import assert from "node:assert/strict"
import {subtle} from "node:crypto"
// Fixture-only deletion journal. A real recovery needs a separately retained,
// complete journal and reconciliation of every record family before reopening.
function reconcile(db,journal){
  assert.ok(journal?.complete && Array.isArray(journal.accounts),"Missing deletion evidence")
  db.exec("BEGIN IMMEDIATE")
  try{
    for(const account of journal.accounts){
      db.prepare("DELETE FROM community_records WHERE id=?").run("users/"+account)
      db.prepare("DELETE FROM community_records WHERE id GLOB 'links/*' AND json_extract(payload,'$.user')=?").run(account)
      db.prepare("DELETE FROM community_records WHERE id GLOB 'rides/*' AND (json_extract(payload,'$.owner')=? OR json_extract(payload,'$.guest')=?)").run(account,account)
      assert.equal(db.prepare("SELECT count(*) n FROM community_records WHERE instr(payload,?)>0").get(account).n,0)
    }
    db.exec("UPDATE board SET data='{}'; COMMIT")
  }catch(e){db.exec("ROLLBACK");throw e}
}
const work=mkdtempSync(join(tmpdir(),"wayfolk-drill-"))
const source=new DatabaseSync(":memory:")
let restored
try{
  for(const file of readdirSync("drizzle").filter(x=>x.endsWith(".sql")).sort())
    source.exec(readFileSync(join("drizzle",file),"utf8"))
  source.exec(`INSERT INTO board VALUES(1,'{"users":{"removed":{}}}',7);
    INSERT INTO community_records VALUES('users/removed','{"name":"fixture"}'),('links/old','{"user":"removed"}'),('rides/old','{"guest":"removed"}');
    INSERT INTO mobile_verification(account,sessions) VALUES('removed','["stale"]');
    INSERT INTO community_records VALUES('rides/example','{"status":"Confirmed"}');
    INSERT INTO community_records VALUES('receipt/nearby-example','{"user":"driver","session":"expired","until":999999}');
    INSERT INTO community_records VALUES('receipt/scheduled-maintenance','{"slot":999999,"until":999999}'),
      ('receipt/expiry-maintenance','{}'),('receipt/recover-matches','{}'),('receipt/match-old','{}'),('receipt/search-old','{}');
    INSERT INTO community_records VALUES('trust/old','{"kind":"share"}'),('trust/code','{"kind":"contact"}');
    INSERT INTO test_settlement(booking,ref,amount,state,checkout,updated) VALUES('example','test',100,'ready','stale',1);
    UPDATE test_settlement SET state='checking',version=1;
    INSERT INTO mobile_verification(account,challenge,verified_until) VALUES('driver','old',999999);
    INSERT INTO favourite_route VALUES('id','driver','g','{}');
    INSERT INTO app_feedback VALUES('driver',4,'search',1000);
    INSERT INTO search_draft VALUES('driver','g','{}',999999);
    INSERT INTO trip_call VALUES('test','token','driver','test',NULL,999999);
    INSERT INTO trip_message VALUES('msg','ride','driver','test',1000,999999);
    INSERT INTO route_watch(account,watch_route,watch_at,expires) VALUES('driver','test',1000,999999);
    INSERT INTO trip_push(account,endpoint,expires) VALUES('driver','test',999999);
    INSERT INTO trip_cleanup VALUES(1,1000); INSERT INTO trip_fix(ride,session,driver,rider,lat,lng,sampled,expires) VALUES('example','token','driver','rider',10,20,1000,46000);`)
  const file=join(work,"snapshot.sqlite")
  const started=performance.now()
  await backup(source,file)
  const key=await subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"])
  const params={name:"AES-GCM",iv:crypto.getRandomValues(new Uint8Array(12))}
  const sealed=Buffer.from(await subtle.encrypt(params,key,readFileSync(file)))
  writeFileSync(file+".sealed",sealed,{mode:0o600})
  rmSync(file)
  sealed[0]^=1
  await assert.rejects(subtle.decrypt(params,key,sealed))
  source.exec("DELETE FROM community_records;UPDATE board SET version=8")
  writeFileSync(file,Buffer.from(await subtle.decrypt(params,key,readFileSync(file+".sealed"))),{mode:0o600})
  restored=new DatabaseSync(file)
  assert.throws(()=>reconcile(restored,null),/Missing deletion evidence/)
  reconcile(restored,{complete:true,accounts:["removed"]})
  assert.equal(restored.prepare("SELECT data FROM board").get().data,"{}")
  restored.exec("BEGIN IMMEDIATE; DELETE FROM event_outbox; DELETE FROM event_totals; DELETE FROM test_settlement_event; DELETE FROM test_settlement; DELETE FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind') IN ('share','contact','signal'); DELETE FROM community_records WHERE id GLOB 'receipt/nearby-*' OR id GLOB 'receipt/match-*' OR id GLOB 'receipt/search-*' OR id IN ('receipt/scheduled-maintenance','receipt/expiry-maintenance','receipt/recover-matches'); DELETE FROM favourite_route; DELETE FROM app_feedback; DELETE FROM search_draft; DELETE FROM trip_call; DELETE FROM trip_message; DELETE FROM route_watch; DELETE FROM trip_push; DELETE FROM trip_cleanup; DELETE FROM trip_fix; DELETE FROM mobile_verification; COMMIT")
  assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check,"ok")
  assert.equal(restored.prepare("SELECT version FROM board").get().version,7)
  const records=restored.prepare("SELECT * FROM community_records")
  records.setReturnArrays(true)
  assert.deepEqual(records.all(),[['rides/example','{"status":"Confirmed"}']])
  // Rehearse rollback of an aborted schema change on the restored copy only.
  restored.exec("BEGIN IMMEDIATE; ALTER TABLE community_records ADD COLUMN drill INTEGER; DELETE FROM community_records;")
  assert.throws(()=>restored.exec("INSERT INTO missing_drill_table VALUES(1)"))
  restored.exec("ROLLBACK")
  assert.deepEqual(restored.prepare("PRAGMA table_info(community_records)").all().map(x=>x.name),["id","payload"])
  assert.equal(restored.prepare("SELECT count(*) n FROM community_records").get().n,1)
  for(const table of ["event_outbox","event_totals","test_settlement_event","test_settlement","trip_fix","mobile_verification","trip_cleanup","trip_push","route_watch","trip_message","trip_call","search_draft","app_feedback","favourite_route"])
    assert.equal(restored.prepare("SELECT count(*) n FROM "+table).get().n,0)
  assert.equal(source.prepare("SELECT version FROM board").get().version,8)
  console.log("Isolated restore and schema rollback passed in",Math.ceil(performance.now()-started),"ms. Ride retained, sessions, locations and test payments removed.")
}finally{restored?.close();source.close();rmSync(work,{recursive:true,force:true})}
