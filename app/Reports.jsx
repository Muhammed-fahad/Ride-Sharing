"use client";
import {Settlement} from "./Settlement.jsx";
import React from "react";
import {referenceText,contribution} from "./contribution.js";
import {categories,costIssue,disputeReasons,disputeOutcomes} from "./incidents.js";

export function ReportRide({ride, data, act, live, busy, request}) {
  const [open,setOpen]=React.useState(false);
  if (ride.mine && !ride.peer) return null;
  const booked=ride.parentRide && ride.status==="Confirmed" && (ride.mine||ride.joined);
  return <>
    {booked && <details className="ride-report" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>Cost breakdown and support</summary>
      <p>{referenceText(contribution(ride))}</p>
      {!ride.finishedAt&&<p>Wayfolk collects ₹0. No platform or cancellation fees. Confirm your share together before travelling.</p>}
      {open&&live&&request&&ride.finishedAt&&ride.boardedAt&&!ride.noShowAt&&ride.cost>0&&
        <Settlement key={ride.id} id={ride.id} request={request}/>}
      <ReportForm {...{ride,data,act,live,busy}} billing/>
    </details>}
    <ReportForm {...{ride,data,act,live,busy}}/>
  </>
}

function ReportForm({ride,data,act,live,busy,billing=false}) {
  const [reason,setReason]=React.useState(disputeReasons[0])
  const closed=billing&&data.incidents.find(c=>c.mine&&c.rideId===ride.id&&c.category===costIssue&&c.status==="Resolved")
  const existing=data.incidents.find(c=>c.mine && c.rideId===ride.id && c.status!=="Resolved" && (c.category===costIssue)===billing);
  if(billing) return existing ? <div className="wf-case">
      <p>Contribution dispute · {existing.status}</p>
      <small>Case {existing.id.slice(0,8)} · {existing.reason}</small>
      <CaseActions c={existing} {...{act,busy}}/>
    </div> :
    <>
      {closed&&<div className="wf-case"><b>Resolved · {closed.id.slice(0,8)}</b>
        <p>{closed.outcome||"Review closed"}</p><small>Closing a case does not change a payment.</small></div>}
      <label>Contribution issue<select value={reason} onChange={e=>setReason(e.target.value)}>
        {disputeReasons.map(value=><option key={value}>{value}</option>)}
      </select></label>
      <small>{live?"Your booking amount will be shared with eligible reviewers. No refund is issued automatically.":"Demo only. No support request will be sent."}</small>
      <button type="button" className="outline" disabled={busy} onClick={()=>act(
        {op:"reportRide",id:ride.id,category:costIssue,reason}, "Dispute saved in My rides")}>Dispute contribution</button>
    </>;
  if(existing) return <p>Your report · {existing.status}</p>;
  return <details className="ride-report">
    <summary>Report this ride</summary>
    <p>{live ? "Only you and eligible safety reviewers can see this report." : "Demo only. This report stays in this browser."} Reports are not monitored for emergencies.</p>
    <form onSubmit={e=>{
      e.preventDefault();
      act({op:"reportRide",id:ride.id,category:new FormData(e.currentTarget).get("category")},
        live ? "Report saved. Check My rides for updates." : "Demo report saved in My rides");
    }}>
      <label>Reason for reporting
        <select required name="category" defaultValue="">
          <option value="" disabled>Choose a reason</option>
          {categories.filter(c=>c!==costIssue).map(c=><option key={c}>{c}</option>)}
        </select>
      </label>
      <button disabled={busy} className="outline">Submit report</button>
    </form>
  </details>
}

export function Reports({data,act,busy}) {
  if (!data.incidents.length) return null;
  return <details className="case-list">
    <summary>Ride reports ({data.incidents.length})</summary>
    {data.incidents.map(c=><article key={c.id}>
      <div><b>{c.category}</b> · {c.status}
        <small>{c.mine?"Your report":"Safety review"} · Case {c.id.slice(0,8)} · {new Date(c.createdAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</small>
        {c.quote && <small>{referenceText(c.quote)} · No payment processed by Wayfolk</small>}
        {c.reason&&<small>{c.reason}</small>}
        {c.outcome&&<small>Outcome · {c.outcome}. Payment status is unchanged by this review.</small>}
        <small>Ride reference {c.rideId.slice(0,8)}</small>
      </div>
      <CaseActions c={c} act={act} busy={busy}/>
    </article>)}
  </details>
}

function CaseActions({c,act,busy}) {
  const [outcome,setOutcome]=React.useState("")
  const billing=c.category===costIssue
  if(c.status==="Resolved") return null;
  function submit(action,message) {
    act({op:"reviewIncident",fid:c.id,action,...(billing&&action==="resolve"?{outcome}:{}),revision:c.revision??0},message);
  }
  const canEscalate=(c.mine || c.assignedToMe) && c.status!=="Escalated";
  return <div>
    {c.status==="Escalated" && <small>Waiting for an independent reviewer.</small>}
    {c.assigned && <small>{c.assignedToMe ? "Assigned to you" : "Assigned to a reviewer"}</small>}
    {!c.mine && !c.assigned && <button className="outline" disabled={busy}
      onClick={()=>submit("claim","Review assigned to you")}>
      {c.status==="Open"?"Start review":"Claim review"}
    </button>}
    {c.assignedToMe&&billing&&<label>Review outcome<select value={outcome} onChange={e=>setOutcome(e.target.value)}>
      <option value="" disabled>Choose outcome</option>{disputeOutcomes.map(value=><option key={value}>{value}</option>)}
    </select></label>}
    {c.assignedToMe && <button className="outline" disabled={busy||(billing&&!outcome)}
      onClick={()=>submit("resolve","Report resolved")}>Mark resolved</button>}
    {canEscalate && <details>
      <summary>Escalate report</summary>
      <p>Request an independent review. The current reviewer will lose access. This sends no emergency alert.</p>
      <button className="outline" disabled={busy}
        onClick={()=>submit("escalate","Queued for independent review")}>Confirm escalation</button>
    </details>}
  </div>
}
