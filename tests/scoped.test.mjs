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
      const db = this;
      return {
        bind(...args) { params = args; return this; },
        all() {
          db.calls++;
          db.rows = statement.all(...params);
          return { results: db.rows };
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
