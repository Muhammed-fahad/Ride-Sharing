import {DatabaseSync,backup} from "node:sqlite"
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import assert from "node:assert/strict"
const work=mkdtempSync(join(tmpdir(),"wayfolk-drill-"))
const source=new DatabaseSync(":memory:")
let restored
try{
  for(const file of readdirSync("drizzle").filter(x=>x.endsWith(".sql")).sort())
    source.exec(readFileSync(join("drizzle",file),"utf8"))
  source.exec(`INSERT INTO board VALUES(1,'{}',7);
    INSERT INTO community_records VALUES('rides/example','{"status":"Confirmed"}');
    INSERT INTO community_records VALUES('trust/old','{"kind":"share"}'),('trust/code','{"kind":"contact"}');
    INSERT INTO mobile_verification(account,challenge,verified_until) VALUES('driver','old',999999);
    INSERT INTO trip_push(account,endpoint,expires) VALUES('driver','test',999999);
    INSERT INTO trip_cleanup VALUES(1,1000); INSERT INTO trip_fix(ride,session,driver,rider,lat,lng,sampled,expires) VALUES('example','token','driver','rider',10,20,1000,46000);`)
  const file=join(work,"snapshot.sqlite")
  await backup(source,file)
  source.exec("DELETE FROM community_records;UPDATE board SET version=8")
  restored=new DatabaseSync(file)
  restored.exec("BEGIN IMMEDIATE; DELETE FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind') IN ('share','contact','signal'); DELETE FROM trip_push; DELETE FROM trip_cleanup; DELETE FROM trip_fix; DELETE FROM mobile_verification; COMMIT")
  assert.equal(restored.prepare("PRAGMA integrity_check").get().integrity_check,"ok")
  assert.equal(restored.prepare("SELECT version FROM board").get().version,7)
  const records=restored.prepare("SELECT * FROM community_records")
  records.setReturnArrays(true)
  assert.deepEqual(records.all(),[['rides/example','{"status":"Confirmed"}']])
  for(const table of ["trip_fix","mobile_verification","trip_cleanup","trip_push"])
    assert.equal(restored.prepare("SELECT count(*) n FROM "+table).get().n,0)
  assert.equal(source.prepare("SELECT version FROM board").get().version,8)
  console.log("Isolated restore passed. Ride retained, stale sessions and locations removed.")
}finally{restored?.close();source.close();rmSync(work,{recursive:true,force:true})}
