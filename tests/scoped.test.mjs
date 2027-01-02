import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { handleBoard, readState } from "../app/api/board/store.js";
import { day, view, update } from "../app/model.js";
import { sync } from "../app/directory.js";

function fixture() {
  const s = {
    users: {}, rides: [], links: [],
    dir: ["g", "h", "parent"].map(id => ({
      id, area: "Zone", type: "Club", co: id, status: "Approved",
      ...(id === "parent" ? {} : { parent: "parent" }),
    })),
    flags: [
      { id: "f", gid: "g", user: "a", reason: "Synthetic" },
      { id: "incident", user: "b", kind: "ride", rideId: "private", status: "Open" },
    ],
    invites: ["g","h"].map(gid => ({ gid, expires: Date.now() + 3600000, code: "test" })),
  };
  for (const user of ["a", "b", "c", "d", "e"]) {
    s.users[user] = { name: user, activity: [{ id: "history-" + user }] };
    s.links.push({
      id: user, user, gid: user === "d" ? "h" : "g", manager: user === "b",
      status: user === "e" ? "Pending" : "Confirmed",
      votes: user === "e" ? ["c"] : [], note: "note-" + user, code: "code-" + user,
    });
  }
  const post = (id, extra) => ({
    id, owner: "a", p: { gid: "g" }, date: day(1), time: "10:00", limit: 0, ...extra,
  });
  const remote = { owner: "d", p: { gid: "h" } };
  const held = { guest: "c", peer: { gid: "g" }, status: "Pending", pendingUntil: Date.now() };
  s.rides = [
    post("open"), post("private", remote), post("parent", { ...remote, limit: 5 }),
    post("nearby", { ...remote, limit: 1 }), post("archived", { archived: true }),
    post("past", { date: day(-1), time: "23:59" }), post("expired", held),
    post("confirmed", { ...held, status: "Confirmed" }),
    post("unknown", { date: "bad", time: "unknown" }),
  ];
  sync(s);
  return s;
}

function database(t, s, legacy = false) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const f of readdirSync("drizzle").sort().filter(f => f.endsWith(".sql")))
    sql.exec(readFileSync("drizzle/" + f, "utf8"));
  const put = sql.prepare("INSERT INTO community_records VALUES(?,?)");
  if (legacy) sql.prepare("INSERT INTO board VALUES(1,?,1)").run(JSON.stringify(s));
  else {
    put.run("head", "revision");
    put.run("receipt/other", "{}");
    for (const [id, profile] of Object.entries(s.users))
      put.run("users/" + id, JSON.stringify(profile));
    for (const type of ["dir","links","flags","invites","rides"])
      for (const row of s[type]) put.run(type + "/" + (row.id || row.gid), JSON.stringify(row));
  }
  return {
    sql, rows: [], calls: 0,
    prepare(query) {
      let params = [];
      const statement = sql.prepare(query);

      return {
        bind(...args) { params = args; return this; },
        all: () => {
          this.calls++;
          this.rows = statement.all(...params);
          return { results: this.rows };
        },
      };
    },
  };
}

async function compare(db, userId, admin = false) {
  const full = await readState(db);
  const bytes = rows => Buffer.byteLength(JSON.stringify(rows));
  const before = bytes(db.rows), calls = db.calls;
  const response = await handleBoard(new Request("https://example.test/api/board", {
    method: "POST", headers: { "x-wayfolk": "1" },
    body: JSON.stringify({ op: "read", admin: true, userId: "d" }),
  }), db, { userId }, admin);
  assert.equal(db.calls, calls + 1);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), JSON.parse(JSON.stringify(view(full.state, userId, admin))));
  return { before, after: bytes(db.rows) };
}

