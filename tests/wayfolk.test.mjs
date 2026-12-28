import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import {
  update,
  view,
  day,
  departure,
  stops,
  distance,
  hubs,
  futureDate,
} from "../app/model.js";
import { sync } from "../app/directory.js";
import { communityFeed, relevance } from "../app/feed.js";
import { readState, commitState, handleBoard } from "../app/api/board/store.js";

function fixture() {
  const users = {},
    links = [];
  for (const id of ["driver", "bob", "chen", "other"]) {
    users[id] = { name: id };
    links.push({
      id,
      user: id,
      gid: id === "other" ? "x" : "g",
      status: "Confirmed",
    });
  }
  const dir = ["Gopalan School", "BSH"].map((co, i) => ({
    id: i ? "x" : "g",
    co,
    type: i ? "Workplace" : "School",
    area: "Hoodi",
    aliases: [],
    status: "Approved",
  }));
  const s = { users, links, dir, flags: [], rides: [] };
  sync(s);
  return s;
}
const trip = () => ({
  op: "post",
  activeId: "g",
  start: "Gopalan School",
  via: "Hoodi",
  via2: "Marathahalli",
  end: "HSR Layout",
  date: day(1),
  time: "18:00",
  cost: 100,
  limit: 0,
  vehicle: "Bike",
  point: "Main gate",
  kind: "offer",
});
function posted(extra = {}) {
  const s = fixture();
  update(s, "driver", { ...trip(), ...extra });
  return s;
}
const join = (id, revision = 0) => ({
  op: "join",
  id,
  revision,
  activeId: "g",
  from: "Hoodi",
  to: "HSR Layout",
});
for (const [name, fields] of Object.entries({
  "calendar rollover": { date: "2099-02-29" },
  "invalid month": { date: "2099-13-01" },
  past: { date: day(-1) },
  "24 hour rollover": { time: "24:00" },
  "invalid minute": { time: "16:60" },
  "array time": { time: ["18:00"] },
  "missing pickup": { start: " " },
  "blank meeting point": { point: " " },
  "repeated stop": { via: " hSr   layout " },
  "missing first stop": { via: "" },
  "stops on request": { kind: "request" },
  "negative price": { cost: -1 },
  fraction: { cost: 1.5 },
  "coerced price": { cost: "100" },
  "over limit": { cost: 1000 },
  "missing coordinates": { limit: 3 },
  "invalid scope": { limit: 6 },
  "no parent": { limit: 5 },
  "invalid vehicle": { vehicle: "Either" },
  "forged group": { activeId: "x" },
  "invalid type": { kind: "ride" },
  oversize: { end: "a".repeat(51) },
}))
  test("Reject " + name, () => assert.throws(() => posted(fields)));
