"use client";
import {translate} from "./journey.js"
import {Settlement} from "./Settlement.jsx";
import React from "react";
import {referenceText,contribution} from "./contribution.js";
import {categories,items,mismatches,safetyOutcomes,fraud,costIssue,disputeReasons,disputeOutcomes} from "./incidents.js";

export function ReportRide({ride, data, act, live, busy, request, language}) {
  const t=x=>translate(language,x)
  const [open,setOpen]=React.useState(false);
  if (ride.mine && !ride.peer) return null;
  const booked=ride.parentRide && ride.status==="Confirmed" && (ride.mine||ride.joined);
  return <>
    {booked && <details className="ride-report" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>{t("Cost breakdown and support")}</summary>
      <p>{referenceText(contribution(ride))}</p>
      {!ride.finishedAt&&<p>Wayfolk collects ₹0. No platform or cancellation fees. Confirm your share together before travelling.</p>}
      {open&&live&&request&&ride.finishedAt&&ride.boardedAt&&!ride.noShowAt&&ride.cost>0&&
        <Settlement key={ride.id} id={ride.id} request={request}/>}
      <ReportForm {...{ride,data,act,live,busy,language}} billing/>
    </details>}
    <ReportForm {...{ride,data,act,live,busy,language}}/>
  </>
}

function ReportForm({ride,data,act,live,busy,language,billing=false}) {
  const t=x=>translate(language,x)
  const [selected,selectCategory]=React.useState("")
  const [reason,setReason]=React.useState(disputeReasons[0])
  const closed=billing&&data.incidents.find(c=>c.mine&&c.rideId===ride.id&&c.category===costIssue&&c.status==="Resolved")
  const existing=data.incidents.find(c=>c.mine && c.rideId===ride.id && c.status!=="Resolved" && (c.category===costIssue)===billing);
  if(billing) return existing ? <div className="wf-case">
      <p>Contribution dispute · {t(existing.status)}</p>
      <small>Case {existing.id.slice(0,8)} · {t(existing.reason)}</small>
      <CaseActions language={language} c={existing} {...{act,busy}}/>
    </div> :
    <>
      {closed&&<div className="wf-case"><b>Resolved · {closed.id.slice(0,8)}</b>
        <p>{closed.outcome||"Review closed"}</p><small>Closing a case does not change a payment.</small></div>}
      <label>{t("Contribution issue")}<select value={reason} onChange={e=>setReason(e.target.value)}>
        {disputeReasons.map(value=><option key={value} value={value}>{t(value)}</option>)}
      </select></label>
      <small>{live?"Your booking amount will be shared with eligible reviewers. No refund is issued automatically.":"Demo only. No support request will be sent."}</small>
      <button type="button" className="outline" disabled={busy} onClick={()=>act(
        {op:"reportRide",id:ride.id,category:costIssue,reason}, "Dispute saved in My rides")}>{t("Dispute contribution")}</button>
    </>;
  const active=data.incidents.filter(c=>c.mine&&c.rideId===ride.id&&c.status!=="Resolved")
  const booked=ride.parentRide&&ride.status==="Confirmed"&&(ride.mine||ride.joined)
  const choices=categories.filter(c=>(c!=="Incorrect trip completion"||booked&&ride.boardedAt&&ride.finishedAt&&!ride.noShowAt)&&c!==costIssue&&!active.some(x=>x.category===c)&&(booked||!(mismatches.includes(c)||c===fraud||c==="Lost belongings")))
  if(!choices.length)return <p>Check your cases in My rides.</p>
  return <details className="ride-report">
    <summary>{t("Report this ride")}</summary>
    {booked&&<p>For a mismatch, do not board. A mismatch report closes an unstarted booking. If the route feels unsafe, ask to stop somewhere safe if possible. For lost items, use support and keep contact details private.</p>}
    <p>{live ? t("Only you and eligible safety reviewers can see this report.") : "Demo only. This report stays in this browser."} {t("Reports are not monitored for emergencies.")}</p>
    <form onSubmit={e=>{
      e.preventDefault();
      const category=new FormData(e.currentTarget).get("category")
      if(mismatches.includes(category)&&!ride.boardedAt&&!ride.finishedAt&&!window.confirm("Report this mismatch and close the booking?"))return
      const fields=category==="Lost belongings"?{reason:new FormData(e.currentTarget).get("item")}:{}
      act({op:"reportRide",id:ride.id,category,...fields},
        live ? "Report saved. Check My rides for updates." : "Demo report saved in My rides");
    }}>
      <label>{t("Reason for reporting")}
        <select required name="category" defaultValue="" onChange={e=>selectCategory(e.target.value)}>
          <option value="" disabled>{t("Choose a reason")}</option>
          {choices.map(c=><option key={c} value={c}>{t(c)}</option>)}
        </select>
      </label>
      {selected==="Lost belongings"&&<label>Missing item<select required name="item" defaultValue="">
        <option disabled value="">Choose item type</option>{items.map(item=><option key={item}>{item}</option>)}
      </select></label>}
      <button disabled={busy} className="outline">{t("Submit report")}</button>
    </form>
  </details>
}