test("Read projection preserves roles, expiry, nearby discovery, endorsements and incidents", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2030-01-01T18:30:00Z") });
  const db = database(t, fixture());
  const changes = db.sql.prepare("SELECT total_changes() n").get().n;
  for (const user of ["a", "c", "d", "e", "unknown"]) await compare(db, user);
  await compare(db, "admin", true);
  await compare(db, "b");
  const records = new Map(db.rows.map(r => [r.id, r.payload]));
  for (const id of ["rides/private","rides/confirmed","rides/past","rides/archived",
    "flags/f","invites/h","users/d","receipt/other"]) assert.ok(!records.has(id), id);
  assert.ok(records.has("rides/expired"));
  assert.ok(records.has("flags/incident"));
  assert.deepEqual(JSON.parse(records.get("users/c")), { name: "c" });
  assert.ok(!records.get("links/d").includes("note-d"));
  assert.equal(db.sql.prepare("SELECT total_changes() n").get().n, changes);
});

test("Legacy reads do not migrate. Duplicate links, suspension and paused groups retain parity", async t => {
  const s = fixture();
  s.links.unshift({ ...s.links[1], id: "old", status: "Suspended", manager: false });
  assert.deepEqual(view(s,"b").rides,[]);
  assert.throws(()=>update(structuredClone(s),"b",{op:"join",activeId:"g",id:"open",from:"A",to:"B"}),/unavailable|available/);
  for (const legacy of [true, false]) {
    const db = database(t, s, legacy);
    await compare(db, "b");
    if (legacy) assert.deepEqual(db.rows.map(r => r.id), ["legacy"]);
  }
  s.dir[0].status = "Paused";
  await compare(database(t, s), "a");
});

test("Scoped response reduces SQLite transfer on a private-heavy synthetic board", async t => {
  const s = fixture();
  for (let i = 0; i < 1000; i++) s.rides.push({ ...s.rides[1], id: "hidden-" + i });
  const { before, after } = await compare(database(t, s), "a");
  t.diagnostic("Serialized rows in bytes, full " + before + ", scoped " + after);
  assert.ok(after < before / 10);
});

import {searchView,readView,boardRepository} from "../app/api/board/d1-board.ts"
import {privateBoard} from "../app/private-board.js"

