import {budget} from "../app/domain/experience.ts"
// Local handler timings include Miniflare D1 and response decoding. No external requests.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { serveBoard, handleBoard, readState } from "../app/api/board/store.js";
import { sync } from "../app/directory.js";
import { day, view } from "../app/model.js";

const users = Array.from({length:36}, (_, i) => "fixture" + i);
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
for (let i=0;i<720;i++) {
  const owner = users[i % users.length];
  seed.rides.push({...base, owner, id:"seed"+i, time:String(Math.floor(i/users.length)).padStart(2,"0")+":00",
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

  // Exercise the same projection and post-commit jobs as the hosted board.
  // Keep full internal reads for the independent parity comparison.
  const projected=process.env.WAYFOLK_PROJECTED_BURST==="1"
  function reader(i) { return {i,action:{op:"read"}}; }
  async function call(label,{i,key,action}) {
    const req = new Request("https://example.test/api/board", {method:"POST",
      headers:{"x-wayfolk":"1",...(key?{"Idempotency-Key":key}:{})},body:JSON.stringify(action)});
    const start = performance.now();
    const privateApi=projected&&label!=="parityRead"
    const res = await (privateApi?serveBoard:handleBoard)(req,db,{userId:users[i]},false);
    const body = await res.json();
    const ms = performance.now()-start;
    if (label) (samples[label]??=[]).push({status:res.status,ms});
    assert.equal(res.status,200);
    assert.equal(body.me.name,users[i]);
    if(privateApi){
      assert.ok(body.rides.length>=20)
      assert.ok(body.rides.every(r=>r.mine))
    }else assert.ok(body.rides.length>=240);
    assert.ok(body.rides.every(r=>r.p.gid===group(i)));
    return body;
  }
  // Measure the private API, including authorization filters and response decoding.
  // Benchmark a real match, not just an empty result or internal model projection.
  await db.batch(users.map((user,i)=>put("trust/d"+i,{kind:"driver",id:"d"+i,user,
    status:"Approved",vehicle:"Bike",expires:Date.now()+86400000*14})))
  async function measure(label,activityOnly,n){
    const start=performance.now()
    let bytes=0
    for(let i=0;i<n;i++){
      const userId=users[i%users.length]
      const body=activityOnly?{op:"read",activityOnly:true}:{op:"read",
        query:{gid:group(i),kind:"offer",date:base.date,time:"10:00",from:"A",to:"B"}}
      const req=new Request("https://example.test/api/board",{method:"POST",
        headers:{"x-wayfolk":"1"},body:JSON.stringify(body)})
      const begin=performance.now()
      const res=await serveBoard(req,db,{userId},false)
      const raw=await res.text()
      const data=JSON.parse(raw)
      ;(samples[label]??=[]).push({status:res.status,ms:performance.now()-begin})
      assert.equal(res.status,200)
      bytes+=Buffer.byteLength(raw)
      if(activityOnly)assert.deepEqual(data,{events:[]})
      else{
        assert.ok(data.rides.some(r=>!r.mine&&r.start==="A"&&r.end==="B"))
        assert.ok(data.rides.every(r=>r.p.gid===group(i)))
      }
    }
    return {rps:Number((1000*n/(performance.now()-start)).toFixed(1)),avgBytes:Math.round(bytes/n)}
  }
  const workload={firstSearch:await measure("firstSearch",false,1),
    alerts:await measure("alerts",true,100),search:await measure("search",false,100)}
  // Use the same scoped fixture for an optional extended pilot. Keep
  // requests within quota by rotating accounts and rate-limiting rounds.
  const minutes=Number(process.env.WAYFOLK_SOAK_MINUTES||0)
  assert.ok(Number.isInteger(minutes)&&minutes>=0&&minutes<=30)
  if(minutes){
    const start=performance.now()
    do {
      const tick=performance.now()
      await Promise.all([measure("steadySearch",false,36),measure("steadyActivity",true,36)])
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,8000-(performance.now()-tick))))
    }while(performance.now()-start<minutes*60000)
    workload.elapsedMs=Math.round(performance.now()-start)
  }
  await call(null,reader(0));
  const writes = Array.from({length:12},(_,i)=>({
    i,key:crypto.randomUUID(),action:{...base,op:"post",activeId:group(i),time:"21:00"}
  }));
  // A single burst, without client retries. Include concurrent scoped readers.
  await Promise.all([
    ...writes.map(w=>call("burstWrite",w)),
    ...Array.from({length:12},(_,j)=>call("burstRead",reader(12+j))),
  ]);
  const beforeReplay = await readState(db);
  await Promise.all(writes.map(w=>call("replay",w)));
  const final = await readState(db);
  assert.deepEqual(final,beforeReplay);
  assert.equal(final.state.rides.length,seed.rides.length+writes.length);
  assert.equal(new Set(final.state.rides.map(r=>r.id)).size,final.state.rides.length);
  for (const w of writes)
    assert.equal(final.state.rides.filter(r=>r.owner===users[w.i] && r.time===w.action.time).length,1);
  assert.equal(await db.prepare("SELECT COUNT(*) AS n FROM community_records WHERE id GLOB 'receipt/*' AND id NOT GLOB 'receipt/search-*'").first("n"),writes.length);
  for (const [i,user] of users.entries()) {
    const body = await call("parityRead",reader(i));
    assert.deepEqual(body,JSON.parse(JSON.stringify(view(final.state,user))));
    assert.equal(body.rides.length,244);
  }
  const summary = {};
  for (const [label,values] of Object.entries(samples)) {
    values.sort((a,b)=>a.ms-b.ms);
    const percentile = p => Number(values[Math.ceil(values.length*p)-1].ms.toFixed(2));
    const conflicts = values.filter(v=>v.status===409).length;
    summary[label] = {attempts:values.length,ok:values.length-conflicts,conflicts,
      p50Ms:percentile(.5),p95Ms:percentile(.95)};
  }
  console.log(JSON.stringify({localD1:true,projected,accounts:users.length,groups:3,bursts:1,
    initialRides:seed.rides.length,finalRides:final.state.rides.length,parity:true,workload,summary}));
  // Guard local service latency separately from the hosted browser measurement.
  const result=budget("worker",samples.search.map(row=>row.ms))
  assert.ok(result.pass,"Local board search exceeded the service budget at "+result.p95+" ms")
} finally {
  await mf.dispose();
}
