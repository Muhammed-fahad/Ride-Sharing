import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { handleBoard, readState } from "../app/api/board/store.js";
import { sync } from "../app/directory.js";
import { discover } from "../app/feed.js";
import { day, view } from "../app/model.js";

// Isolated synthetic accounts at the handler boundary. No external login or travel.
const accounts = ["poster", "guest", "outsider", "steward", "admin"];
const seed = {
  users: {}, links: [], rides: [], flags: [],
  dir: ["g", "h"].map(id => ({
    id, type: "Club", co: "Club " + id, status: "Approved", area: "Zone", aliases: [],
  })),
};
for (const user of accounts) {
  const gid = ["outsider", "admin"].includes(user) ? "h" : "g";
  seed.users[user] = { name: "Synthetic " + user };
  seed.links.push({ id: user, user, gid, manager: user === "steward", status: "Confirmed" });
}
sync(seed);

async function migrate(db) {
  for (const f of readdirSync("drizzle").sort().filter(x => x.endsWith(".sql"))) {
    const sql = readFileSync("drizzle/" + f, "utf8");
    for (const stmt of sql.split("--> statement-breakpoint"))
      if (stmt.trim()) await db.prepare(stmt.trim()).run();
  }
}

// One consistent D1 batch including legacy source, head and retry receipts.
// Preserve insertion order because the board can contain duplicate membership links.
async function snapshot(db) {
  const [legacy, records] = await db.batch([
    db.prepare("SELECT id,data,version FROM board ORDER BY id"),
    db.prepare("SELECT id,payload FROM community_records ORDER BY rowid"),
  ]);
  return { legacy: legacy.results, records: records.results };
}

async function restore(db, copy) {
  assert.deepEqual(await snapshot(db), { legacy: [], records: [] });
  await db.batch([
    ...copy.legacy.map(r => db.prepare("INSERT INTO board(id,data,version) VALUES(?,?,?)")
      .bind(r.id, r.data, r.version)),
    ...copy.records.map(r => db.prepare("INSERT INTO community_records(id,payload) VALUES(?,?)")
      .bind(r.id, r.payload)),
  ]);
  assert.deepEqual(await snapshot(db), copy);
}

async function call(db, userId, action = { op: "read" }, expected = 200, key = crypto.randomUUID()) {
  const req = new Request("https://example.test/api/board", {
    method: "POST", headers: { "x-wayfolk": "1", "Idempotency-Key": key },
    body: JSON.stringify(action),
  });
  const res = await handleBoard(req, db, { userId }, userId === "admin");
  assert.equal(res.status, expected, userId + " " + action.op);
  const body = await res.json();
  if (!res.ok) assert.deepEqual(Object.keys(body), ["error"]);
  return body;
}

async function verifyScopes(db) {
  const { state } = await readState(db);
  const result = {};
  for (const id of accounts) {
    const actual = await call(db, id);
    const full = view(state, id, id === "admin");
    assert.deepEqual(actual, JSON.parse(JSON.stringify(full)), id + " projection mismatch");
    result[id] = actual;
  }
  return result;
}

