"use client";
import {translate} from "./journey.js"
import React, { useState } from "react";
import {
  Search,
  Plus,
  Building2,
  ShieldCheck,
  RefreshCw,
  MapPin,
} from "lucide-react";
import { types, norm, similar, overlap } from "./directory.js";
function Near({ g }) {
  const [note, set] = useState("");
  if (g?.lat == null) return null;
  function locate() {
    if (!navigator.geolocation) {
      set("Unavailable");
      return;
    }
    set("Checking…");
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        const d =
          111000 *
          Math.hypot(
            g.lat - c.latitude,
            (g.lng - c.longitude) * Math.cos((g.lat * Math.PI) / 180),
          );
        set(
          d <= 300 && c.accuracy <= 300
            ? "Within 300 m"
            : "Could not confirm proximity",
        );
      },
      () => set("Unavailable"),
      { timeout: 8000 },
    );
  }
  return (
    <div>
      <button type="button" className="outline" onClick={locate}>
        Check proximity
      </button>
      <small>
        Optional. Compared on this device. Only a positive result is shared with
        reviewers. {note}
      </small>
      {note === "Within 300 m" && (
        <input type="hidden" name="near" value="yes" />
      )}
    </div>
  );
}
export default function Directory({ data, act, choose, busy, live, language="en" }) {
  const tr=label=>translate(language,label)
  const {
    directory: all,
    memberships: links,
    admin,
    reviewer,
    flags,
    me,
  } = data;
  const [tab, set] = useState("Explore"),
    [q, search] = useState(""),
    [type, filter] = useState(""),
    [draft, edit] = useState({ co: "", area: "", type: "Apartment" }),
    [form, show] = useState(""),
    [section, S] = useState("Listings");
  const dir = all.filter((g) => g.status === "Approved"),
    find = (id) => all.find((x) => x.id === id);
  const label = (g) => (g ? g.co + " · " + g.area : "Unavailable");
  const hits = dir.filter(
    (g) =>
      (!type || type === g.type) &&
      norm([g.co, ...g.aliases, g.area, find(g.parent)?.co].join(" ")).includes(
        norm(q),
      ),
  );
  const possible = dir.filter(
    (x) =>
      norm(draft.co) &&
      (similar(draft, x) ||
        (norm(draft.area) && norm(draft.area) === norm(x.area))),
  );
  const pending = links.filter(
    (l) => l.status === "Pending" && find(l.gid)?.status === "Approved",
  );
  const count = admin
    ? pending.length +
      all.filter((g) => g.status === "Pending").length +
      flags.filter((f) => !f.closed).length
    : pending.length;
  const mine = links.filter((l) => l.mine && l.status !== "Left");
  function go(t) {
    show("");
    set(t);
  }
  async function send(a, n = "Changes saved") {
    if (await act(a, n)) {
      show("");
      return true;
    }
  }
  function submit(fn) {
    return (e) => {
      e.preventDefault();
      fn(Object.fromEntries(new FormData(e.target)));
    };
  }
  function invite(gid) {
    const current = data.invites.find(i => i.gid === gid && i.expires > Date.now());
    const code = current?.code;
    const ref = current?.ref ?? current?.expires ?? null;
    return (
      <>
        {code && (
          <small>Single-use invite · <b>{code}</b><br/>
            Expires {new Date(current.expires).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})} IST
          </small>
        )}
        {action(
          "invite" + gid,
          code ? "Replace invite" : "Create invite",
          { op: "invite", gid, ref },
          "",
          code ? "Replacing this code invalidates the previous one. Membership still needs review." :
            "Share privately with one eligible adult. Membership still needs review.",
        )}
        {code && action(
          "revokeInvite" + gid, "Revoke invite", {op:"revokeInvite",gid,ref}, "",
          "This stops new applications with this code. Existing applications stay under review.",
        )}
      </>
    );
  }
  function action(id, text, a, field = "", hint = "", style = "outline") {
    let open = form === id;
    return (
      <React.Fragment key={id}>
        <button className={style} onClick={() => show(open ? "" : id)}>
          {open ? "Back" : text}
        </button>
        {open && (
          <form
            className="inlineform"
            onSubmit={submit((v) => send({ ...a, ...v }))}
          >
            <b>{text}</b>
            {a.op==="member"&&a.status==="Confirmed"&&<>
              <label><input required type="checkbox" name="checkedAdult" value="yes"/> Verified age 18 or older</label>
              <label><input required type="checkbox" name="checkedMember" value="yes"/> Verified current membership independently</label>
            </>}
            {hint && <small>{hint}</small>}
            {field === "target" ? (
              <label>
                Keep this approved listing
                <select name="target" required defaultValue="">
                  <option value="">Choose listing</option>
                  {dir
                    .filter((x) => x.id !== a.gid)
                    .map((g) => (
                      <option value={g.id} key={g.id}>
                        {label(g)}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              field && (
                <label>
                  {field === "note"
                    ? "Connection to this group"
                    : field === "alias"
                      ? "Alternative name"
                      : field === "token"
                        ? "Applicant’s request code"
                        : "Reason"}
                  <input
                    required
                    maxLength={field === "alias" ? 60 : 200}
                    name={field}
                  />
                </label>
              )
            )}
            {field === "note" && (
              <>
                <label>
                  Invitation code (optional)
                  <input name="invite" maxLength={50} />
                </label>
                {find(a.gid)?.type==="Workplace"&&<label><input type="checkbox" name="work" value="yes"/> Check my signed-in work domain if configured. Leave unchecked for manual review.</label>}
                <Near g={find(a.gid)} />
              </>
            )}
            <button disabled={busy} className="primary">
              Confirm
            </button>
          </form>
        )}
      </React.Fragment>
    );
  }
  function row(g, manage = false) {
    let l = mine.find((t) => t.gid === g.id),
      i = me.groups.findIndex((t) => t.gid === g.id),
      gid = g.id;
    let dup = dir.filter((x) => x !== g && similar(g, x));
    return (
      <article key={gid}>
        <div className="row">
          <span className="avatar">
            <Building2 size={19} />
          </span>
          <div>
            <small>{g.type}</small>
            <b>{g.co}</b>
          </div>
          <span className="badge">
            {manage
              ? g.status
              : g.status === "Approved"
                ? l?.status || "Listed"
                : g.status}
          </span>
        </div>
        <div className="row place">
          <MapPin size={15} />
          {g.area}
        </div>
        {g.parent && (
          <small>
            Part of {find(g.parent)?.co || "an unavailable community"}
          </small>
        )}
        {!!g.aliases.length && (
          <small>Also known as {g.aliases.join(", ")}</small>
        )}
        {g.type === "School" && (
          <small>Adults only. Keep student details private.</small>
        )}
        {manage && (
          <>
            <small>
              {g.place && "Place ID " + g.place}{" "}
              {g.lat != null && g.lat + ", " + g.lng}
            </small>
            {dup.length > 0 && (
              <p>Check for duplicates · {dup.map(label).join(" / ")}</p>
            )}
          </>
        )}
        {g.reason && <small>{g.reason}</small>}
        {!manage && l?.reason && <small>{l.reason}</small>}
        <div className="tools">
          {manage ? (
            <>
              {g.status === "Pending" && (
                <>
                  {!g.own&&action(
                    "approve" + gid,
                    "Publish",
                    { op: "publish", gid },
                    "",
                    "Confirm you checked the location and possible duplicates. Membership is reviewed separately.",
                    "primary",
                  )}
                  {action(
                    "reject" + gid,
                    "Reject",
                    { op: "reject", gid },
                    "reason",
                  )}
                </>
              )}
              {g.status === "Approved" && invite(gid)}
              {g.status === "Approved" &&
                action(
                  "alias" + gid,
                  "Add alias",
                  { op: "alias", gid },
                  "alias",
                )}
              {["Paused", "Approved"].includes(g.status) &&
                action(
                  "pause" + gid,
                  g.status === "Paused" ? "Restore" : "Pause listing",
                  { op: "pause", gid },
                  g.status === "Paused" ? "" : "reason",
                )}
              {dir.some((x) => x.id !== gid) &&
                action(
                  "merge" + gid,
                  "Merge duplicate",
                  { op: "merge", gid },
                  "target",
                  "This archives the source rides and transfers names. Members need review in the destination. This cannot be undone.",
                )}
            </>
          ) : (
            <>
              {l?.status === "Pending" && l.code && g.status === "Approved" && (
                <small>
                  For an endorsement, share request code <b>{l.code}</b> with a
                  member you know.
                </small>
              )}
              {i >= 0 && tab === "My groups" && (
                <>
                  {action(
                    "endorse" + gid,
                    "Endorse member",
                    { op: "endorse", gid },
                    "token",
                    "Only endorse a person you know. Reviewers and the applicant can see your name.",
                  )}
                  {l.manager && invite(gid)}
                </>
              )}
              {i >= 0 && (
                <button className="primary" onClick={() => choose(i)}>
                  See rides
                </button>
              )}
              {g.status === "Approved" &&
                (!l || l.status === "Declined") &&
                action(
                  "apply" + gid,
                  "Request to join",
                  { op: "apply", gid },
                  "note",
                  "For reviewers only. Do not include IDs, flat numbers or student names.",
                  "primary",
                )}
              {g.status === "Approved" &&
                action("flag" + gid, "Report", { op: "flag", gid }, "reason")}
              {tab === "My groups" &&
                ["Pending", "Confirmed"].includes(l?.status) &&
                action(
                  "leave" + gid,
                  l.status === "Pending" ? "Withdraw" : "Leave group",
                  { op: "resign", lid: l.id },
                  "",
                  "Leaving hides your rides in this group.",
                )}
            </>
          )}
        </div>
      </article>
    );
  }
  return (
    <div className="directory">
      <div className="row title">
        <h1 lang={language}>{tr("Community directory")}</h1>
        <button
          className="outline"
          onClick={() => send({ op: "read" }, "Directory refreshed")}
        >
          <RefreshCw size={16} />
          {tr("Refresh")}
        </button>
      </div>
      <p>
        {live
          ? "Join an approved group to share rides."
          : "Demo directory · Switch members from Demo board to test access."}
      </p>
      <div className="tools dirnav">
        {[
          "Explore",
          "My groups",
          "Request listing",
          ...(reviewer ? ["Admin"] : []),
        ].map((t) => (
          <button
            className={tab === t ? "primary" : "outline"}
            key={t} aria-pressed={tab===t} lang={language}
            onClick={() => go(t)}
          >
            {t === "Admin" ? (
              <ShieldCheck size={16} />
            ) : t === "Request listing" ? (
              <Plus size={16} />
            ) : null}
            {tr(t)}
            {t === "Admin" ? " (" + count + ")" : ""}
          </button>
        ))}
      </div>
      {tab === "Explore" && (
        <>
          <div className="finder">
            <Search size={18} />
            <input
              aria-label="Search directory"
              placeholder="Name, alias or location"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Community type"
              value={type}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All types</option>
              {types.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="wf-count"><span role="status">{hits.length} {hits.length===1?"community":"communities"}</span>
            {(q||type)&&<button onClick={()=>{search("");filter("")}}>{tr("Clear filters")}</button>}
          </div>
          {!hits.length && (
            <div className="empty">
              <h2>{tr("No listings found")}</h2>
              <p>Check another spelling or request a review.</p>
              <button
                className="outline"
                onClick={() => {
                  edit({ ...draft, co: q, type: type || draft.type });
                  go("Request listing");
                }}
              >
                Request listing
              </button>
            </div>
          )}
          <div className="grid">{hits.map((g) => row(g))}</div>
        </>
      )}
      {tab === "My groups" && (
        <>
          <p>Membership approval is separate from listing approval.</p>
          <div className="grid">
            {all
              .filter((g) => mine.some((l) => l.gid === g.id) || g.own)
              .map((g) => row(g))}
          </div>
          {!mine.length && <p>Search Explore to join a group.</p>}
          {flags
            .filter((f) => f.mine)
            .map((f) => (
              <p key={f.id}>
                Report · {find(f.gid)?.co} · {f.closed || "Under review"}
              </p>
            ))}
        </>
      )}
      {tab === "Request listing" && (
        <div className="requestgrid">
          <form
            className="panel"
            onSubmit={submit(async (v) => {
              if (await send({ op: "propose", ...v }, "Sent for review")) {
                edit({ co: "", area: "", type: "Apartment" });
                go("My groups");
              }
            })}
          >
            <h2>Suggest a community</h2>
            <p>
              Wayfolk reviews every listing before it appears. Use public
              location details only.
            </p>
            <label>
              Type
              <select
                name="type"
                value={draft.type}
                onChange={(e) => edit({ ...draft, type: e.target.value })}
              >
                {types.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Official name
              <input
                name="co"
                required
                maxLength={60}
                value={draft.co}
                onChange={(e) => edit({ ...draft, co: e.target.value })}
              />
            </label>
            <label>
              Public address or campus, city
              <input
                name="area"
                required
                maxLength={100}
                value={draft.area}
                onChange={(e) => edit({ ...draft, area: e.target.value })}
              />
            </label>
            <label>
              Parent community (optional)
              <select name="parent">
                <option value="">None</option>
                {dir.map((g) => (
                  <option key={g.id} value={g.id}>
                    {label(g)}
                  </option>
                ))}
              </select>
            </label>
            <details>
              <summary>Optional map details</summary>
              <label>
                Place ID
                <input name="place" maxLength={120} />
              </label>
              <div className="pair">
                {["lat", "lng"].map((k) => (
                  <label key={k}>
                    {k === "lat" ? "Latitude" : "Longitude"}
                    <input type="number" name={k} step="any" />
                  </label>
                ))}
              </div>
            </details>
            <button
              className="primary"
              disabled={busy || possible.some((g) => overlap(draft, g))}
            >
              Submit for review
            </button>
          </form>
          <div>
            <h2>Possible matches</h2>
            {possible.length ? (
              possible.map((g) => row(g))
            ) : (
              <p>Similar listings will appear as you type.</p>
            )}
          </div>
        </div>
      )}
      {tab === "Admin" && reviewer && (
        <>
          <p>
            {admin
              ? "Wayfolk admin · Check public location details and confirm affiliations independently before approval."
              : "Community admin · Review memberships for your assigned groups."}
          </p>
          <div className="tools dirnav">
            {(admin
              ? ["Listings", "Members", "Reports", "Manage"]
              : ["Members"]
            ).map((k) => (
              <button
                className={
                  (admin ? section : "Members") === k ? "primary" : "outline"
                }
                key={k}
                onClick={() => {
                  S(k);
                  show("");
                }}
              >
                {k}
              </button>
            ))}
          </div>
          <div className="grid">
            {admin &&
              ["Listings", "Manage"].includes(section) &&
              all
                .filter((g) =>
                  section === "Listings"
                    ? g.status === "Pending"
                    : ["Approved", "Paused"].includes(g.status),
                )
                .map((g) => row(g, true))}
            {(!admin || section === "Members") &&
              links
                .filter(
                  (l) =>
                    (admin ||
                      me.groups.some(
                        (g) =>
                          g.gid === l.gid &&
                          mine.some((m) => m.gid === l.gid && m.manager),
                      )) &&
                    find(l.gid)?.status === "Approved" &&
                    ["Pending", "Confirmed", "Suspended"].includes(l.status),
                )
                .sort(
                  (a, b) =>
                    Number(b.status === "Pending") -
                    Number(a.status === "Pending"),
                )
                .map((l) => (
                  <article key={l.id}>
                    <div className="row">
                      <b>{l.name}</b>
                      <span className="badge">{l.status}</span>
                    </div>
                    <p>{label(find(l.gid))}</p>
                    <small>{l.note}</small>
                    {l.workMatch&&<small>Work domain matched · confirm current affiliation</small>}
                    {l.checkedAt&&<small>Adult membership checked</small>}
                    {l.invited && <small>Valid invitation supplied</small>}
                    {l.near && (
                      <small>Device reported proximity (unverified)</small>
                    )}
                    {l.endorsements.length > 0 && (
                      <small>Endorsed by {l.endorsements.join(", ")}</small>
                    )}
                    {l.manager && <b>Community admin</b>}
                    <div className="tools">
                      {(!l.mine && (admin || !l.manager)) &&
                        (l.status === "Confirmed"
                          ? ["Suspended"]
                          : l.status === "Pending"
                            ? ["Confirmed", "Declined"]
                            : ["Confirmed"]
                        ).map((status) =>
                          action(
                            status + l.id,
                            {
                              Confirmed: "Approve member",
                              Declined: "Decline",
                              Suspended: "Suspend",
                            }[status],
                            { op: "member", lid: l.id, status },
                            status === "Confirmed" ? "" : "reason",
                          ),
                        )}
                      {admin &&
                        l.status === "Confirmed" &&
                        action(
                          "role" + l.id,
                          l.manager ? "Remove admin" : "Make admin",
                          { op: "delegate", lid: l.id },
                          "",
                          "This role can review memberships only for this group.",
                        )}
                    </div>
                  </article>
                ))}
            {admin &&
              section === "Reports" &&
              flags.map((f) => (
                <article key={f.id}>
                  <b>{label(find(f.gid))}</b>
                  <p>{f.reason}</p>
                  {f.closed ? (
                    <small>Resolved · {f.closed}</small>
                  ) : (
                    <div className="tools">
                      {action(
                        "resolve" + f.id,
                        "Resolve report",
                        { op: "resolve", fid: f.id },
                        "reason",
                      )}
                      {find(f.gid)?.status === "Approved" &&
                        action(
                          "pause" + f.id,
                          "Pause listing",
                          { op: "pause", gid: f.gid },
                          "reason",
                        )}
                    </div>
                  )}
                </article>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
