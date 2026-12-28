import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleBoard, readState } from "../app/api/board/store.js";

function connect(path) {
  const sql = new DatabaseSync(path);
  return {
    sql,
    prepare(statement) {
      const query = sql.prepare(statement);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        all() { return { results: query.all(...args) }; },
        run() { return { meta: query.run(...args) }; },
      };
    },
    async batch(commands) {
      sql.exec("BEGIN");
      try {
        const results = commands.map((q) => q.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "wayfolk-test-"));
  const path = join(dir, "board.sqlite");
  const a = connect(path);
  for (const f of readdirSync("drizzle").sort().filter((f) => f.endsWith(".sql")))
    a.sql.exec(readFileSync("drizzle/" + f, "utf8"));
  const b = connect(path);
  t.after(() => {
    a.sql.close();
    b.sql.close();
    rmSync(dir, { recursive: true });
  });
  return [a, b];
}

const profile = (name) => ({ op: "profile", name, adult: true });
function send(db, key, action, userId = "account-a") {
  return handleBoard(new Request("https://example.test/api/board", {
    method: "POST",
    headers: { "x-wayfolk": "1", "Idempotency-Key": key },
    body: JSON.stringify(action),
  }), db, { userId }, false);
}
const receipts = (db) => db.sql.prepare(
  "SELECT id,payload FROM community_records WHERE id GLOB 'receipt/*'",
).all();

test("Retry across connections preserves newer state and isolates accounts", async (t) => {
  const [a, b] = fixture(t), key = crypto.randomUUID();
  assert.equal((await send(a, key, profile("First"))).status, 200);
  assert.equal((await send(a, crypto.randomUUID(), profile("Second"))).status, 200);
  const before = await readState(a);
  const repeated = await send(b, key, profile("First"));
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).me.name, "Second");
  assert.equal((await send(b, key, profile("Third"))).status, 409);
  assert.deepEqual(await readState(a), before);
  assert.equal((await send(b, key, profile("Third"), "account-b")).status, 200);
  assert.equal(receipts(a).length, 3);
  assert.doesNotMatch(JSON.stringify(receipts(a)), /First|Second|Third|account-|profile/);
  assert.ok(!JSON.stringify(receipts(a)).includes(key));
  assert.ok(![...before.original.keys()].some((k) => k.startsWith("receipt/")));
});

function synchronize(a, b) {
  // Force both readers to observe the same empty board before either batch.
  const wait = Promise.withResolvers();
  let arrived = 0;
  for (const db of [a, b]) {
    const batch = db.batch.bind(db);
    db.batch = async (commands) => {
      if (++arrived === 2) wait.resolve();
      await wait.promise;
      return batch(commands);
    };
  }
  return () => arrived;
}

test("Concurrent identical attempts resolve as one commit on independent connections", async (t) => {
  const [a, b] = fixture(t), key = crypto.randomUUID();
  const count = synchronize(a, b);
  const results = await Promise.all([a, b].map(db => send(db, key, profile("First"))));
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.equal(receipts(a).length, 1);
  assert.equal(count(), 2);
});

test("A losing writer leaves no false receipt and can retry its own key", async (t) => {
  const clients = fixture(t);
  const attempts = clients.map((db, i) => {
    const key = crypto.randomUUID();
    return () => send(db, key, profile("Test"), "user-" + i);
  });
  synchronize(...clients);
  const statuses = (await Promise.all(attempts.map(run => run()))).map(r => r.status);
  assert.deepEqual([...statuses].sort(), [200, 409]);
  assert.equal(receipts(clients[0]).length, 1);
  assert.equal((await attempts[statuses.indexOf(409)]()).status, 200);
  assert.equal(receipts(clients[0]).length, 2);
  assert.equal(Object.keys((await readState(clients[1])).state.users).length, 2);
});

test("Validation failures and aborted receipts leave no state or key behind", async (t) => {
  const [a, b] = fixture(t), key = crypto.randomUUID();
  assert.equal((await send(a, "bad", profile("First"))).status, 400);
  assert.equal((await send(a, key, profile(""))).status, 400);
  a.sql.exec(`CREATE TRIGGER stop BEFORE INSERT ON community_records
    WHEN NEW.id GLOB 'receipt/*' BEGIN SELECT RAISE(ABORT,'injected'); END`);
  await assert.rejects(send(a, key, profile("First")), /injected/);
  assert.equal(a.sql.prepare("SELECT count(*) AS n FROM community_records").get().n, 0);
  a.sql.exec("DROP TRIGGER stop");
  assert.equal((await send(b, key, profile("Second"))).status, 200);
});

test("Receipt retention ends at 24 hours and cleanup is lazy", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2030, 0, 1) });
  const [a, b] = fixture(t), key = crypto.randomUUID();
  await send(a, key, profile("First"));
  await send(a, crypto.randomUUID(), profile("Second"));
  t.mock.timers.tick(86400000 - 1);
  assert.equal((await send(b, key, profile("Third"))).status, 409);
  t.mock.timers.tick(1);
  assert.equal((await send(b, key, profile("Third"))).status, 200);
  assert.equal(receipts(a).length, 1);
});
