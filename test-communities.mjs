import assert from "node:assert/strict";
import { view, update, day, matches, allowed } from "./app/model.js";
const s = { users: {}, rides: [] };
const run = (u, op, a = {}) => update(s, u, { op, ...a }, u === "root");
const owner = (op, a) => run("root", op, a);
for (let u of ["root", "a", "b", "c"])
  run(u, "profile", { name: u, adult: true });
assert.throws(() =>
  run("a", "profile", { name: "a", adult: true, groups: [{}] }),
);
let apt = { co: "Lakeview Apartments", area: "Whitefield", type: "Apartment" };
run("a", "propose", apt);
let gid = s.dir[0].id;
assert.equal(view(s, "b").directory.length, 0);
assert.throws(() => run("a", "publish", { gid, admin: true }));
assert.throws(() =>
  run("b", "propose", { ...apt, co: "LAKEVIEW  apart-ments" }),
);
owner("publish", { gid });
owner("alias", { gid, alias: "Lake View" });
assert.throws(() => run("b", "propose", { ...apt, co: "Lakeview" }));
let ride = {
  activeId: gid,
  kind: "offer",
  start: "Lakeview Apartments",
  via: "Kundalahalli",
  via2: "Marathahalli",
  end: "Bellandur",
  limit: 0,
  date: day(1),
  time: "16:00",
  vehicle: "Car",
  cost: 40,
  point: "Gate",
};
assert.throws(() => run("a", "post", ride));
let lid = s.links[0].id;
assert.throws(() => run("a", "member", { lid, status: "Confirmed" }));
owner("member", { lid, status: "Confirmed" });
owner("delegate", { lid });
run("a", "post", ride);
run("b", "apply", { gid, note: "Resident" });
assert.equal(view(s, "b").rides.length, 0);
let b = s.links[1].id;
run("a", "member", { lid: b, status: "Confirmed" });
const [r] = view(s, "b").rides;
assert(matches(r, "lakeview apartments", "Marathahalli"));
assert(!matches(r, "Marathahalli", "Kundalahalli"));
run("b", "join", {
  activeId: gid,
  id: r.id,
  from: "Lakeview Apartments",
  to: "Marathahalli",
});
run("a", "approve", { id: r.id, revision: 1 });
assert.equal(view(s, "b").rides[0].status, "Confirmed");
run("c", "propose", {
  co: "Block A",
  area: "Whitefield",
  type: "Block",
  parent: gid,
});
let child = s.dir[1].id,
  l = s.links[2].id;
owner("publish", { gid: child });
assert.throws(() => run("a", "member", { lid: l, status: "Confirmed" }));
owner("member", { lid: l, status: "Confirmed" });
assert(allowed({ p: s.users.c.groups[0], limit: 5 }, s.users.b.groups[0]));
assert(!allowed({ p: s.users.c.groups[0], limit: 0 }, s.users.b.groups[0]));
run("b", "flag", { gid, reason: "Test" });
assert.equal(view(s, "a").flags.length, 0);
owner("resolve", { fid: s.flags[0].id, reason: "Reviewed" });
assert.throws(() => owner("merge", { gid, target: child }));
owner("merge", { gid: child, target: gid });
assert.equal(view(s, "c").me.groups.length, 0);
assert.equal(s.dir[0].aliases.at(-1), "Block A");
owner("member", { lid: b, status: "Suspended", reason: "Test" });
assert.equal(view(s, "b").rides.length, 0);
assert.throws(() => run("b", "apply", { gid }));
assert.throws(() => run("b", "post", ride));
owner("pause", { gid, reason: "Test" });
assert.equal(view(s, "a").me.groups.length, 0);
let old = { users: { a: { name: "a", groups: [apt] } }, rides: [] };
assert.equal(view(old, "a").me.groups.length, 0);
assert.equal(view(old, "b").directory.length, 0);
console.log(
  "Directory access, membership, reports, merges, legacy data and rides passed",
);
owner("pause", { gid });
owner("invite", { gid });
const firstInvite=view(s,"root",true).invites[0];
assert.throws(()=>run("b","revokeInvite",{gid,ref:firstInvite.ref}));
assert.throws(()=>owner("invite",{gid}));
owner("invite",{gid,ref:firstInvite.ref});
const replacement=view(s,"root",true).invites[0];
assert.throws(()=>owner("revokeInvite",{gid,ref:firstInvite.ref}));
assert.throws(()=>run("root","apply",{gid,invite:firstInvite.code,note:"Resident"}));
owner("revokeInvite",{gid,ref:replacement.ref});
assert.equal(view(s,"root",true).invites.length,0);
assert.throws(()=>run("root","apply",{gid,invite:replacement.code,note:"Resident"}));
owner("invite",{gid});
const invite = view(s, "root", true).invites[0].code;
assert.equal(view(s, "b").invites.length, 0);
run("root", "apply", { gid, invite, note: "Resident" });
assert.equal(view(s, "root").memberships[0].status, "Pending");
assert.equal(view(s, "root", true).invites.length, 0);
const token = view(s, "root").memberships[0].code;
run("a", "endorse", { gid, token });
assert.throws(() => run("a", "endorse", { gid, token }));
assert.deepEqual(view(s, "root").memberships[0].endorsements, ["a"]);
assert.equal(view(s, "root").me.groups.length, 0);
console.log("Single-use invites and endorsements passed");

