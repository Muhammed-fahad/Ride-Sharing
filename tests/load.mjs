// Local handler timings include Miniflare D1 and response decoding. No external requests.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { handleBoard, readState } from "../app/api/board/store.js";
import { sync } from "../app/directory.js";
import { day, view } from "../app/model.js";

const users = Array.from({length:12}, (_, i) => "fixture" + i);
const group = i => "club" + (i % 3);
const seed = {
  users: Object.fromEntries(users.map(id => [id, {name:id}])),
  links: users.map((user,i) => ({user,id:user,gid:group(i),status:"Confirmed"})),
  dir: [0,1,2].map(i => ({id:group(i),co:group(i),type:"Club",area:"Zone",aliases:[],status:"Approved"})),
  flags: [], rides: [],
};
sync(seed);
const base = {kind:"offer", limit:0, start:"A", end:"B", point:"Gate", vehicle:"Bike",
  durationMinutes:30,cost:0,date:day(2)};
for (let i=0;i<120;i++) {
  const owner = users[i % users.length];
  seed.rides.push({...base, owner, id:"seed"+i, time:String(Math.floor(i/12)).padStart(2,"0")+":00",
    p:{...seed.users[owner].groups[0],name:owner}, revision:0});
}

const samples = {};
const mf = new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]});
try {
  const db = await mf.getD1Database("DB");
  for (const f of readdirSync("drizzle").sort().filter(x=>x.endsWith(".sql"))) {
    for (const sql of readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  }
  const put = (id, obj) => db.prepare("INSERT INTO community_records(id,payload) VALUES(?,?)")
    .bind(id, JSON.stringify(obj));
  const rows = [put("head","initial"),...users.map(u=>put("users/"+u,seed.users[u]))];
  for (const type of ["rides","links","dir"]) for (const row of seed[type])
    rows.push(put(type+"/"+row.id,row));
  while (rows.length) await db.batch(rows.splice(0,40));

  function reader(i) { return {i,action:{op:"read"}}; }
  async function call(label,{i,key,action}) {
    const req = new Request("https://example.test/api/board", {method:"POST",
      headers:{"x-wayfolk":"1",...(key?{"Idempotency-Key":key}:{})},body:JSON.stringify(action)});
    const start = performance.now();
    const res = await handleBoard(req,db,{userId:users[i]},false);
    const body = await res.json();
    const ms = performance.now()-start;
    if (label) (samples[label]??=[]).push({status:res.status,ms});
    if (res.status===409) {
      assert.equal(label,"burstWrite");
      assert.equal(body.code,"BOARD_CHANGED");
      return null;
    }
    assert.equal(res.status,200);
    assert.equal(body.me.name,users[i]);
    assert.ok(body.rides.length>=40);
    assert.ok(body.rides.every(r=>r.p.gid===group(i)));
    return body;
  }
  await call(null,reader(0));
  const writes = [];
  for (let round=0;round<6;round++) {
    const burst = Array.from({length:4},(_,j)=>{
      const i=(round*4+j)%users.length;
      return {i,key:crypto.randomUUID(), action:{...base,op:"post",activeId:group(i),time:(12+round)+":00"}};
    });
    writes.push(...burst);
    // No artificial waiting at commit. Observe conflicts under concurrent load.
    const replies = await Promise.all([
      ...burst.map(w=>call("burstWrite",w)),
      ...Array.from({length:8},(_,j)=>call("burstRead",reader((round*4+4+j)%users.length))),
    ]);
    for (const [j,w] of burst.entries()) if (!replies[j]) await call("serialRetry",w);
  }
  const beforeReplay = await readState(db);
  await Promise.all(writes.map(w=>call("replay",w)));
  const final = await readState(db);
  assert.deepEqual(final,beforeReplay);
  assert.equal(final.state.rides.length,seed.rides.length+writes.length);
  assert.equal(new Set(final.state.rides.map(r=>r.id)).size,final.state.rides.length);
  for (const w of writes)
    assert.equal(final.state.rides.filter(r=>r.owner===users[w.i] && r.time===w.action.time).length,1);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM community_records WHERE id GLOB 'receipt/*'").first("n"),writes.length);
  for (const [i,user] of users.entries()) {
    const body = await call(null,reader(i));
    assert.deepEqual(body,JSON.parse(JSON.stringify(view(final.state,user))));
    assert.equal(body.rides.length,48);
  }
  const summary = {};
  for (const [label,values] of Object.entries(samples)) {
    values.sort((a,b)=>a.ms-b.ms);
    const percentile = p => Number(values[Math.ceil(values.length*p)-1].ms.toFixed(2));
    const conflicts = values.filter(v=>v.status===409).length;
    summary[label] = {attempts:values.length,ok:values.length-conflicts,conflicts,
      p50Ms:percentile(.5),p95Ms:percentile(.95)};
  }
  console.log(JSON.stringify({localD1:true,accounts:users.length,groups:3,bursts:6,
    initialRides:seed.rides.length,finalRides:final.state.rides.length,parity:true,summary}));
} finally {
  await mf.dispose();
}
