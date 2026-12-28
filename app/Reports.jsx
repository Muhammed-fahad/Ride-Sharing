"use client";
import React from "react";
import {categories} from "./incidents.js";

export function ReportRide({ride, data, act, live, busy}) {
  if (ride.mine && !ride.peer) return null;
  const existing=data.incidents.find(c=>c.mine && c.rideId===ride.id && c.status!=="Resolved");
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
          {categories.map(c=><option key={c}>{c}</option>)}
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
