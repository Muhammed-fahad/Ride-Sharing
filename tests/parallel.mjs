// Force competing commands to prepare against the same migrated snapshot.
// Only scheduling is controlled. All SQL and response handling run locally.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { handleBoard, readState } from "../app/api/board/store.js";
import { sync } from "../app/directory.js";
import { day } from "../app/model.js";

const mf = new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]});
try {
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql"))) {
    for (const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  }
  const users = ["a","b","c","d","e","f","g","h","admin"];
  const seed = {
    users:Object.fromEntries(users.map(u=>[u,{name:u}])),
    links:users.map(user=>({user,id:user,gid:"team",status:"Confirmed"})),
    dir:[{id:"team",co:"Fixture",area:"Zone",type:"Club",aliases:[],status:"Approved"}],
    rides:[], flags:[],
  };
  sync(seed);
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(seed)).run();
  const snapshot = async () => (await readState(db)).state;
  const date = day(2);
  function command(userId,action,key=crypto.randomUUID()) {
    return async (database=db)=>{
      const req = new Request("https://example.test/api/board",{
        method:"POST",headers:{"x-wayfolk":"1","Idempotency-Key":key},body:JSON.stringify(action),
      });
      const res = await handleBoard(req,database,{userId},userId==="admin");
      const body = await res.json();
      if (res.status===409 && body.code!=="BOARD_CHANGED") assert.match(body.error,/different action/);
      return {status:res.status,body};
    };
  }
  const post = (who,time)=>command(who,{op:"post",kind:"offer",limit:0,activeId:"team",
    vehicle:"Car",date,time,start:"A",end:"B",point:"Gate",cost:0});
  const join = (who,id,key)=>command(who,{op:"join",id,activeId:"team",revision:0,from:"A",to:"B"},key);
  const approve = (who,id)=>command(who,{op:"approve",id,revision:1});
  const ride = async (who,time)=>{
    const matches=(await snapshot()).rides.filter(r=>r.owner===who && r.time===time);
    assert.equal(matches.length,1);
    return matches[0];
  };
  async function ok(run) {
    const res=await run();
    assert.equal(res.status,200);
    return res.body;
  }
  async function race(first,second) {
    const ready = Promise.withResolvers(), committed = Promise.withResolvers();
    const timer=setTimeout(()=>ready.reject(Error("Both writes must reach D1")),10000);
    let arrivals=0;
    function client(index) {
      let initial=true;
      return {prepare:sql=>db.prepare(sql),async batch(stmts){
        if (!initial) return db.batch(stmts);
        initial=false;
        if (++arrivals===2) ready.resolve();
        await ready.promise;
        if (index===1) await committed.promise;
        try {return await db.batch(stmts);}
        finally {if (!index) committed.resolve();}
      }};
    }
    try {
      const responses=await Promise.all([first(client(0)),second(client(1))]);
      assert.equal(arrivals,2);
      return responses.map(r=>r.status);
    } finally { clearTimeout(timer); }
  }
  async function conflict(first,second) {
    const [winner,loser]=await race(first,second);
    assert.equal(winner,200);
    assert.ok([400,409].includes(loser));
    assert.equal((await second()).status,400);
  }

  await ok(command("a",{op:"profile",name:"a",adult:true}));
  assert.ok((await readState(db)).original.has("head"));
  assert.deepEqual(await race(post("a","08:00"),post("b","08:00")),[200,200]);
  const first=(await ride("a","08:00")).id, second=(await ride("b","08:00")).id;
  assert.deepEqual(await race(join("c",first),join("d",second)),[200,200]);
  assert.equal((await ride("a","08:00")).guest,"c");
  assert.equal((await ride("b","08:00")).guest,"d");
  await conflict(post("e","09:00"),post("e","09:00"));
  const last=(await ride("e","09:00")).id;
  await conflict(join("f",last),join("g",last));
  assert.equal((await ride("e","09:00")).guest,"f");

  const once=post("a","10:00");
  assert.deepEqual(await race(once,once),[200,200]);
  const id=(await ride("a","10:00")).id;
  const respond=join("b",id);
  assert.deepEqual(await race(respond,respond),[200,200]);
  await ok(approve("a",id));
  const before=await snapshot();
  for (const run of [once,respond])
    assert.equal((await ok(run)).rides.find(r=>r.id===id).status,"Confirmed");
  assert.deepEqual(await snapshot(),before);

  // Two reservations update the same owner's activity without losing notifications.
  await ok(post("e","12:00"));
  await ok(post("e","13:00"));
  const x=(await ride("e","12:00")).id,y=(await ride("e","13:00")).id;
  const next=join("c",y);
  const [success,shared]=await race(join("b",x),next);
  assert.equal(success,200);
  assert.equal(shared,200);
  const notices=(await snapshot()).users.e.activity;
  assert.deepEqual(notices.map(n=>n.time).sort(),["09:00","12:00","13:00"]);
  assert.equal(new Set(notices.map(n=>n.id)).size,3);

  // Identical keys cannot authorize different actions, even on distinct rides.
  await ok(post("a","14:00"));
  await ok(post("b","14:00"));
  const sharedKey=crypto.randomUUID();
  const one=join("c",(await ride("a","14:00")).id,sharedKey);
  const two=join("c",(await ride("b","14:00")).id,sharedKey);
  const attempts=[];
  assert.deepEqual(await race(one,async client=>{
    const res=await two(client);
    attempts.push(res);
    return res;
  }),[200,409]);
  assert.match(attempts[0].body.error,/different action/);
  assert.match((await two()).body.error,/different action/);
  await ok(one);
  assert.equal((await ride("a","14:00")).guest,"c");
  assert.equal((await ride("b","14:00")).guest,undefined);
  assert.ok(!(await snapshot()).users.b.activity.some(n=>n.time==="14:00"));

  await ok(post("a","15:00"));
  await ok(post("b","15:30"));
  const left=(await ride("a","15:00")).id,right=(await ride("b","15:30")).id;
  await ok(join("d",left));
  await ok(join("d",right));
  await conflict(approve("a",left),approve("b",right));
  assert.equal((await ride("a","15:00")).status,"Confirmed");
  assert.equal((await ride("b","15:30")).guest,undefined);

  const suspend=lid=>command("admin",{op:"member",lid,status:"Suspended",reason:"Fixture"});
  await conflict(suspend("h"),post("h","17:00"));
  assert.ok(!(await snapshot()).rides.some(r=>r.owner==="h"));
  const publish=post("g","17:00"), revoke=suspend("g");
  const [posted,revoked]=await race(publish,revoke);
  assert.equal(posted,200);
  if (revoked===409) await ok(revoke);
  else assert.equal(revoked,200);
  assert.ok((await ride("g","17:00")).archived);
  assert.deepEqual((await ok(publish)).rides,[]);
  for (const u of ["g","h"])
    assert.equal((await snapshot()).links.find(l=>l.user===u).status,"Suspended");
  console.log("D1 parallel posts, joins, duplicate prevention, seat contention, replay, shared notifications, overlapping approvals and suspension in both orders passed.");
} finally {await mf.dispose();}
