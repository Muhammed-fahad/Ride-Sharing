import type {CommunityState as Board,Flag} from "./domain/community.ts"
interface IncidentChange {op:string;id?:string;fid?:string;category:string;reason?:string;revision?:number;action?:string;status?:string;outcome?:string}
import { view } from "./model.js";

import { contribution } from "./contribution.js";

export const costIssue = "Contribution dispute";
export const disputeReasons=Object.freeze(["Check the amount","Seat count is wrong","Only travelled part of the route","Payment or refund status","Unexpected fee"])
export const disputeOutcomes=Object.freeze(["Listed amount confirmed","Amount discrepancy found","Payment status needs separate review","Insufficient information"])
export const categories = Object.freeze([
  "Safety concern", "Harassment", "Misleading ride", "Privacy concern", "Unsafe pickup", "Pickup or cancellation problem", "Booking or app problem", costIssue,
]);
export const statuses = Object.freeze(["Open", "Reviewing", "Escalated", "Resolved"]);

// Joining the ride after claiming disqualifies the reviewer permanently.
function assignee(f:Flag) {
  return f.status === "Reviewing" && f.assignee&&!f.excluded?.includes(f.assignee) ? f.assignee : undefined;
}

// Explicitly project each field. A case is not permission to see the ride or reporter.
export function incidentsView(s:Board, u:string, admin = false) {
  return s.flags
    .filter(f => f.kind === "ride" && (f.user === u || (admin && !f.excluded?.includes(u))))
    .map(f => {
      const { id, rideId, category, status, createdAt, updatedAt } = f;
      const projected:Flag & {mine:boolean;assigned?:boolean;assignedToMe?:boolean} = { id, rideId, category, status, createdAt, updatedAt, mine: f.user === u };
      if (category === costIssue && f.quote) projected.quote = { ...f.quote };
      if(category===costIssue){
        if(disputeReasons.includes(f.reason??""))projected.reason=f.reason
        if(status==="Resolved"&&disputeOutcomes.includes(f.outcome??""))projected.outcome=f.outcome
      }
      if (status === "Reviewing") {
        const reviewer = assignee(f);
        projected.assigned = Boolean(reviewer);
        projected.assignedToMe = reviewer === u;
      }
      if (f.revision) projected.revision = f.revision;
      return projected;
    })
    .sort((a, b) => (b.createdAt??0) - (a.createdAt??0) || a.id.localeCompare(b.id));
}

export function incidentAction(s:Board, u:string, a:IncidentChange, admin = false) {
  if (a.op === "reportRide") {
    if (!categories.includes(a.category)) throw Error("Select a report category.");
    // Use the current viewer's permissions, including expiry and membership changes.
    const ride = view(s, u).rides.find((r:{id:string}) => r.id === a.id);
    if (!ride || (ride.mine && !ride.peer)) throw Error("This ride is unavailable to report.");
    const billing = a.category === costIssue;
    if (billing && (!(ride.mine || ride.joined) || ride.status !== "Confirmed" || !ride.parentRide))
      throw Error("Select a confirmed booking for contribution support.");
    if (s.flags.some(f => f.kind === "ride" && f.user === u &&
        f.rideId === ride.id && (f.category === costIssue) === billing && f.status !== "Resolved"))
      throw Error("You already have an active report for this ride.");
    const now = Date.now();
    const stored = s.rides.find(r => r.id === ride.id);
    if(!stored)throw Error("Booking unavailable.")
    const quote = billing ? contribution({...stored,noShowAt:stored.noShowAt}) : null;
    if(billing&&a.reason!==undefined&&!disputeReasons.includes(a.reason))throw Error("Select a contribution issue.")
    if (billing && !quote) throw Error("Booking amount unavailable.");
    // Preserve conflicts of interest even after withdrawal or cancellation.
    const excluded = [stored.owner,stored.guest].filter((id):id is string=>!!id && id!==u);
    s.flags.push({
      kind: "ride", excluded, user: u, rideId: ride.id, id: crypto.randomUUID(),
      ...(quote ? {quote,reason:a.reason??disputeReasons[0]} : {}), category: a.category, status: "Open", createdAt: now, updatedAt: now,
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
    if (mine || current || !["Open", "Escalated", "Reviewing"].includes(f.status??"")) stale();
    f.assignee = u;
    f.status = "Reviewing";
    if (legacy) f.legacyClaim = true;
  } else if (action === "resolve") {
    if (mine || current !== u) stale();
    if(f.category===costIssue&&a.outcome!==undefined){
      if(!disputeOutcomes.includes(a.outcome))throw Error("Select a review outcome.")
      f.outcome=a.outcome
    }
    f.status = "Resolved";
  } else if (action === "escalate") {
    if ((!mine && current !== u) || !["Open", "Reviewing"].includes(f.status??"")) stale();
    if (current) f.excluded = [...new Set([...(f.excluded || []), current])];
    delete f.assignee;
    f.status = "Escalated";
  } else stale();

  if (!legacy || action !== "claim") delete f.legacyClaim;
  f.revision = version + 1;
  f.updatedAt = Date.now();
}