const board = { users: {}, rides: [] };
function action(user, op, data = {}) {
  update(board, user, { op, ...data }, user === "owner");
}
for (const user of ["owner", "poster", "school", "work", "waiting"])
  action(user, "profile", { name: user, adult: true });
for (const [co, type, who] of [
  ["BSH", "Workplace", "work"],
  ["Gopalan School", "School", "school"],
]) {
  action("poster", "propose", { co, type, area: "Whitefield" });
  const gid = board.dir.at(-1).id;
  action("owner", "publish", { gid });
  action(who, "apply", { gid });
  for (const l of board.links.filter((x) => x.gid === gid))
    action("owner", "member", { lid: l.id, status: "Confirmed" });
}
const schoolId = board.dir[1].id;
action("waiting", "apply", { gid: schoolId });
for (const kind of ["offer", "request"]) {
  const trip = {
    ...ride,
    kind,
    via: "",
    via2: "",
    start: "Gopalan School",
    end: "Marathahalli",
    activeId: schoolId,
  };
  assert.throws(() => action("waiting", "post", trip));
  action("poster", "post", trip);
  const result = view(board, "school").rides.find((r) => r.kind === kind);
  assert.equal(result.p.co, "Gopalan School");
  assert(matches(result, "Gopalan School", "Marathahalli"));
  assert.equal(view(board, "work").rides.length, 0);
  assert.equal(view(board, "waiting").rides.length, 0);
}
console.log("Gopalan School offer and request visibility passed");

import { communityFeed } from "./app/feed.js";
for (const user of ["poster", "school"]) {
  const v = view(board, user),
    group = v.me.groups.find((g) => g.gid === schoolId);
  for (const tab of ["offer", "request"]) {
    const filters = {
      tab,
      limit: 0,
      vehicle: "Any vehicle",
      when: day(3),
      from: "BSH",
      to: "Marathalli",
    };
    const [post] = communityFeed(v.rides, group, filters);
    assert.equal(post.mine, user === "poster");
    assert.equal(post.pickup, "Gopalan School");
    assert.equal(post.drop, "Marathahalli");
    assert.equal(
      communityFeed(v.rides, group, { ...filters, search: true }).length,
      0,
    );
    assert.equal(
      communityFeed(v.rides, group, {
        ...filters,
        search: true,
        when: post.date,
        from: post.pickup,
      })[0].drop,
      post.end,
    );
    assert.equal(
      communityFeed(v.rides, group, filters, Date.now() + 86400000 * 4).length,
      0,
    );
    assert.equal(
      communityFeed(v.rides, view(board, "work").me.groups[0], filters).length,
      0,
    );
  }
}
console.log(
  "Community feed: author, approved member, date, aliases, privacy and expiration passed",
);

import { relevance } from "./app/feed.js";
const hsrTrip = {
  ...ride,
  activeId: schoolId,
  kind: "offer",
  start: "Gopalan School",
  via: "Hoodi",
  via2: "",
  end: "HSR Layout",
  vehicle: "Bike",
  cost: 100,
};
action("poster", "post", hsrTrip);
const both = view(board, "poster"),
  [bsh, school] = both.me.groups;
let query = {
  tab: "offer",
  limit: 0,
  vehicle: "Any vehicle",
  search: true,
  when: hsrTrip.date,
  memberships: both.me.groups,
  from: "Gopalan",
  to: "HSR",
};
const lookup = (q = {}) => communityFeed(both.rides, bsh, { ...query, ...q });
assert.equal(lookup().length, 1);
assert.equal(lookup()[0].viaGroup.gid, schoolId);
assert.equal(lookup({ from: "Gopalan School", to: "HSR Layout" })[0].cost, 100);
assert.equal(
  lookup({ from: "Goplan Sch", to: "h.s.r." })[0].drop,
  "HSR Layout",
);
assert.equal(lookup({ from: "Gopaln", to: "HSR Layot" }).length, 1);
assert.equal(lookup({ from: "school gopalan", to: "HSR" }).length, 1);
assert.equal(lookup({ from: "HSR", to: "Gopalan" }).length, 0);
assert.equal(lookup({ groupId: bsh.gid }).length, 0);
assert.equal(lookup({ memberships: [bsh] }).length, 0);
assert.equal(lookup({ vehicle: "Car" }).length, 0);
assert.equal(lookup({ when: day(3) }).length, 0);
assert(relevance("HSR", "HSR") > relevance("HSR", "HSR Layout"));
const memberView = view(board, "school");
let [option] = communityFeed(memberView.rides, school, {
  ...query,
  from: "Hood",
  memberships: memberView.me.groups,
});
action("school", "join", {
  activeId: option.viaGroup.gid,
  id: option.id,
  from: option.pickup,
  to: option.drop,
});
assert.equal(board.rides[0].from, "Hoodi");
assert.equal(board.rides[0].to, "HSR Layout");
console.log(
  "Cross-community search, ranking, partial and reversed routes, spelling, privacy and booking passed",
);
