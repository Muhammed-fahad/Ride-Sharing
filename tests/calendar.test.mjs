import test from "node:test";
import assert from "node:assert/strict";
import { update, view } from "../app/model.js";
import { sync } from "../app/directory.js";

const minute = 60000;
const today = "2030-12-31";
const tomorrow = "2031-01-01";

function board(t) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse(today + "T21:00:00+05:30") });
  const users = {}, links = [];
  for (const id of ["a", "b", "c", "d", "outside"]) {
    users[id] = { name: "Adult " + id };
    links.push({ id, user: id, gid: id === "outside" ? "x" : "g", status: "Confirmed" });
  }
  const dir = ["g", "x"].map(id => ({
    id, co: "Club " + id, type: "Club", area: "Zone One", aliases: [], status: "Approved",
  }));
  const s = { users, links, dir, flags: [], rides: [] };
  sync(s);
  return s;
}

function post(s, owner = "a", fields = {}) {
  update(s, owner, {
    op: "post", activeId: "g", start: "Stop A", end: "Stop B", point: "Gate",
    date: today, time: "23:30", cost: 0, limit: 0, vehicle: "Car", kind: "offer", ...fields,
  });
  return s.rides[0];
}
function respond(s, r, user = "b", extra = {}) {
  update(s, user, { op: "join", id: r.id, revision: r.revision,
    activeId: "g", from: "Stop A", to: "Stop B", ...extra });
}
function approve(s, r, revision = r.revision) {
  update(s, r.owner, { op: "approve", id: r.id, revision });
}

test("Expiry projects a clean seat at the exact deadline and a new respondent can claim it", t => {
  const s = board(t), r = post(s);
  respond(s, r, "b", { pendingUntil: Date.now() + 90 * minute });
  const oldRevision = r.revision;
  assert.equal(r.pendingUntil, Date.now() + 15 * minute);
  t.mock.timers.tick(15 * minute - 1);
  assert.equal(view(s, "a").rides[0].status, "Pending");
  assert.equal(view(s, "c").rides.length, 0);
  const before = structuredClone(s);
  t.mock.timers.tick(1);
  const [seat] = view(s, "c").rides;
  assert.deepEqual(s, before);
  assert.equal(seat.revision, oldRevision + 1);
  for (const k of ["guest", "peer", "from", "to", "pendingUntil", "status"])
    assert.equal(seat[k], undefined, k);
  assert.equal(view(s, "outside").rides.length, 0);
  assert.equal(view(s, "b").rides[0].joined, false);
  assert.throws(() => approve(structuredClone(s), r, oldRevision));
  respond(s, seat, "c");
  assert.throws(() => approve(s, r, oldRevision));
  assert.throws(() => update(s, "b", { op: "leave", id: r.id, revision: oldRevision }));
  assert.equal(r.guest, "c");
  assert.equal(r.pendingUntil, Date.now() + 15 * minute);
  approve(s, r);
  assert.equal(r.pendingUntil, undefined);
  t.mock.timers.tick(16 * minute);
  assert.equal(view(s, "c").rides[0].status, "Confirmed");
});

test("Departure caps short holds and prevents any late approval", t => {
  const s = board(t), r = post(s, "a", { time: "21:05", kind: "request" });
  respond(s, r);
  assert.equal(r.pendingUntil, Date.now() + 5 * minute);
  t.mock.timers.tick(5 * minute);
  assert.throws(() => approve(s, r));
  assert.equal(view(s, "b").rides[0].status, "Expired");
  assert.equal(view(s, "c").rides.length, 0);
});

test("Pre-upgrade pending seats retain their hold until departure", t => {
  const s = board(t), r = post(s);
  respond(s, r);
  delete r.pendingUntil;
  t.mock.timers.tick(149 * minute);
  assert.equal(view(s, "b").rides[0].status, "Pending");
  assert.equal(view(s, "c").rides.length, 0);
  t.mock.timers.tick(minute);
  assert.equal(view(s, "a").rides[0].status, "Expired");
  assert.throws(() => approve(s, r));
});

test("Duration is a bounded integer, defaulting to one hour", t => {
  const s = board(t);
  for (const durationMinutes of [null, "30", false, 0, -1, 1.5, 1441])
    assert.throws(() => post(s, "a", { durationMinutes }), String(durationMinutes));
  assert.equal(post(s).durationMinutes, 60);
  assert.equal(post(s, "b", { durationMinutes: 1 }).durationMinutes, 1);
  assert.equal(post(s, "c", { durationMinutes: 1440 }).durationMinutes, 1440);
});

