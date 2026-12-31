import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { handleBoard, readState } from "../app/api/board/store.js";
import { sync } from "../app/directory.js";
import { day } from "../app/model.js";

const mf = new Miniflare({
  modules: true,
  script: "export default {}",
  d1Databases: ["DB"],
});

try {
  const db = await mf.getD1Database("DB");
  for (const f of readdirSync("drizzle").sort().filter(x => x.endsWith(".sql"))) {
    for (const sql of readFileSync("drizzle/" + f, "utf8").split("--> statement-breakpoint"))
      if (sql.trim()) await db.prepare(sql.trim()).run();
  }
  const seed = {
    users: {}, rides: [], links: [], flags: [],
    dir: ["g", "h"].map(id => ({
      id, type: "Club", co: "Fixture " + id, area: "Zone", aliases: [], status: "Approved",
    })),
  };
  for (const user of ["a", "b", "c", "d"]) {
    seed.users[user] = { name: "Synthetic " + user };
    seed.links.push({ id: user, user, gid: user === "d" ? "h" : "g", status: "Confirmed" });
  }
  sync(seed);
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(seed)).run();

  function intent(userId, action, key = crypto.randomUUID()) {
    return async (database = db) => {
      const req = new Request("https://example.test/api/board", {
        method: "POST",
        headers: { "x-wayfolk": "1", "Idempotency-Key": key },
        body: JSON.stringify(action),
      });
      const res = await handleBoard(req, database, { userId }, false);
      const body = await res.json();
      assert.ok(!JSON.stringify(body).includes(key));
      if (res.status === 409) assert.deepEqual(body, {code:"BOARD_CHANGED",error:"Another member just updated the board. Refresh before trying again."});
      else if (!res.ok) assert.deepEqual(Object.keys(body), ["error"]);
      return { status: res.status, body };
    };
  }

  // Pause the first write at D1's batch boundary until the second writer
  // has prepared its own commit. All queries and transactions run on real local D1.
  async function race(first, second) {
    const ready = Promise.withResolvers();
    let arrivals = 0;
    const barrier = {
      prepare: sql => db.prepare(sql),
      async batch(statements) {
        if (++arrivals === 2) ready.resolve();
        await ready.promise;
        return db.batch(statements);
      },
    };
    const timeout = setTimeout(() => ready.reject(Error("Only one writer reached D1")), 5000);
    try {
      return await Promise.all([first(barrier), second(barrier)]);
    } finally {
      clearTimeout(timeout);
    }
  }

  const post = {
    op: "post", activeId: "g", kind: "offer", limit: 0,
    start: "Stop A", end: "Stop B", point: "Gate", vehicle: "Car",
    cost: 0, date: day(1), time: "08:00",
  };
  const other = { ...post, activeId: "h", start: "Stop C", end: "Stop D" };
  const writers = [intent("a", post), intent("d", other)];
  const independent = await race(...writers);
  assert.deepEqual(independent.map(r => r.status).sort(), [200, 409]);
  assert.equal((await readState(db)).state.rides.length, 1);
  const failed = independent.findIndex(r => r.status === 409);
  assert.equal((await writers[failed]()).status, 200);
  for (const [i, writer] of writers.entries()) {
    const replay = await writer();
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.body.rides.map(r => r.start), [i ? other.start : post.start]);
  }
  const { state } = await readState(db);
  assert.equal(state.rides.length, 2);
  const { id } = state.rides.find(r => r.owner === "a");

  const duplicate = intent("a", { ...post, time: "14:00" });
  const replays = await race(duplicate, duplicate);
  assert.deepEqual(replays.map(r => r.status), [200, 200]);
  const ids = replays.map(r => r.body.rides.find(x => x.time === "14:00").id);
  assert.equal(ids[0], ids[1]);
  assert.equal((await readState(db)).state.rides.length, 3);

  const join = { op: "join", id, revision: 0, activeId: "g", from: post.start, to: post.end };
  const users = ["b", "c"];
  const contenders = users.map(u => intent(u, join));
  const outcomes = await race(...contenders);
  assert.deepEqual(outcomes.map(r => r.status).sort(), [200, 409]);
  const winner = outcomes.findIndex(r => r.status === 200);
  const loser = 1 - winner;
  assert.equal((await contenders[loser]()).status, 400);
  const approve = intent("a", { op: "approve", id, revision: 1 });
  assert.equal((await approve()).status, 200);
  const current = await contenders[winner]();
  assert.equal(current.status, 200);
  assert.equal(current.body.rides.find(r => r.id === id).status, "Confirmed");
  const final = (await readState(db)).state;
  const booked = final.rides.find(r => r.id === id);
  assert.equal(booked.guest, users[winner]);
  assert.equal(booked.revision, 2);
  assert.equal(final.users.a.activity.length, 1);
  assert.equal(final.users[users[winner]].activity.length, 1);
  assert.equal(final.users[users[loser]].activity?.length ?? 0, 0);
  for (const user of [users[loser], "d"]) {
    const read = await intent(user, { op: "read" })();
    assert.equal(read.status, 200);
    assert.ok(!JSON.stringify(read.body).includes(id));
    assert.ok(!JSON.stringify(read.body).includes(seed.users[users[winner]].name));
  }
  const leave = intent(users[winner], { op: "resign", lid: users[winner] });
  assert.equal((await leave()).status, 200);
  const afterExit = await contenders[winner]();
  assert.equal(afterExit.status, 200);
  assert.deepEqual(afterExit.body.rides, []);
  assert.ok(!JSON.stringify(afterExit.body).includes(seed.users.a.name));
  const reopened = (await readState(db)).state.rides.find(r => r.id === id);
  assert.equal(reopened.guest, undefined);
  assert.equal(reopened.revision, 3);
  console.log("D1 passed concurrent independent posts, retry, duplicate delivery, last seat and scoped replay.");
} finally {
  await mf.dispose();
}
