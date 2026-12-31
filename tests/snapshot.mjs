// Exercise the real D1 handler. Inspect returned rows, not query text or estimated scans.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { handleBoard, readState } from "../app/api/board/store.js";
import { sync } from "../app/directory.js";
import { day, view } from "../app/model.js";

const mf = new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]});
try {
  const db = await mf.getD1Database("DB");
  for (const f of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql"))) {
    for (const sql of readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  }
  // Record every SELECT result and forward unwrapped prepared statements to D1.
  const reads = [];
  let readsAtCommit;
  function wrap(stmt) {
    return {
      stmt,
      bind:(...values)=>wrap(stmt.bind(...values)),
      async all() {
        const response=await stmt.all();
        reads.push(response.results);
        return response;
      },
    };
  }
  const traced = {
    prepare:sql=>wrap(db.prepare(sql)),
    batch:statements=>{
      readsAtCommit=reads.length;
      return db.batch(statements.map(s=>s.stmt));
    },
  };
  const seed = {
    users:{}, links:[], flags:[], rides:[],
    dir:["g","h"].map(id=>({id,co:id,type:"Club",area:"Zone",aliases:[],status:"Approved"})),
  };
  for (const user of ["a","b","c","d","e","f","outside"]) {
    seed.users[user]={name:user};
    seed.links.push({user,id:user,gid:user==="outside"?"h":"g",status:"Confirmed"});
  }
  sync(seed);
  const person = user=>({...seed.users[user].groups[0],name:user});
  const base = {date:day(2),durationMinutes:60,start:"A",end:"B",vehicle:"Car",point:"Gate",kind:"offer",limit:0,cost:0};
  const post = time=>({...base,time,op:"post",activeId:"g"});
  const join = (id,revision=0)=>({op:"join",id,revision,activeId:"g",from:"A",to:"B"});
  const ride = (id,owner,time)=>({...base,id,owner,time,p:person(owner),revision:0});
  for(let i=0;i<24;i++) seed.rides.push(ride("private"+i,"outside",String(i).padStart(2,"0")+":00"));
  seed.rides.push(
    {...ride("busy","a","08:00"),status:"Confirmed",guest:"b",peer:person("b"),revision:2},
    ride("open","c","08:30"),
    // Historical data may contain a stale overlapping offer for either participant.
    ride("ownerClash","a","08:30"),ride("guestClash","b","08:30"),
  );
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(seed)).run();
  const measurements = {};
  async function run(userId,action,{status=200,key=crypto.randomUUID(),measure}={}) {
    reads.length=0;
    const before=await readState(traced);
    const full=reads[0];
    reads.length=0;
    readsAtCommit=undefined;
    const req=new Request("https://example.test/api/board",{method:"POST",
      headers:{"x-wayfolk":"1","Idempotency-Key":key},body:JSON.stringify(action)});
    const response=await handleBoard(req,traced,{userId},false);
    const body=await response.json();
    assert.equal(response.status,status,action.op+" "+(body.error??""));
    const after=await readState(db);
    if(status===200) assert.deepEqual(body,JSON.parse(JSON.stringify(view(after.state,userId))));
    else assert.deepEqual(after,before);
    if(measure) {
      const rows=reads[0];
      assert.ok(rows.some(r=>r.id==="head"));
      assert.ok(rows.length<full.length,measure+" must reduce returned rows");
      assert.ok(readsAtCommit>=1);
      for (const selected of reads.slice(0,readsAtCommit))
        assert.ok(!selected.some(r=>r.id==="users/outside"||r.id.startsWith("rides/private")));
      measurements[measure]={full:full.length,returned:rows.length};
    }
    return body;
  }

  const migration=await run("d",post("10:00"));
  assert.ok(reads.some(rows=>rows.some(r=>r.id==="legacy")));
  const migrated=await readState(db);
  assert.ok(migrated.original.has("head"));
  assert.equal(migrated.state.rides.length,seed.rides.length+1);
  const id=migration.rides.find(r=>r.mine).id;
  const postKey=crypto.randomUUID(),joinKey=crypto.randomUUID();
  await run("c",post("12:00"),{key:postKey,measure:"post"});
  await run("c",post("12:00"),{status:400});
  await run("e",join(id),{key:joinKey,measure:"join"});
  const unknown=await run("f",join("missing"),{status:400});
  for (const revision of [0,99])
    assert.deepEqual(await run("f",join("private0",revision),{status:400}),unknown);
  for (const user of ["a","b"]) {
    assert.match((await run(user,post("08:45"),{status:400})).error,/confirmed/i);
    assert.match((await run(user,join("open"),{status:400})).error,/conflict/i);
  }
  for (const clash of ["ownerClash","guestClash"])
    assert.match((await run("f",join(clash),{status:400})).error,/conflict/i);

  // A fresh replay must respect revocation, despite a successful original join.
  await run("e",{op:"resign",lid:"e"});
  const beforeReplay=await readState(db);
  assert.deepEqual((await run("e",join(id),{key:joinKey})).rides,[]);
  assert.deepEqual(await readState(db),beforeReplay);
  const postReplay=await run("c",post("12:00"),{key:postKey});
  assert.ok(postReplay.rides.some(r=>r.id===id && r.revision===2));
  assert.deepEqual(await readState(db),beforeReplay);

  // A join also changes reviewer eligibility, even when the report is private.
  await run("c",{op:"reportRide",id,category:"Safety concern"});
  await run("f",join(id,2));
  const pending=await readState(db);
  assert.ok(pending.state.flags[0].excluded.includes("f"));
  assert.deepEqual(view(pending.state,"f",false,true).incidents,[]);
  // Simulate elapsed time in the isolated fixture without relying on wall-clock sleeps.
  await db.prepare("UPDATE community_records SET payload=json_set(payload,'$.pendingUntil',?) WHERE id=?")
    .bind(Date.now()-1000,"rides/"+id).run();
  const revision=(await run("b",{op:"read"})).rides.find(r=>r.id===id).revision;
  assert.equal(revision,4);
  await run("b",join(id,revision));
  const final=await readState(db);
  const renewed=final.state.rides.find(r=>r.id===id);
  assert.equal(renewed.guest,"b");
  assert.equal(renewed.revision,5);
  assert.ok(final.state.users.f.activity.some(n=>n.message.includes("expired")));
  assert.ok(final.state.flags[0].excluded.includes("b"));
  assert.ok(final.state.flags[0].excluded.includes("f"));
  for(const [record,value] of migrated.original)
    if(record==="users/outside" || record==="links/outside" || record.startsWith("rides/private"))
      assert.equal(final.original.get(record),value);
  console.log(JSON.stringify({localD1:true,firstQueryRows:measurements,privateRidesPreserved:24,
    migration:true,conflicts:true,scopedReplay:true,incidentExclusions:true,expiry:true}));
} finally {
  await mf.dispose();
}