test("Both participants are busy across IST midnight, including legacy trips, but endpoints may touch", t => {
  const s = board(t), r = post(s);
  delete r.durationMinutes;
  respond(s, r);
  approve(s, r);
  const clash = post(s, "c", { date: tomorrow, time: "00:29" });
  for (const person of ["a", "b"]) {
    assert.throws(() => respond(s, clash, person));
    assert.throws(() => post(s, person, { time: "22:31" }));
    assert.throws(() => post(s, person, { date: tomorrow, time: "00:29" }));
    post(s, person, { time: "22:30" });
    post(s, person, { date: tomorrow, time: "00:30" });
  }
  respond(s, clash, "d");
  approve(s, clash);
});

test("Confirmation closes overlapping posts and releases overlapping responses only", t => {
  const s = board(t), r = post(s, "a", { durationMinutes: 90 });
  const other = post(s, "b", { time: "22:45" });
  respond(s, other, "d");
  const request = post(s, "c", { kind: "request", date: tomorrow, time: "00:59" });
  respond(s, request, "a");
  const oldRevision = request.revision;
  const next = post(s, "d", { date: tomorrow, time: "01:00" });
  respond(s, next, "b");
  respond(s, r);
  approve(s, r);
  assert.ok(other.archived);
  assert.equal(request.guest, undefined);
  assert.equal(request.pendingUntil, undefined);
  assert.throws(() => approve(s, request, oldRevision));
  assert.equal(next.status, "Pending");
  approve(s, next);
  assert.equal(next.status, "Confirmed");
});

test("Already departed but still in progress blocks a conflicting next departure", t => {
  const s = board(t), r = post(s, "a", { time: "21:01", durationMinutes: 20 });
  respond(s, r);
  approve(s, r);
  t.mock.timers.tick(2 * minute);
  assert.throws(() => post(s, "b", { time: "21:20" }));
  post(s, "b", { time: "21:21" });
});

test("An expired hold cannot restore peer access at departure when no intervening writes occur", t => {
  const s = board(t), r = post(s);
  respond(s, r);
  t.mock.timers.tick(15 * minute);
  assert.equal(view(s, "a").rides[0].peer, undefined);
  t.mock.timers.tick(135 * minute);
  function checkHistory() {
    for (const id of ["a", "b"]) {
      const record = view(s, id).rides.find(x => x.id === r.id);
      assert.ok(record.past);
      assert.equal(record.status, "Expired");
      for (const k of ["peer", "from", "to"]) assert.equal(record[k], undefined);
    }
    assert.ok(!view(s, "c").rides.some(x => x.id === r.id));
  }
  checkHistory();
  post(s, "c", { date: tomorrow });
  checkHistory();
});

test("Expiry activity survives projection, is private, and stays dismissed across writes", t => {
  const s = board(t), r = post(s);
  respond(s, r);
  t.mock.timers.tick(15 * minute);
  const [notice] = view(s, "b").me.activity;
  assert.equal(notice.at, Date.now());
  assert.deepEqual(view(s, "b").me.activity, [notice]);
  assert.ok(!view(s, "c").me.activity?.length);
  update(s, "b", { op: "clearActivity", ids: [notice.id] });
  post(s, "c", { time: "22:00" });
  assert.deepEqual(view(s, "b").me.activity, []);
  assert.equal(view(s, "a").me.activity.filter(x => x.at === notice.at).length, 1);
});

test("pickup window accepts remaining minutes and rejects expired or invalid IST slots",async()=>{
  const {pickupWindowOpen}=await import("../app/schedule.js")
  const at=Date.parse("2030-12-31T23:45:00+05:30")
  assert.equal(pickupWindowOpen(today,"23:45",at+30*minute-1),true)
  assert.equal(pickupWindowOpen(today,"23:45",at+30*minute),false)
  assert.equal(pickupWindowOpen(tomorrow,"00:01",at),true)
  assert.equal(pickupWindowOpen("2031-02-29","08:15",at),false)
  assert.equal(pickupWindowOpen(tomorrow,"24:00",at),false)
})