export function Reports({data,act,busy,details,language}) {
  const [scope,filter]=React.useState("all")
  const [needle,search]=React.useState("")
  const t=s=>translate(language,s)
  const cases=data.incidents||[]
  const shown=cases.filter(c=>(scope==="all"||(scope==="closed")===(c.status==="Resolved"))&&
    [c.id,c.rideId,c.category,c.status,t(c.category),t(c.status)].some(v=>v?.toLowerCase().includes(needle.trim().toLowerCase())))
  const recent=data.rides.filter(r=>r.parentRide&&(r.mine||r.joined)&&r.status==="Confirmed")
    .sort((a,b)=>(b.finishedAt||0)-(a.finishedAt||0)).slice(0,3)
  return <details className="case-list wf-support">
    <summary>{t("Help and ride reports")} ({cases.length})</summary>
    {data.me?.suspended&&<p role="alert">Account suspended. Booking and browsing are disabled. Reports you submitted remain available.</p>}
    <p>{t("Open a ride to report a problem or dispute a contribution. Reports are not monitored for emergencies.")}</p>
    {recent.map(r=><button type="button" key={r.id} className="outline" disabled={busy} onClick={()=>details(r)}>{r.start} → {r.end} · {r.date}</button>)}
    {cases.length>0&&<>
      <label>{t("Find a case")}<input type="search" maxLength={64} value={needle} onChange={e=>search(e.target.value)}/></label>
      <label>{t("Case status")}<select value={scope} onChange={e=>filter(e.target.value)}>
        <option value="all">{t("All cases")}</option><option value="open">{t("Unresolved")}</option><option value="closed">{t("Resolved")}</option>
      </select></label>
    </>}
    <p role="status">{shown.length} · {t("Ride reports")}</p>
    {shown.map(c=><article key={c.id}>
      <div><b>{t(c.category)}</b> · {t(c.status)}
        <small>{c.mine?"Your report":"Safety review"} · Case {c.id.slice(0,8)} · {new Date(c.createdAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</small>
        {c.updatedAt&&<small>{t("Last updated")} · {new Date(c.updatedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>}
        {c.quote && <small>{referenceText(c.quote)} · No payment processed by Wayfolk</small>}
        {c.reason&&<small>{t(c.reason)}</small>}
        {c.outcome&&<small>Outcome · {c.outcome}{c.category===costIssue&&". Payment status is unchanged by this review."}</small>}
        <small>Ride reference {c.rideId.slice(0,8)}</small>
      </div>
      <CaseActions language={language} c={c} act={act} busy={busy}/>
    </article>)}
  </details>
}

function CaseActions({c,act,busy,language}) {
  const t=x=>translate(language,x)
  const [outcome,setOutcome]=React.useState("")
  const billing=c.category===costIssue
  if(c.status==="Resolved") return c.mine&&!billing&&!c.appealed?<button className="outline" disabled={busy} onClick={()=>submit("appeal","Independent review requested")}>Appeal decision</button>:null;
  function submit(action,message) {
    act({op:"reviewIncident",fid:c.id,action,...(action==="resolve"?{outcome}:{}),revision:c.revision??0},message);
  }
  const canEscalate=(c.mine || c.assignedToMe) && c.status!=="Escalated";
  return <div>
    {c.status==="Escalated" && <small>Waiting for an independent reviewer.</small>}
    {c.assigned && <small>{c.assignedToMe ? "Assigned to you" : "Assigned to a reviewer"}</small>}
    {!c.mine && !c.assigned && <button className="outline" disabled={busy}
      onClick={()=>submit("claim","Review assigned to you")}>
      {c.status==="Open"?"Start review":"Claim review"}
    </button>}
    {c.assignedToMe&&c.hold&&<button className="outline" disabled={busy} onClick={()=>window.confirm("Lift this suspension? Bookings stay closed and driving requires a new review.")&&submit("restore","Suspension lifted")}>Lift suspension after review</button>}
    {c.assignedToMe&&!c.hold&&c.category===fraud&&<button className="outline" disabled={busy} onClick={()=>window.confirm("Have you independently confirmed fraud? This suspends the other participant, closes active bookings and escalates for a second review.")&&submit("suspend","Suspended and escalated")}>Suspend for verified fraud</button>}
    {c.assignedToMe&&<label>Review outcome<select value={outcome} onChange={e=>setOutcome(e.target.value)}>
      <option value="" disabled>Choose outcome</option>{(billing?disputeOutcomes:safetyOutcomes).map(value=><option key={value} value={value}>{t(value)}</option>)}
    </select></label>}
    {c.assignedToMe && <button className="outline" disabled={busy||!outcome}
      onClick={()=>submit("resolve","Report resolved")}>Mark resolved</button>}
    {canEscalate && <details>
      <summary>{t("Escalate report")}</summary>
      <p>{t("Request an independent review. The current reviewer will lose access. This sends no emergency alert.")}</p>
      <button className="outline" disabled={busy}
        onClick={()=>submit("escalate","Queued for independent review")}>{t("Confirm escalation")}</button>
    </details>}
  </div>
}