test("IST midnight and exact departure boundary", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2028-02-28T18:29:59Z"),
  });
  assert.equal(day(), "2028-02-28");
  assert.ok(futureDate("2028-02-29", "00:00"));
  t.mock.timers.tick(1000);
  assert.equal(day(), "2028-02-29");
  assert.ok(!futureDate(day(), "00:00"));
});
test("A double click cannot duplicate a trip", () => {
  const s = posted();
  assert.throws(
    () => update(s, "driver", { ...trip(), start: " GOPALAN   school " }),
    /already posted/,
  );
  assert.equal(s.rides.length, 1);
});
test("All pickup and drop pairs agree in feed and booking", () => {
  for (const [i, from] of stops(trip()).entries())
    for (const [j, to] of stops(trip()).entries()) {
      const s = posted(),
        { rides, me } = view(s, "bob");
      const results = communityFeed(rides, me.groups[0], {
        from,
        to,
        when: trip().date,
        tab: "offer",
        search: true,
        vehicle: "Any vehicle",
        memberships: me.groups,
      });
      assert.equal(results.length, Number(i < j));
      const send = () => update(s, "bob", { ...join(rides[0].id), from, to });
      if (i < j) send();
      else assert.throws(send);
    }
});
test("Location numbers stay distinct and local spellings match", () => {
  assert.equal(relevance("HSR Sector 1", "HSR Sector 10"), 0);
  assert.ok(relevance("Marathalli", "Marathahalli"));
  assert.ok(relevance("Goplaan", "Gopalan School"));
  assert.equal(relevance("school", "Gopalan School"), 0);
});
test("Live distance never relies on preset demo distances", () => {
  const a = { area: hubs[0] },
    b = { area: hubs[1] };
  assert.equal(distance(a, b), Infinity);
  Object.assign(a, { lat: 12, lng: 77 });
  Object.assign(b, { lat: 12.01, lng: 77 });
  assert.equal(distance(a, b), 1.2);
  assert.equal(distance(a, b), distance(b, a));
});
test("Own ride, outsider, forged community, and owner-only approval", () => {
  const s = posted(),
    id = s.rides[0].id;
  assert.deepEqual(view(s, "other").rides, []);
  for (const user of ["driver", "other"])
    assert.throws(() => update(s, user, join(id)));
  update(s, "bob", join(id));
  assert.deepEqual(view(s, "chen").rides, []);
  for (const op of ["approve", "cancel"])
    assert.throws(() => update(s, "bob", { op, id, revision: 1 }));
  assert.ok(!("guest" in view(s, "driver").rides[0]));
});
test("Replacement passenger requires a fresh approval and receives a private update", () => {
  const s = posted(),
    id = s.rides[0].id;
  update(s, "bob", join(id));
  update(s, "bob", { op: "leave", id, revision: 1 });
  update(s, "chen", join(id, 2));
  assert.throws(
    () => update(s, "driver", { op: "approve", id, revision: 1 }),
    /changed/,
  );
  update(s, "driver", { op: "approve", id, revision: 3 });
  assert.equal(s.rides[0].status, "Confirmed");
  assert.match(view(s, "chen").me.activity[0].message, /confirmed/);
  assert.throws(() => update(s, "driver", { op: "leave", id, revision: 4 }));
  update(s, "driver", { op: "cancel", id, revision: 4 });
  assert.match(view(s, "chen").me.activity[0].message, /cancelled/);
  assert.equal(s.rides.length, 0);
});
test("Confirmed trip frees competing seats, blocks double booking and keeps unrelated trips", () => {
  const s = posted(),
    id = s.rides[0].id;
  update(s, "bob", join(id));
  update(s, "chen", trip());
  update(s, "bob", join(s.rides[0].id));
  update(s, "driver", { op: "approve", id, revision: 1 });
  assert.equal(s.rides[0].guest, undefined);
  assert.throws(() => update(s, "bob", join(s.rides[0].id, 2)), /conflict/);
  assert.throws(() => update(s, "bob", trip()), /confirmed/);
  update(s, "bob", { ...trip(), date: day(2) });
});
test("Suspension releases a seat, rejoining cannot restore a stale booking", () => {
  const s = posted(),
    id = s.rides[0].id;
  update(s, "bob", join(id));
  for (const status of ["Suspended", "Confirmed"])
    update(
      s,
      "driver",
      { op: "member", lid: "bob", status, reason: "Review" },
      true,
    );
  assert.equal(s.rides[0].guest, undefined);
  assert.throws(() => update(s, "driver", { op: "approve", id, revision: 1 }));
  update(s, "driver", { op: "resign", lid: "driver" });
  assert.equal(view(s, "bob").rides.length, 0);
});
test("Departed rides remain history only for participants", (t) => {
  const s = posted(),
    id = s.rides[0].id;
  update(s, "bob", join(id));
  t.mock.timers.enable({ apis: ["Date"], now: departure(s.rides[0]) });
  assert.throws(
    () => update(s, "driver", { op: "approve", id, revision: 1 }),
    /departed/,
  );
  assert.ok(view(s, "bob").rides[0].past);
  assert.deepEqual(view(s, "chen").rides, []);
});

