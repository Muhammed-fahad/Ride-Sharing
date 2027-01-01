import test from "node:test";
import assert from "node:assert/strict";
import { update, view, day } from "../app/model.js";
import { sync } from "../app/directory.js";
import { categories,costIssue } from "../app/incidents.js";

function board() {
  const users = {}, links = [];
  for (const id of ["poster", "member", "steward", "other"]) {
    users[id] = { name: id };
    links.push({
      id, user: id, gid: id === "other" ? "x" : "g",
      manager: id === "steward", status: "Confirmed",
    });
  }
  const dir = ["g", "x"].map(id => ({
    id, co: "Club " + id, type: "Club", area: "Zone", aliases: [], status: "Approved",
  }));
  const s = { users, links, dir, rides: [], flags: [] };
  sync(s);
  update(s, "poster", {
    op: "post", activeId: "g", start: "A", end: "B", point: "Gate",
    date: day(1), time: "12:00", cost: 0, limit: 0, vehicle: "Car", kind: "offer",
  });
  return { s, report: { op: "reportRide", id: s.rides[0].id, category: categories[0] } };
}

test("Only the reporter and administrators see a case, with no reporter or ride details", () => {
  const { s, report } = board();
  update(s, "member", { ...report, user: "other", status: "Resolved", note: "ignore", admin: true });
  const [f] = s.flags;
  assert.deepEqual(f, {
    history:[{event:"filed",actor:"member",at:f.createdAt}], id: f.id, kind: "ride", excluded:["poster"], rideId: report.id, user: "member",
    category: categories[0], status: "Open", createdAt: f.createdAt, updatedAt: f.createdAt,
  });
  assert.ok(Number.isFinite(f.createdAt));
  const expected = {
    id: f.id, rideId: report.id, category: categories[0], status: "Open",
    createdAt: f.createdAt, updatedAt: f.createdAt,
  };
  assert.deepEqual(view(s, "member").incidents, [{ ...expected, mine: true }]);
  assert.deepEqual(view(s, "other", true).incidents, [{ ...expected, mine: false }]);
  for (const id of ["poster", "steward", "other"])
    assert.deepEqual(view(s, id).incidents, []);
  assert.deepEqual(view(s, "other", true).rides, []);
  assert.deepEqual(view(s, "other", true).flags, []);
  assert.deepEqual(view(s, "member").flags, []);
});

test("A guessed ID, a former member, a solo owner and an unknown category cannot file", () => {
  const { s, report } = board();
  assert.throws(() => update(s, "other", report, true), /unavailable/);
  assert.throws(() => update(s, "poster", report), /unavailable/);
  assert.throws(() => update(s, "member", { ...report, id: "missing" }), /unavailable/);
  for (const category of ["free text", null, [categories[0]]])
    assert.throws(() => update(s, "member", { ...report, category }), /category/);
  update(s, "member", { op: "resign", lid: "member" });
  assert.throws(() => update(s, "member", report), /unavailable/);
  assert.deepEqual(s.flags, []);
});

test("Both participants can report, another member cannot, and cancellation preserves cases", () => {
  const { s, report } = board();
  update(s, "member", { op: "join", activeId: "g", id: report.id, from: "A", to: "B" });
  assert.throws(() => update(s, "steward", report), /unavailable/);
  update(s, "poster", report);
  update(s, "member", report);
  update(s, "poster", { op: "cancel", id: report.id, revision: 1 });
  assert.equal(view(s, "member").incidents.length, 1);
  assert.equal(view(s, "poster").incidents.length, 1);
  assert.equal(view(s, "other", true).incidents.length, 2);
  assert.throws(() => update(s, "member", report), /unavailable/);
});

test("Independent admin review is forward only and cannot bypass directory case handling", () => {
  const { s, report } = board();
  update(s, "member", report);
  const fid = s.flags[0].id;
  const review = { op: "reviewIncident", fid, status: "Reviewing" };
  const resolve = { ...review, status: "Resolved", outcome:"Action taken" };
  assert.throws(() => update(s, "steward", { ...review, admin: true }));
  assert.throws(() => update(s, "member", review, true));
  assert.throws(() => update(s, "other", resolve, true));
  assert.throws(() => update(s, "other", { op: "resolve", fid, reason: "Bypass" }, true));
  assert.throws(() => update(s, "member", report));
  update(s, "other", review, true);
  assert.equal(view(s, "member").incidents[0].status, "Reviewing");
  assert.throws(() => update(s, "other", review, true));
  assert.throws(() => update(s, "member", report));
  update(s, "other", resolve, true);
  assert.throws(() => update(s, "other", { ...review, status: undefined }, true));
  assert.equal(view(s, "member").incidents[0].status, "Resolved");
  update(s, "member", report);
  assert.equal(view(s, "member").incidents.length, 2);
  s.flags.push({ id: "directory", user: "member", gid: "g", reason: "Review" });
  assert.throws(() => update(s, "other", { ...review, fid: "directory" }, true));
  assert.equal(view(s, "other", true).incidents.length, 2);
});

test("Participants cannot read or resolve another person's case even after cancellation",()=>{
  const {s,report}=board()
  update(s,"steward",report)
  update(s,"member",{op:"join",activeId:"g",id:report.id,from:"A",to:"B"})
  update(s,"poster",{op:"cancel",id:report.id,revision:1})
  const review={op:"reviewIncident",fid:s.flags[0].id,status:"Reviewing"}
  for(const id of ["poster","member"]){
    assert.deepEqual(view(s,id,true).incidents,[])
    assert.throws(()=>update(s,id,review,true))
  }
  update(s,"other",review,true)
  assert.equal(view(s,"steward").incidents[0].status,"Reviewing")
})

test("Disputes preserve the server quote, allow parallel safety reports and exclude the counterparty",()=>{
  const {s,report}=board()
  const dispute={...report,category:costIssue,quote:{total:1}}
  assert.throws(()=>update(s,"member",dispute))
  update(s,"member",{op:"join",activeId:"g",id:report.id,from:"A",to:"B"})
  const ride=s.rides[0]
  Object.assign(ride,{parentRide:"listing",cost:95,seats:2,status:"Confirmed"})
  assert.throws(()=>update(s,"member",{...dispute,reason:"arbitrary text"}))
  update(s,"member",{...dispute,reason:"Seat count is wrong"})
  assert.throws(()=>update(s,"member",dispute))
  update(s,"member",report)
  ride.cost=50
  const ticket=view(s,"other",true).incidents.find(c=>c.category===costIssue)
  assert.equal(ticket.quote.total,190)
  assert.equal(ticket.reason,"Seat count is wrong")
  assert.equal(view(s,"poster",true).incidents.length,0)
  const action={op:"reviewIncident",fid:ticket.id,action:"claim",revision:0}
  assert.throws(()=>update(s,"poster",action,true))
  update(s,"other",action,true)
  assert.throws(()=>update(s,"other",{...action,action:"resolve",revision:1,outcome:"Refund sent"},true))
  update(s,"other",{...action,action:"resolve",revision:1,outcome:"Amount discrepancy found"},true)
  const result=view(s,"member").incidents.find(c=>c.id===ticket.id)
  assert.equal(result.status,"Resolved")
  assert.equal(result.outcome,"Amount discrepancy found")
  assert.equal(view(s,"poster",true).incidents.length,0)
})