const mf = new Miniflare({
  modules: true, script: "export default {}", d1Databases: ["SOURCE", "RECOVERY"],
});
try {
  const db = await mf.getD1Database("SOURCE");
  const recovery = await mf.getD1Database("RECOVERY");
  await migrate(db);
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(seed)).run();
  const post = {
    op: "post", kind: "offer", activeId: "g", limit: 0, vehicle: "Car", cost: 0,
    date: day(1), time: "09:00", durationMinutes: 60, viaMinutes: 15, detourMinutes: 5,
    start: "Alpha", via: "Beta", end: "Gamma", point: "Gate",
  };
  const { rides: [{ id }] } = await call(db, "poster", post);
  const open = await verifyScopes(db);
  assert.deepEqual(open.outsider.rides, []);
  const [segment] = discover(open.guest.rides, open.guest.me.groups[0], {
    groupId: "g", tab: "offer", vehicle: "Car", when: post.date, search: true,
    from: post.via, to: post.end, exactFrom: true, exactTo: true,
  }).rides;
  assert.equal(segment.id, id);
  assert.equal(segment.pickupOffset, 15);
  assert.equal(segment.detourMinutes, 5);
  const join = { op: "join", activeId: "g", id, revision: 0, from: segment.pickup, to: segment.drop };
  await call(db, "outsider", join, 400);
  const pending = await call(db, "guest", join);
  assert.equal(pending.rides[0].status, "Pending");
  const approved = await call(db, "poster", { op: "approve", id, revision: 1 });
  assert.equal(approved.rides[0].status, "Confirmed");
  assert.equal(approved.rides[0].from, post.via);

  const report = { op: "reportRide", id, category: "Unsafe pickup" };
  const key = crypto.randomUUID();
  const filed = await call(db, "guest", report, 200, key);
  const [{ id: fid, status }] = filed.incidents;
  assert.equal(status, "Open");
  await call(db, "outsider", report, 400, key);
  const review = { op: "reviewIncident", fid, status: "Reviewing" };
  const resolve = { ...review, status: "Resolved", outcome:"Action taken" };
  await call(db, "steward", { ...review, admin: true }, 400);
  await call(db, "admin", resolve, 400);
  await call(db, "admin", review);
  const before = await verifyScopes(db);
  for (const user of ["poster", "outsider", "steward"]) {
    assert.deepEqual(before[user].incidents, []);
    assert.ok(!JSON.stringify(before[user]).includes(fid));
  }
  for (const user of ["outsider", "steward", "admin"]) {
    assert.deepEqual(before[user].rides, []);
    assert.ok(!JSON.stringify(before[user]).includes(post.via));
  }
  assert.ok(!JSON.stringify(before.outsider).includes(id));
  assert.equal(before.admin.incidents[0].mine, false);
  assert.equal(before.guest.incidents[0].status, "Reviewing");

  const copy = await snapshot(db);
  const start = performance.now();
  await migrate(recovery);
  await restore(recovery, copy);
  assert.deepEqual(await verifyScopes(recovery), before);
  const elapsed = Math.round(performance.now() - start);
  assert.deepEqual(await call(recovery, "guest", report, 200, key), before.guest);
  assert.deepEqual(await snapshot(recovery), copy);
  await call(recovery, "admin", resolve);
  const after = await verifyScopes(recovery);
  assert.equal(after.guest.incidents[0].status, "Resolved");
  assert.deepEqual(await call(recovery, "guest", report, 200, key), after.guest);
  assert.equal(after.guest.incidents.length, 1);
  assert.deepEqual(await snapshot(db), copy);
  assert.equal((await call(db, "guest")).incidents[0].status, "Reviewing");
  const issue={op:"invite",gid:"g"}
  const [original]=(await call(recovery,"steward",issue)).invites
  assert.ok(original.ref)
  assert.deepEqual((await call(recovery,"guest")).invites,[])
  await call(recovery,"guest",{op:"revokeInvite",gid:"g",ref:original.ref,admin:true},400)
  const [fresh]=(await call(recovery,"steward",{...issue,ref:original.ref})).invites
  assert.notEqual(original.ref,fresh.ref)
  await call(recovery,"steward",{op:"revokeInvite",gid:"g",ref:original.ref},400)
  const withdrawal={op:"revokeInvite",gid:"g",ref:fresh.ref}
  const attempt=crypto.randomUUID()
  await call(recovery,"steward",withdrawal,200,attempt)
  const [latest]=(await call(recovery,"steward",issue)).invites
  assert.deepEqual((await call(recovery,"steward",withdrawal,200,attempt)).invites,[latest])
  await call(recovery,"outsider",{op:"apply",gid:"g",invite:fresh.code,note:"Test"},400)
  assert.deepEqual((await call(recovery,"steward")).invites,[latest])
  console.log("Manager revocation, stale invites and replay isolation passed")
  console.log("Local D1 pilot passed pickup, role checks, report, review, restore, resolution and replay.");
  console.log("Recovery migration, restore and five account checks:", elapsed, "ms for",
    copy.records.length, "records plus legacy source.");
} finally {
  await mf.dispose();
}