// Execute the actual migrations and production statements with a local D1-compatible adapter.
function database(t, legacy) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const f of readdirSync("drizzle")
    .sort()
    .filter((f) => f.endsWith(".sql")))
    sql.exec(readFileSync("drizzle/" + f, "utf8"));
  if (legacy)
    sql.prepare("INSERT INTO board VALUES(1,?,1)").run(JSON.stringify(legacy));
  return {
    sql,
    prepare(statement) {
      let args = [];
      return {
        bind(...params) {
          args = params;
          return this;
        },
        all() {
          return { results: sql.prepare(statement).all(...args) };
        },
        run() {
          return { meta: sql.prepare(statement).run(...args) };
        },
      };
    },
    async batch(queries) {
      sql.exec("BEGIN");
      try {
        const result = queries.map((q) => q.run());
        sql.exec("COMMIT");
        return result;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
const api = (db, userId, body, header = "1") =>
  handleBoard(
    new Request("https://example.test/api/board", {
      method: "POST",
      headers: { "x-wayfolk": header },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    db,
    userId && { userId },
    false,
  );
test("API rejects anonymous, malformed, oversized and forged admin requests", async (t) => {
  const db = database(t);
  assert.equal((await api(db, null, {})).status, 401);
  assert.equal((await api(db, "bob", {}, "")).status, 401);
  for (const body of [
    "{",
    "null",
    {},
    { op: "read", junk: "x".repeat(4100) },
    { op: "publish", admin: true, gid: "g" },
  ])
    assert.equal((await api(db, "bob", body)).status, 400);
  const res = await api(db, "bob", {
    op: "profile",
    name: "Bob",
    adult: true,
    admin: true,
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).admin, false);
  assert.match(res.headers.get("cache-control"), /no-store/);
});
for (const legacy of [true, false])
  test(
    "One seat, two competing requests " +
      (legacy ? "during migration" : "after migration"),
    async (t) => {
      const s = posted(),
        id = s.rides[0].id,
        db = database(t, s);
      if (!legacy) assert.ok(await commitState(db, await readState(db)));
      const responses = await Promise.all(
        ["bob", "chen"].map((user) => api(db, user, join(id))),
      );
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      const winner = responses[0].ok ? "bob" : "chen";
      const loser = winner === "bob" ? "chen" : "bob";
      assert.equal((await api(db, loser, join(id))).status, 400);
      const read = async (user) => (await api(db, user, { op: "read" })).json();
      assert.deepEqual((await read(loser)).rides, []);
      assert.equal((await read("driver")).rides[0].peer.name, winner);
      assert.equal(
        (await api(db, "driver", { op: "approve", id, revision: 1 })).status,
        200,
      );
      assert.equal((await read(winner)).rides[0].status, "Confirmed");
      assert.equal(
        (await api(db, "driver", { op: "cancel", id, revision: 2 })).status,
        200,
      );
      assert.deepEqual((await read(winner)).rides, []);
      assert.equal(
        db.sql.prepare("SELECT data FROM board").get().data,
        JSON.stringify(s),
      );
      assert.deepEqual((await readState(db)).state.links, s.links);
    },
  );
test("Failed write rolls back revision, activity and reservation together", async (t) => {
  const s = posted(),
    db = database(t, s);
  await commitState(db, await readState(db));
  const before = await readState(db);
  db.sql.exec(
    "CREATE TRIGGER fail BEFORE UPDATE ON community_records WHEN NEW.id LIKE 'rides/%' BEGIN SELECT RAISE(ABORT,'injected'); END",
  );
  await assert.rejects(api(db, "bob", join(s.rides[0].id)), /injected/);
  assert.deepEqual(await readState(db), before);
  db.sql.exec("DROP TRIGGER fail");
  assert.ok((await api(db, "bob", join(s.rides[0].id))).ok);
});
test("Parent can discover a subgroup post without exposing subgroup-only rides", () => {
  const s = fixture();
  s.dir[0].parent = "x";
  s.dir[1].area = "Campus";
  sync(s);
  update(s, "driver", { ...trip(), limit: 5 });
  update(s, "driver", { ...trip(), time: "18:15" });
  const { rides, me } = view(s, "other");
  assert.equal(rides.length, 1);
  const member = me.groups[0];
  for (const search of [true, false]) {
    const found = communityFeed(rides, member, {
      tab: "offer",
      limit: 0,
      vehicle: "Any vehicle",
      search,
      from: "Gopalan",
      to: "HSR",
      when: day(1),
      memberships: me.groups,
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].viaGroup.gid, "x");
  }
});
test("Request poster can decline a lift, approve another and dismiss only seen updates", () => {
  const s = posted({ kind: "request", vehicle: "Either", via: "", via2: "" });
  const id = s.rides[0].id;
  const lift = (revision) => ({
    ...join(id, revision),
    from: "Gopalan School",
  });
  update(s, "bob", lift(0));
  const first = s.users.driver.activity[0].id;
  update(s, "driver", { op: "leave", id, revision: 1 });
  assert.equal(view(s, "chen").rides.length, 1);
  update(s, "chen", lift(2));
  update(s, "driver", { op: "clearActivity", ids: [first] });
  assert.ok(s.users.driver.activity.length > 0);
  assert.ok(s.users.driver.activity.every((n) => n.id !== first));
  update(s, "driver", { op: "approve", id, revision: 3 });
  assert.equal(view(s, "chen").rides[0].status, "Confirmed");
  update(s, "chen", { op: "leave", id, revision: 4 });
  assert.equal(view(s, "bob").rides[0].status, undefined);
});

test("A post committed before a failed response read replays without a duplicate", async t=>{
  const db=database(t,fixture());
  await commitState(db,await readState(db));
  const key=crypto.randomUUID(), action=JSON.stringify(trip());
  const send=target=>handleBoard(new Request("https://example.test/api/board",{
    method:"POST",headers:{"x-wayfolk":"1","Idempotency-Key":key},body:action
  }),target,{userId:"driver"},false);
  let committed=false;
  const dropped={
    prepare(q){if(committed)throw Error("Response lost");return db.prepare(q)},
    async batch(q){const rows=await db.batch(q);committed=true;return rows}
  };
  await assert.rejects(send(dropped),/Response lost/);
  const before=await readState(db);
  assert.equal(before.state.rides.length,1);
  const response=await send(db);
  assert.equal(response.status,200);
  assert.equal((await response.json()).rides[0].id,before.state.rides[0].id);
  assert.deepEqual(await readState(db),before);
});

test("Concurrent requests merge owner notifications in order and enforce the 30-item cap",async t=>{
  const s=posted();
  update(s,"driver",{...trip(),time:"19:00"});
  s.users.driver.activity=Array.from({length:30},(_,id)=>({id}));
  const db=database(t,s);
  await commitState(db,await readState(db));
  const storedGroups=(await readState(db)).state.users.driver.groups;
  const responses=await Promise.all(["bob","chen"].map((user,i)=>api(db,user,join(s.rides[i].id))));
  assert.deepEqual(responses.map(r=>r.status),[200,200]);
  const {state}=await readState(db);
  const activity=state.users.driver.activity;
  assert.equal(activity.length,30);
  assert.deepEqual(activity.slice(0,2).map(n=>n.time).sort(),["18:00","19:00"]);
  assert.deepEqual(activity.slice(2),s.users.driver.activity.slice(0,28));
  assert.deepEqual(state.users.driver.groups,storedGroups);
});
