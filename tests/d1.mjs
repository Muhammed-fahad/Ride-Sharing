import { Miniflare } from "./local-runtime.mjs";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { handleBoard, readState, commitState } from "../app/api/board/store.js";
import { day } from "../app/model.js";
import { sync } from "../app/directory.js";

const mf = new Miniflare({
  modules: true,
  script: "export default {}",
  d1Databases: ["DB"],
});
try {
  const db = await mf.getD1Database("DB");
  for (const f of readdirSync("drizzle")
    .sort()
    .filter((x) => x.endsWith(".sql"))) {
    for (const stmt of readFileSync("drizzle/" + f, "utf8").split(
      "--> statement-breakpoint",
    ))
      if (stmt.trim()) await db.prepare(stmt.trim()).run();
  }
  const s = {
    users: {},
    rides: [],
    dir: [
      {
        id: "g",
        co: "Gopalan School",
        type: "School",
        area: "Hoodi",
        aliases: [],
        status: "Approved",
      },
    ],
    links: [],
    flags: [],
  };
  for (const id of ["a", "b", "c"]) {
    s.users[id] = { name: id };
    s.links.push({ user: id, id, gid: "g", status: "Confirmed" });
  }
  sync(s);
  await db
    .prepare("INSERT INTO board VALUES(1,?,1)")
    .bind(JSON.stringify(s))
    .run();
  const call = (userId, action) =>
    handleBoard(
      new Request("https://example.test/api/board", {
        method: "POST",
        headers: { "x-wayfolk": "1" },
        body: JSON.stringify(action),
      }),
      db,
      { userId },
      false,
    );
  const from = "Gopalan School",
    to = "HSR Layout";
  const a = await call("a", {
    op: "post",
    activeId: "g",
    start: from,
    end: to,
    date: day(1),
    time: "18:00",
    cost: 100,
    limit: 0,
    vehicle: "Bike",
    point: "Gate",
    kind: "offer",
  });
  assert.equal(a.status, 200);
  const { id } = (await a.json()).rides[0];
  const stale = await readState(db);
  const responses = await Promise.all(
    ["b", "c"].map((u) => call(u, { op: "join", id, from, to, activeId: "g" })),
  );
  assert.equal(responses.filter((x) => x.ok).length, 1);
  assert.ok(responses.every((x) => [200, 400, 409].includes(x.status)));
  stale.state.rides = [];
  assert.equal(await commitState(db, stale), false);
  assert.equal(
    (await call("a", { op: "approve", id, revision: 1 })).status,
    200,
  );
  const winner = responses[0].ok ? "b" : "c";
  assert.equal(
    (await (await call(winner, { op: "read" })).json()).rides[0].status,
    "Confirmed",
  );
  assert.equal(
    (await call("a", { op: "cancel", id, revision: 2 })).status,
    200,
  );
  assert.equal((await readState(db)).state.rides.length, 0);
  console.log(
    "Local D1 passed migration, simultaneous requests, stale write, approval and cancellation",
  );
} finally {
  await mf.dispose();
}
