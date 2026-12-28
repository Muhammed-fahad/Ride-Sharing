import { view } from "./model.js";

export const categories = Object.freeze([
  "Safety concern", "Harassment", "Misleading ride", "Privacy concern", "Unsafe pickup",
]);
export const statuses = Object.freeze(["Open", "Reviewing", "Escalated", "Resolved"]);

// Joining the ride after claiming disqualifies the reviewer permanently.
function assignee(f) {
  return f.status === "Reviewing" && !f.excluded?.includes(f.assignee) ? f.assignee : undefined;
}

// Explicitly project each field. A case is not permission to see the ride or reporter.
export function incidentsView(s, u, admin = false) {
  return s.flags
    .filter(f => f.kind === "ride" && (f.user === u || (admin && !f.excluded?.includes(u))))
    .map(f => {
      const { id, rideId, category, status, createdAt, updatedAt } = f;
      const projected = { id, rideId, category, status, createdAt, updatedAt, mine: f.user === u };
      if (status === "Reviewing") {
        const reviewer = assignee(f);
        projected.assigned = Boolean(reviewer);
        projected.assignedToMe = reviewer === u;
      }
      if (f.revision) projected.revision = f.revision;
      return projected;
    })
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

export function incidentAction(s, u, a, admin = false) {
  if (a.op === "reportRide") {
    if (!categories.includes(a.category)) throw Error("Select a report category.");
    // Use the current viewer's permissions, including expiry and membership changes.
    const ride = view(s, u).rides.find(r => r.id === a.id);
    if (!ride || (ride.mine && !ride.peer)) throw Error("This ride is unavailable to report.");
    if (s.flags.some(f => f.kind === "ride" && f.user === u &&
        f.rideId === ride.id && f.status !== "Resolved"))
      throw Error("You already have an active report for this ride.");
    const now = Date.now();
    const stored = s.rides.find(r => r.id === ride.id);
    // Preserve conflicts of interest even after withdrawal or cancellation.
    const excluded = [stored.owner,stored.guest].filter(id=>id && id!==u);
    s.flags.push({
      kind: "ride", excluded, user: u, rideId: ride.id, id: crypto.randomUUID(),
      category: a.category, status: "Open", createdAt: now, updatedAt: now,
    });
    return;
  }

  const f = s.flags.find(c => c.kind === "ride" && c.id === a.fid);
  const mine = f?.user === u;
  if (a.op !== "reviewIncident" || !f || (!mine && (!admin || f.excluded?.includes(u))))
    throw Error("Review unavailable.");

  const version = f.revision ?? 0;
  const current = assignee(f);
  const stale = () => { throw Error("This case changed. Refresh before reviewing it."); };
  let action = a.action;
  // Old clients can finish their first, uninterrupted Open -> Reviewing -> Resolved
  // sequence. Never accept an unversioned action on a reassigned or escalated case.
  const legacy = action === undefined && a.revision === undefined;
  if (legacy) {
    if (a.status === "Reviewing" && f.status === "Open" && version === 0) action = "claim";
    else if (a.status === "Resolved" && f.legacyClaim && version === 1) action = "resolve";
    else stale();
  } else if (a.revision !== version || a.status !== undefined) stale();

  if (action === "claim") {
    if (mine || current || !["Open", "Escalated", "Reviewing"].includes(f.status)) stale();
    f.assignee = u;
    f.status = "Reviewing";
    if (legacy) f.legacyClaim = true;
  } else if (action === "resolve") {
    if (mine || current !== u) stale();
    f.status = "Resolved";
  } else if (action === "escalate") {
    if ((!mine && current !== u) || !["Open", "Reviewing"].includes(f.status)) stale();
    if (current) f.excluded = [...new Set([...(f.excluded || []), current])];
    delete f.assignee;
    f.status = "Escalated";
  } else stale();

  if (!legacy || action !== "claim") delete f.legacyClaim;
  f.revision = version + 1;
  f.updatedAt = Date.now();
}
