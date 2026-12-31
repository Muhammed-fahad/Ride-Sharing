// Real board handler and local D1. Hold both batches at a barrier so each
// driver validates the same unclaimed request before either writes.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {Miniflare} from "./local-runtime.mjs";
import {handleBoard,readState} from "../app/api/board/store.js";
import {sync} from "../app/directory.js";
import {day} from "../app/model.js";

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]});
try {
  const db=await mf.getD1Database("DB");
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql"))){
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql.trim()).run();
  }
  const ids=["passenger","driverA","driverB","outsider"];
  const seed={
    users:Object.fromEntries(ids.map(user=>[user,{name:user}])),
    links:ids.map(user=>({user,id:user,gid:user==="outsider"?"other":"team",status:"Confirmed"})),
    dir:["team","other"].map(id=>({id,co:id,area:"Zone",type:"Club",aliases:[],status:"Approved"})),
    rides:[],flags:[],
  };
  sync(seed);
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(seed)).run();
  const run=(userId,action,key=crypto.randomUUID())=>async(database=db)=>{
    const req=new Request("https://example.test/api/board",{
      method:"POST",headers:{"x-wayfolk":"1","Idempotency-Key":key},body:JSON.stringify(action)
    });
    const res=await handleBoard(req,database,{userId},false);
    assert.equal(res.headers.get("cache-control"),"private, no-store");
    return {status:res.status,body:await res.json()};
  };
  async function ok(command){
    const {status,body}=await command();
    assert.equal(status,200,body.error);
    return body;
  }
  const read=user=>run(user,{op:"read"});
  const start="Synthetic pickup",end="Synthetic drop";
  const post=run("passenger",{op:"post",kind:"request",vehicle:"Either",limit:0,activeId:"team",
    start,end,date:day(1),time:"17:42",cost:5,point:"Gate",pins:[[0.005123,0.008234],null]});
  const {rides}=await ok(post);
  assert.equal(rides.length,1);
  const {id,pins}=rides[0];
  assert.deepEqual(pins,[[0.005,0.008],null]);
  assert.deepEqual((await ok(post)).rides,rides);
  for(const user of ["driverA","driverB"]){
    const [visible]= (await ok(read(user))).rides;
    assert.equal(visible.id,id);
    assert.deepEqual(visible.pins,pins);
    assert.equal(visible.kind,"request");
  }
  // Even if a nonstandard client includes its device position in the reply,
  // only public passenger pins belong in the persisted ride or board views.
  const join=(user,activeId="team",ride=id,revision=0)=>run(user,{op:"join",id:ride,revision,activeId,
    from:start,to:end,driverLocation:[0.011789,0.009876]});
  const hidden=await ok(read("outsider"));
  assert.deepEqual(hidden.rides,[]);
  assert.ok(!JSON.stringify(hidden).includes(start));
  const missing=await join("outsider","other","absent")();
  assert.equal(missing.status,400);
  for(const group of ["team","other"])assert.deepEqual(await join("outsider",group)(),missing);

  let arrivals=0;
  const ready=Promise.withResolvers();
  const barrier={
    prepare:sql=>db.prepare(sql),
    async batch(stmts){
      if(++arrivals===2)ready.resolve();
      await ready.promise;
      return db.batch(stmts);
    }
  };
  const drivers=["driverA","driverB"];
  const attempts=drivers.map(user=>join(user));
  const timer=setTimeout(()=>ready.reject(Error("Drivers failed to reach the write barrier")),20000);
  let results;
  try {results=await Promise.all(attempts.map(command=>command(barrier)));}
  finally {clearTimeout(timer);}
  assert.equal(arrivals,2);
  const winner=results.findIndex(result=>result.status===200);
  assert.ok(winner>=0);
  const loser=1-winner;
  assert.equal(results[loser].status,409);
  assert.equal(results[loser].body.code,"BOARD_CHANGED");
  assert.equal((await attempts[loser]()).status,400);
  assert.deepEqual((await ok(read(drivers[loser]))).rides,[]);
  const snapshot=async()=>(await readState(db)).state;
  const pending=await snapshot();
  assert.equal(pending.rides.length,1);
  assert.equal(pending.rides[0].status,"Pending");
  assert.equal(pending.rides[0].guest,drivers[winner]);
  assert.equal(pending.users.passenger.activity.length,1);
  assert.equal((await ok(attempts[winner])).rides[0].joined,true);
  assert.deepEqual(await snapshot(),pending);
  const approval={op:"approve",id,revision:1};
  assert.equal((await run(drivers[winner],approval)()).status,400);
  const approve=run("passenger",approval);
  const [confirmed]=(await ok(approve)).rides;
  assert.equal(confirmed.status,"Confirmed");
  assert.equal(confirmed.revision,2);
  const final=await snapshot();
  for(const cmd of [attempts[winner],approve,post])assert.equal((await ok(cmd)).rides[0].status,"Confirmed");
  assert.deepEqual(await snapshot(),final);
  assert.deepEqual((await ok(read("outsider"))).rides,[]);
  assert.equal(final.users[drivers[winner]].activity.length,1);
  assert.deepEqual(final.rides[0].pins,pins);
  assert.doesNotMatch(JSON.stringify(confirmed),/driverLocation|0\.011789|0\.009876/);
  const records=await db.prepare("SELECT payload FROM community_records").all();
  assert.doesNotMatch(JSON.stringify(records.results),/0\.005123|0\.008234|driverLocation|0\.011789|0\.009876/);
  // A withdrawal reopens the seat, but cannot resurrect a stale response.
  const leave=run(drivers[winner],{op:"leave",id,revision:2});
  const [reopened]=(await ok(leave)).rides;
  assert.equal(reopened.revision,3);
  assert.equal(reopened.status,undefined);
  assert.equal((await attempts[loser]()).status,400);
  const respond=(index,revision)=>join(drivers[index],"team",id,revision);

  // Simulate validation before a queued batch crosses a deadline. Only the
  // application clock moves. Miniflare's D1 clock remains independent.
  const staleClock=async command=>{
    const clock=Date.now;
    Date.now=()=>clock()-20*60000;
    try {return await command();}
    finally {Date.now=clock;}
  };
  const recordsNow=async()=>(await db.prepare("SELECT id,payload FROM community_records ORDER BY id").all()).results;
  const openRows=await recordsNow();
  const retry=respond(loser,3);
  assert.equal((await staleClock(retry)).status,409);
  assert.deepEqual(await recordsNow(),openRows);
  assert.equal((await ok(retry)).rides[0].revision,4);

  // D1 must reject a late approval even when the worker clock looks valid.
  await db.prepare("UPDATE community_records SET payload=json_set(payload,'$.pendingUntil',?) WHERE id=?")
    .bind(Date.now()-60000,"rides/"+id).run();
  const expiredRows=await recordsNow();
  const late=run("passenger",{op:"approve",id,revision:4,pendingUntil:Date.now()+999999});
  assert.equal((await staleClock(late)).status,409);
  assert.deepEqual(await recordsNow(),expiredRows);
  assert.equal((await late()).status,400);
  const [rematch]=(await ok(read(drivers[winner]))).rides;
  assert.equal(rematch.revision,5);
  assert.equal(rematch.status,undefined);
  assert.equal(rematch.peer,undefined);
  assert.deepEqual((await ok(read("outsider"))).rides,[]);
  assert.equal((await respond(winner,3)()).status,400);
  const replacement=respond(winner,5);
  const [held]=(await ok(replacement)).rides;
  assert.equal(held.revision,6);
  assert.equal(held.status,"Pending");
  assert.deepEqual((await ok(retry)).rides,[]);
  assert.equal((await late()).status,400);
  assert.equal((await snapshot()).users.passenger.activity.filter(n=>n.id==="expiry/"+id+"/4").length,1);

  // Lost response followed by cancellation and a retry. No request, notice,
  // or response may be recreated even if the original join is replayed.
  const cancel=run("passenger",{op:"cancel",id,revision:6});
  assert.deepEqual((await ok(cancel)).rides,[]);
  const cancelled=await recordsNow();
  for(const cmd of [replacement,cancel,leave,approve,retry,post])
    assert.deepEqual((await ok(cmd)).rides,[]);
  assert.equal((await respond(loser,6)()).status,400);
  assert.deepEqual(await recordsNow(),cancelled);
  console.log("D1 dispatch deadlines, withdrawal, expiry, rematching and cancellation during replay passed.");
  console.log("D1 passenger request, coarse pickup, hidden audience, concurrent driver responses, passenger-only approval and replay passed.");
} finally {
  await mf.dispose();
}
