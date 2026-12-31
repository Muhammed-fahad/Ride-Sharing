import {pendingMatches} from "../app/api/board/match-jobs.js"
import { commandRows } from "../app/api/board/commands.js";
import { reserveHead } from "../app/api/board/parallel.js";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

const sql = file => readFileSync(new URL("../drizzle/"+file+".sql",import.meta.url),"utf8");
const migrations = sql("0002_wayfolk_indexes").split("--> statement-breakpoint");
const lookups = [
  ["wf_ride_owner","rides","json_extract(payload,'$.owner')=?", "u151"],
  ["wf_ride_guest","rides","json_extract(payload,'$.guest')=?", "u21"],
  ["wf_pending_until","rides","json_extract(payload,'$.status')='Pending' AND json_extract(payload,'$.pendingUntil') BETWEEN 0 AND ?", 20],
  ["wf_receipt_until","receipt","json_extract(payload,'$.until') BETWEEN 0 AND ?", 30],
  ["wf_flag_ride","flags","json_extract(payload,'$.rideId')=?", "r3"],
  ["wf_link_user","links","json_extract(payload,'$.user')=?", "u86"],
  ["wf_private_group","rides","json_extract(payload,'$.limit')=0 AND json_extract(payload,'$.p.gid')=?", "g11"],
  ["wf_shared_ride","rides","json_extract(payload,'$.limit') IS NOT 0"],
].map(([index,prefix,where,...args])=>({
  index,args,query:"SELECT id,payload FROM community_records WHERE id GLOB '"+prefix+"/*' AND "+where
}));

function legacy(t) {
  const db = new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec("PRAGMA trusted_schema=OFF");
  db.exec(sql("0000_icy_squadron_supreme"));
  db.exec(sql("0001_acoustic_dexter_bennett"));
  db.exec("INSERT INTO board VALUES (1,'{}',1)");
  const insert=db.prepare("INSERT INTO community_records VALUES (?,?)");
  insert.run("head","old-epoch|non-json");
  insert.run("rides/legacy",'{"status":"Pending"}');
  insert.run("flags/community",'{"gid":"g7"}');
  insert.run("users/u1",'{"groups":[]}');
  db.exec("BEGIN");
  for(let n=0;n<2000;n++){
    const owner="u"+(n%200);
    insert.run("rides/r"+n,JSON.stringify({
      owner,limit:n%50===0?1:0,p:{gid:"g"+(n%80)},
      ...(n%4===0?{guest:"u"+((n+1)%200),status:"Pending",pendingUntil:n}:{}),
    }));
    insert.run("receipt/k"+n,JSON.stringify({until:n}));
    insert.run("links/l"+n,JSON.stringify({user:owner}));
    if(n%3===0) insert.run("flags/f"+n,JSON.stringify({rideId:"r"+n}));
  }
  db.exec("COMMIT");
  return db;
}

function migrate(db){
  for(const stmt of migrations) db.exec(stmt);
}
function rows(db,{query,args}){
  return db.prepare(query+" ORDER BY id").all(...args);
}
function integrity(db){
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
}

test("Partial indexes preserve legacy results and support eight selective lookup plans",t=>{
  const db=legacy(t);
  const baseline=lookups.map(lookup=>rows(db,lookup));
  assert.ok(baseline.every(result=>result.length>0));
  assert.ok(baseline.at(-1).some(r=>r.id==="rides/legacy"));
  migrate(db);
  db.exec("ANALYZE");
  for(const [i,lookup] of lookups.entries()){
    assert.deepEqual(rows(db,lookup),baseline[i]);
    const plan=db.prepare("EXPLAIN QUERY PLAN "+lookup.query).all(...lookup.args);
    const detail=plan.map(row=>row.detail).join(" ");
    t.diagnostic(detail);
    assert.match(detail,new RegExp("SEARCH community_records USING (?:COVERING )?INDEX "+lookup.index+"\\b"));
  }
  integrity(db);
});

test("Index migration is reversible without touching board contents or the opaque revision",t=>{
  const db=legacy(t);
  const snapshot=()=>db.prepare("SELECT rowid,id,payload FROM community_records ORDER BY rowid").all();
  const before=snapshot();
  db.exec("BEGIN");
  migrate(db);
  db.exec("ROLLBACK");
  migrate(db);
  assert.deepEqual(snapshot(),before);
  for(const {index} of lookups) db.exec("DROP INDEX "+index);
  assert.deepEqual(snapshot(),before);
  assert.equal(db.prepare("SELECT data FROM board").get().data,"{}");
  migrate(db);
  db.exec("UPDATE community_records SET payload='new-epoch|new-nonce' WHERE id='head'");
  db.exec("UPDATE community_records SET payload=json_set(payload,'$.status','Confirmed','$.limit',0) WHERE id='rides/r0'");
  assert.ok(!rows(db,lookups[2]).some(r=>r.id==="rides/r0"));
  assert.ok(!rows(db,lookups.at(-1)).some(r=>r.id==="rides/r0"));
  db.exec("DELETE FROM community_records WHERE id GLOB 'receipt/*' AND json_extract(payload,'$.until')<=30");
  assert.deepEqual(rows(db,lookups[3]),[]);
  assert.equal(db.prepare("SELECT payload FROM community_records WHERE id='head'").get().payload,"new-epoch|new-nonce");
  integrity(db);
});

test("Production booking lookup and author guard use the migrated indexes",async t=>{
  const db=legacy(t);
  migrate(db);
  // no statistics
  const plans=[];
  const adapter={
    prepare(text){
      return {
        bind(...args){
          const details=db.prepare("EXPLAIN QUERY PLAN "+text).all(...args).map(row=>row.detail);
          plans.push(details.join("\n"));
          return { all:()=>({results:db.prepare(text).all(...args)}) };
        }
      };
    }
  };
  await commandRows(adapter,"u1",{op:"join",id:"r3"},"receipt/k3");
  reserveHead(adapter,{post:true,owner:"u1",priorCount:10},"old-epoch|non-json","new",null,Date.now());
  await pendingMatches(adapter,null,Date.now());
  await pendingMatches(adapter,[{id:"r3"}],Date.now());
  t.diagnostic(plans.join("\n"));
  for(const name of ["wf_link_user","wf_ride_owner","wf_ride_guest","wf_flag_ride","wf_pending_until"])
    assert.ok(plans[0].includes(name),name);
  assert.match(plans[1],/wf_ride_owner/);
  for(const plan of plans.slice(2)){
    assert.match(plan,/SEARCH j USING .*INDEX/)
    assert.match(plan,/SEARCH r USING .*INDEX/)
    assert.doesNotMatch(plan,/SCAN [jhr]\b/)
  }
});
