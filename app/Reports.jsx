"use client";
import {Settlement} from "./Settlement.jsx";
import React from "react";
import {referenceText,contribution} from "./contribution.js";
import {categories,costIssue} from "./incidents.js";

export function ReportRide({ride, data, act, live, busy, request}) {
  const [open,setOpen]=React.useState(false);
  if (ride.mine && !ride.peer) return null;
  const booked=ride.parentRide && ride.status==="Confirmed" && (ride.mine||ride.joined);
  return <>
    {booked && <details className="ride-report" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>Cost breakdown and support</summary>
      <p>{referenceText(contribution(ride))}</p>
      <p>Wayfolk collects ₹0. No platform or cancellation fees. Confirm the amount together, especially for part of a route. This is not proof of payment.</p>
      {open&&live&&request&&ride.finishedAt&&ride.boardedAt&&!ride.noShowAt&&ride.cost>0&&
        <Settlement id={ride.id} request={request}/>}
      <ReportForm {...{ride,data,act,live,busy}} billing/>
    </details>}
    <ReportForm {...{ride,data,act,live,busy}}/>
  </>
}

function ReportForm({ride,data,act,live,busy,billing=false}) {
  const existing=data.incidents.find(c=>c.mine && c.rideId===ride.id && c.status!=="Resolved" && (c.category===costIssue)===billing);
  if(billing) return existing ? <p>Contribution dispute · {existing.status}</p> :
    <>
      <small>{live?"Your booking amount will be shared with eligible reviewers. No refund is issued automatically.":"Demo only. No support request will be sent."}</small>
      <button type="button" className="outline" disabled={busy} onClick={()=>act(
        {op:"reportRide",id:ride.id,category:costIssue}, "Dispute saved in My rides")}>Dispute contribution</button>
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
        <small>Ride reference {c.rideId.slice(0,8)}</small>
      </div>
      <CaseActions c={c} act={act} busy={busy}/>
    </article>)}
  </details>
}

function CaseActions({c,act,busy}) {
  if(c.status==="Resolved") return null;
  function submit(action,message) {
    act({op:"reviewIncident",fid:c.id,action,revision:c.revision??0},message);
  }
  const canEscalate=(c.mine || c.assignedToMe) && c.status!=="Escalated";
  return <div>
    {c.status==="Escalated" && <small>Waiting for an independent reviewer.</small>}
    {c.assigned && <small>{c.assignedToMe ? "Assigned to you" : "Assigned to a reviewer"}</small>}
    {!c.mine && !c.assigned && <button className="outline" disabled={busy}
      onClick={()=>submit("claim","Review assigned to you")}>
      {c.status==="Open"?"Start review":"Claim review"}
    </button>}
    {c.assignedToMe && <button className="outline" disabled={busy}
      onClick={()=>submit("resolve","Report resolved")}>Mark resolved</button>}
    {canEscalate && <details>
      <summary>Escalate report</summary>
      <p>Request an independent review. The current reviewer will lose access. This sends no emergency alert.</p>
      <button className="outline" disabled={busy}
        onClick={()=>submit("escalate","Queued for independent review")}>Confirm escalation</button>
    </details>}
  </div>
}