function batchAdapter(db){
  return {
    prepare(sql){
      return {bind(...args){
        const params=Object.fromEntries(args.map((v,i)=>["?"+(i+1),v]))
        return ()=>{
          if(sql.includes("WITH"))db.plan=db.sql.prepare("EXPLAIN QUERY PLAN "+sql).all(params).map(x=>x.detail)
          db.rows=db.sql.prepare(sql).all(params)
          return {results:db.rows}
        }
      }}
    },
    batch:items=>items.map(run=>run())
  }
}
function unpack(rows,type){
  return rows.filter(r=>r.id==="@"+type).flatMap(r=>{
    const packet=JSON.parse(r.payload)
    assert.ok(packet.length<=64)
    return packet
  }).sort((a,b)=>a[0]-b[0]).map(pair=>pair[1])
}
test("Scheduled search keeps scoped projection and reduces transfer before ranking",async t=>{
  const s=fixture()
  const date=day(2)
  const base={...s.rides[0],date,start:"A",end:"B",kind:"offer",vehicle:"Bike",durationMinutes:40,cost:0}
  s.rides=Array.from({length:600},(_,i)=>({...base,id:"r"+i,time:String(i%12).padStart(2,"0")+":00"}))
  for(const time of ["09:29","09:30","10:30","10:31"])s.rides.push({...base,id:time,time})
  s.rides.push({...base,id:"previous",start:"hidden",via:"A",viaMinutes:20,time:"23:50",date:day(1)},
    {...base,id:"own",owner:"c",time:"19:00"},
    {...base,id:"joined",guest:"c",peer:{gid:"g"},time:"18:30",status:"Confirmed"},
    {...base,id:"other",owner:"d",p:{gid:"h"}},
    {...base,id:"full",occupied:[[0,1]]})
  const db=database(t,s)
  db.sql.prepare("INSERT INTO community_records VALUES (?,?)").run("trust/check",JSON.stringify({
    id:"check",kind:"driver",user:"a",status:"Approved",vehicle:"Bike",expires:Date.now()+864000000}))
  const api=batchAdapter(db)
  const viewer={userId:"c",admin:false,safety:false}
  const query={gid:"g",from:"A",to:"B",date,time:"10:00",kind:"offer"}
  const compareSearch=async (v,q)=>{
    const reference=await readView(db,v.userId,v.admin,v.safety,q.gid)
    const before=db.rows.filter(r=>r.id.startsWith("rides/")).length
    const scoped=await searchView(api,v,q.gid,q)
    const projected=privateBoard(scoped,q,true)
    assert.deepEqual(projected,privateBoard(reference,q,true))
    return {projected,before,ids:unpack(db.rows,"rides").map(r=>"rides/"+r.id)}
  }
  const {before,ids,projected}=await compareSearch(viewer,query)
  assert.equal(projected.rides.filter(r=>!r.mine&&!r.joined).length,20)
  assert.ok(ids.length<before/8)
  t.diagnostic("Ride rows "+before+" -> "+ids.length)
  for(const name of ["wf_direct_window","wf_via_group","wf_link_projection","wf_trust_projection"])assert.ok(db.plan.some(x=>x.includes(name)))
  for(const id of ["09:30","10:30","previous","own","joined"])assert.ok(ids.includes("rides/"+id))
  for(const id of ["09:29","10:31","other"])assert.ok(!ids.includes("rides/"+id))
  const midnight=await compareSearch(viewer,{...query,time:"00:10"})
  assert.ok(midnight.projected.rides.some(r=>r.id==="previous"&&r.start==="A"))
  for(const userId of ["b","e","d","unknown"])await compareSearch({...viewer,userId},query)
  await compareSearch({...viewer,admin:true,safety:true},query)
  // Compare the personal packet projection with an uncompressed, empty
  // discovery group. Shared, owned, guest and duplicate memberships survive.
  for(const userId of ["a","b","c","unknown"]){
    const plain=await readView(db,userId,false,false,"absent-group")
    const packed=await readView(db,userId,false,false,"")
    assert.deepEqual(packed,plain)
    assert.ok(db.rows.some(row=>row.id==="@links"))
  }
  const mine=await boardRepository(db,viewer,true).view()
  assert.deepEqual(privateBoard(mine,undefined,true),privateBoard(await readView(db,"c",false,false),undefined,true))
  db.sql.exec("UPDATE community_records SET payload=json_set(payload,'$.status','Left') WHERE id='links/c'")
  assert.equal((await compareSearch(viewer,query)).projected.rides.length,0)
  db.sql.exec("DROP INDEX wf_direct_window; DROP INDEX wf_via_group; DROP INDEX wf_link_projection; DROP INDEX wf_trust_projection")
  await compareSearch({...viewer,userId:"b"},query)
})

test("Scheduled reads keep duplicate link order, redact peers and enforce per-user quota",async t=>{
  const s=fixture()
  for(const ride of s.rides)ride.kind="offer"
  s.links.find(l=>l.user==="c").note="x".repeat(18000)
  s.links.push({id:"late",user:"a",gid:"g",status:"Left",note:"private"})
  const db=database(t,s),api=batchAdapter(db)
  const q={gid:"g",kind:"offer",from:"A",to:"B",date:day(1),time:"10:00"}
  const read=userId=>searchView(api,{userId,admin:false,safety:false},"g",q)
  const reference=await readView(db,"c",false,false,"g")
  for(let i=0;i<24;i++)assert.deepEqual(await read("c"),reference)
  const links=unpack(db.rows,"links").filter(r=>r.user==="a")
  assert.deepEqual(links,[
    {user:"a",gid:"g",status:"Confirmed"},{user:"a",gid:"g",status:"Left"}])
  assert.equal(await read("c"),null)
  assert.deepEqual(db.rows,[])
  assert.ok(await read("a"))
})
