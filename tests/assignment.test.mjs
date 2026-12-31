import test from "node:test";
import assert from "node:assert/strict";
import { update, view, day } from "../app/model.js";
import { sync } from "../app/directory.js";

function board() {
  const users = {}, links = [];
  for (const id of ["poster", "reporter", "first", "second", "third"]) {
    users[id] = { name: id };
    links.push({ id, user: id, gid: "g", status: "Confirmed" });
  }
  const dir = [{ id: "g", co: "Club", type: "Club", area: "Zone", aliases: [], status: "Approved" }];
  const s = { users, links, dir, rides: [], flags: [] };
  sync(s);
  update(s, "poster", {
    op: "post", activeId: "g", start: "A", end: "B", point: "Gate",
    date: day(1), time: "12:00", cost: 0, limit: 0, vehicle: "Car", kind: "offer",
  });
  update(s, "reporter", { op: "reportRide", id: s.rides[0].id, category: "Safety concern" });
  return s;
}

const cases = (s,user,safety=true) => view(s,user,false,safety).incidents;
const act = (s,user,action,revision,safety=true) =>
  update(s,user,{ op: "reviewIncident", fid:s.flags[0].id, action, revision, outcome:"Action taken" },false,safety);

test("Only a current independent safety reviewer can claim and only the assignee can resolve", () => {
  const s = board();
  for (const user of ["reporter","poster"]) assert.throws(()=>act(s,user,"claim",0));
  assert.throws(()=>act(s,"first","claim",0,false));
  assert.throws(()=>act(s,"first","claim",undefined));
  act(s,"first","claim",0);
  assert.equal(cases(s,"first")[0].assignedToMe,true);
  assert.equal(cases(s,"second")[0].assignedToMe,false);
  assert.equal(cases(s,"reporter",false)[0].assigned,true);
  assert.deepEqual(view(s,"second",true,false).incidents,[]);
  for (const user of ["first","second","reporter"]) {
    assert.doesNotMatch(JSON.stringify(cases(s,user)),/first|second|reporter|poster|excluded|assignee/);
  }
  assert.throws(()=>act(s,"second","claim",0));
  assert.throws(()=>act(s,"second","claim",1));
  assert.throws(()=>act(s,"second","resolve",1));
  assert.throws(()=>act(s,"first","resolve",1,false));
  assert.throws(()=>act(s,"first","resolve",0));
  assert.throws(()=>act(s,"first","resolve","1"));
  act(s,"first","resolve",1);
  assert.equal(cases(s,"reporter",false)[0].status,"Resolved");
  assert.throws(()=>act(s,"reporter","escalate",2,false));
  assert.throws(()=>act(s,"third","claim",2));
});

test("Reporter escalation revokes access, prevents recapture and invalidates stale actions", () => {
  const s=board();
  act(s,"first","claim",0);
  assert.throws(()=>act(s,"second","escalate",1));
  assert.throws(()=>act(s,"reporter","escalate",0,false));
  act(s,"reporter","escalate",1,false);
  assert.deepEqual(cases(s,"first"),[]);
  assert.equal(cases(s,"reporter",false)[0].status,"Escalated");
  assert.throws(()=>act(s,"first","resolve",1));
  assert.throws(()=>act(s,"first","claim",2));
  assert.throws(()=>act(s,"reporter","escalate",2,false));
  assert.throws(()=>act(s,"second","claim",0));
  assert.throws(()=>update(s,"second",{op:"reviewIncident",fid:s.flags[0].id,status:"Reviewing"},true));
  act(s,"second","claim",2);
  assert.throws(()=>act(s,"reporter","escalate",1,false));
  act(s,"second","escalate",3);
  for (const user of ["first","second","poster"]) {
    assert.deepEqual(cases(s,user),[]);
    assert.throws(()=>act(s,user,"claim",4));
  }
  act(s,"third","claim",4);
  act(s,"third","resolve",5);
  assert.equal(cases(s,"reporter",false)[0].status,"Resolved");
});

test("Open reports can be escalated without assigning the reporter", () => {
  const s=board();
  act(s,"reporter","escalate",0,false);
  assert.throws(()=>act(s,"reporter","claim",1));
  act(s,"first","claim",1);
  assert.equal(cases(s,"first")[0].assignedToMe,true);
});

test("A legacy unassigned case requires explicit claim before resolution", () => {
  const s=board();
  s.flags[0].status="Reviewing";
  assert.equal(cases(s,"first")[0].assigned,false);
  assert.throws(()=>act(s,"first","resolve",0));
  assert.throws(()=>update(s,"first",{op:"reviewIncident",fid:s.flags[0].id,status:"Resolved"},true));
  act(s,"first","claim",0);
  act(s,"first","resolve",1);
});

test("A reviewer who joins the ride loses the assignment even after withdrawing", () => {
  const s=board(), id=s.rides[0].id;
  act(s,"first","claim",0);
  update(s,"first",{op:"join",id,activeId:"g",from:"A",to:"B"});
  assert.deepEqual(cases(s,"first"),[]);
  assert.equal(cases(s,"second")[0].assigned,false);
  update(s,"first",{op:"leave",id,revision:1});
  assert.throws(()=>act(s,"first","resolve",1));
  act(s,"second","claim",1);
  act(s,"second","resolve",2);
  assert.deepEqual(cases(s,"first"),[]);
});
