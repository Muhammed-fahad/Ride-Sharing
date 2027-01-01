import type {CommunityState as Board,Flag} from "./domain/community.ts"
interface IncidentChange {op:string;id?:string;fid?:string;category:string;reason?:string;revision?:number;action?:string;status?:string;outcome?:string}
import {closeBookings} from "./trust.js"
import { view } from "./model.js";

import { contribution } from "./contribution.js";

export const costIssue = "Contribution dispute";
export const disputeReasons=Object.freeze(["Check the amount","Seat count is wrong","Only travelled part of the route","Payment or refund status","Unexpected fee"])
export const disputeOutcomes=Object.freeze(["Listed amount confirmed","Amount discrepancy found","Payment status needs separate review","Insufficient information"])
export const mismatches=["Wrong driver","Wrong vehicle","Wrong pickup point"]
export const safetyOutcomes=["Action taken","No action after review","Insufficient information","Referred for follow-up"]
export const items=["Phone","Bag","Wallet","Keys","Document","Other item"]
export const fraud="Suspected account fraud"
export const categories = Object.freeze([
  "Safety concern", "Harassment", "Misleading ride", "Privacy concern", "Unsafe pickup", ...mismatches, "Unsafe driving", "Route deviation", "Lost belongings", fraud, "Verification problem", "Account deletion problem", "Pickup or cancellation problem", "Booking or app problem", "Incorrect trip completion", costIssue,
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
      if(category==="Lost belongings"&&items.includes(f.reason??""))projected.reason=f.reason
      if(f.hold&&f.user!==u)projected.hold=true
      if(f.appealed)projected.appealed=true
      if(status==="Resolved"&&category!==costIssue&&safetyOutcomes.includes(f.outcome??""))projected.outcome=f.outcome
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
        f.rideId === ride.id && f.category === a.category && f.status !== "Resolved"))
      throw Error("You already have an active report for this ride.");
    const now = Date.now();
    const stored = s.rides.find(r => r.id === ride.id);
    if(!stored)throw Error("Booking unavailable.")
    const mismatch=mismatches.includes(a.category)
    const participant=!!stored.parentRide&&stored.status==="Confirmed"&&(stored.owner===u||stored.guest===u)
    if(a.category==="Incorrect trip completion"&&(!participant||!stored.boardedAt||!stored.finishedAt||stored.noShowAt))
      throw Error("Select a completed trip.")
    if((mismatch||a.category===fraud)&&!participant)throw Error("Select a confirmed booking.")
    if(a.category==="Lost belongings"&&(!participant||!items.includes(a.reason??"")))throw Error("Choose a lost item on a confirmed trip.")
    const subject=stored.owner===u?stored.guest:stored.owner
    const quote = billing ? contribution({...stored,noShowAt:stored.noShowAt}) : null;
    if(billing&&a.reason!==undefined&&!disputeReasons.includes(a.reason))throw Error("Select a contribution issue.")
    if (billing && !quote) throw Error("Booking amount unavailable.");
    // Preserve conflicts of interest even after withdrawal or cancellation.
    const excluded = [stored.owner,stored.guest].filter((id):id is string=>!!id && id!==u);
    s.flags.push({
      ...(a.category==="Lost belongings"?{reason:a.reason}:{}),
      ...(a.category===fraud?{subject}:{}),history:[{event:"filed",at:now,actor:u}],
      kind: "ride", excluded, user: u, rideId: ride.id, id: crypto.randomUUID(),
      ...(quote ? {quote,reason:a.reason??disputeReasons[0]} : {}), category: a.category, status: "Open", createdAt: now, updatedAt: now,
    });
    if(mismatch&&!stored.boardedAt&&!stored.finishedAt){
      closeBookings(s,r=>r.id===stored.id)
      s.trust=s.trust?.filter(t=>t.rideId!==stored.id||t.kind!=="share")
    }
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

  if(action==="appeal"){
    if(!mine||f.status!=="Resolved"||f.appealed||f.category===costIssue)stale()
    if(f.assignee)f.excluded=[...new Set([...(f.excluded??[]),f.assignee])]
    delete f.assignee
    delete f.outcome
    f.appealed=true
    f.status="Escalated"
  }else if(action==="suspend"){
    const target=f.subject
    if(mine||current!==u||f.category!==fraud||!target||target===u||target===f.user||
        !s.users[target]||s.trust?.some(t=>t.kind==="suspension"&&t.user===target))throw Error("Suspension unavailable.")
    closeBookings(s,r=>r.owner===target||r.guest===target)
    s.trust=(s.trust??[]).filter(t=>!(["contact","share","signal"].includes(t.kind)&&(t.user===target||t.target===target)))
    for(const t of s.trust)if(t.kind==="driver"&&t.user===target&&t.status!=="Revoked"){
      t.caseId=f.id
      t.status="Revoked"; t.revision=(t.revision??0)+1; t.reviewedAt=Date.now(); t.reviewer=u
    }
    f.hold=true
    s.trust.push({kind:"suspension",caseId:f.id,id:crypto.randomUUID(),user:target,created:Date.now(),reviewer:u})
    f.excluded=[...new Set([...(f.excluded??[]),u])]
    delete f.assignee
    f.status="Escalated"
  }else if(action==="restore"){
    const hold=s.trust?.find(t=>t.kind==="suspension"&&t.caseId===f.id)
    if(!hold||!f.hold||mine||current!==u||hold.reviewer===u||hold.user===u)throw Error("Independent review required.")
    s.trust=s.trust?.filter(t=>t!==hold)
    // Restoring access must never re-open trips or reinstate driver approvals.
    for(const t of s.trust??[])if(t.kind==="driver"&&t.user===hold.user&&t.status==="Revoked"&&t.caseId===f.id){
      t.status="Declined"
      t.revision=(t.revision??0)+1
      t.reviewedAt=Date.now()
    }
    delete f.hold
  }else if (action === "claim") {
    if (mine || current || !["Open", "Escalated", "Reviewing"].includes(f.status??"")) stale();
    f.assignee = u;
    f.status = "Reviewing";
    if (legacy) f.legacyClaim = true;
  } else if (action === "resolve") {
    if (mine || current !== u) stale();
    if(f.category!==costIssue){
      if(!safetyOutcomes.includes(a.outcome??""))throw Error("Choose a review outcome.")
      f.outcome=a.outcome
    }else{
      if(!disputeOutcomes.includes(a.outcome??""))throw Error("Select a review outcome.")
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
  f.history??=[]
  f.history.push({event:action!,actor:u,at:f.updatedAt,...(action==="resolve"?{outcome:f.outcome}:{})})
}
