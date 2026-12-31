"use client"
import {soon} from "./schedule.js"
import {SafetyRide, TripHelp} from "./Safety.jsx"
import JourneySummary from "./JourneySummary.jsx"
import {translate} from "./journey.js"
import RoadEstimate from "./RoadEstimate.jsx"
import {StreetMap} from "./StreetMap.jsx"
import {navigationUrl} from "./maps-client.js"
import {progress, canEndBeforeBoarding, canReportAbsence, pickupDeadline, maxAttempts} from "./trip-progress.js"
import TripSharing from "./TripSharing.jsx"
import StopMap from "./StopMap.jsx"
import {ReportRide} from "./Reports.jsx"
import {stopTime} from "./timetable.js"
import {isDriver} from "./booking-status.js"
import {TripChat} from "./TripChat.jsx"
import {TripSummary, BookingHeader, PickupUpdates, EndBooking} from "./Bookings.jsx"
import {detourText} from "./MatchCard.jsx"
import {useState, useEffect} from "react"
import {Search} from "lucide-react"
import {holdExpired, HOLD_MINUTES, departure, current, key} from "./model.js"
function StopNote({ride:r}) {
  if(!r.via) return detourText(r)?<small className="stop-note">{detourText(r)}</small>:null
  const pickup=r.from||r.pickup||r.start
  const estimate=stopTime(r,pickup)
  return <small className="stop-note">
    {pickup!==r.start && (estimate ? "Est. pickup at "+pickup+" · "+estimate+" · " : "Confirm pickup time with the driver · ")}
    {r.detourMinutes==null?"Detour unknown":r.detourMinutes===0?"No detour":r.detourMinutes+" extra min included"}
  </small>
}
export default function Ride({ autoReplace,setAutoReplace,seen, request, r, sync, retry, offline, act, from, to, data, live, busy, language }) {

  const [now,setNow]=useState(Date.now)
  const tr=x=>translate(language,x)
  const [responseVehicle,setResponseVehicle]=useState(r.query?.vehicle==="Bike"?"Bike":"Car")
  const [seats,setSeats]=useState(1)
  const [pickupCode,setPickupCode]=useState("")
  const driver=isDriver(r)
  const phase=progress(r,driver,now,departure(r))
  const nearbyReview=r.query?.mode==="nearby"&&!r.joined&&!r.mine
  const areaExpired=nearbyReview&&now-r.query.fixAt>=45000
  const needsTimer=!!phase&&!r.finishedAt||r.status==="Pending"||nearbyReview&&!areaExpired
  useEffect(()=>{
    if(!needsTimer)return
    const tick=setInterval(()=>setNow(Date.now()),nearbyReview||r.status==="Pending"?1000:5000)
    return ()=>clearInterval(tick)
  },[r.id,needsTimer,nearbyReview,r.status])
  const [elapsed, setElapsed] = useState(false)
  useEffect(() => {
    if (r.past) return
    const deadline = r.status==="Pending"?r.pendingUntil:departure(r)
    setElapsed(false)
    function checkTime() {
      if (Date.now() >= deadline) setElapsed(true)
    }
    const timer = setInterval(checkTime, 1000)
    checkTime()
    return () => clearInterval(timer)
  }, [r])
  if (!r.past && r.status!=="Confirmed" && (elapsed || holdExpired(r))) return <>
    <h2>{tr(r.status==="Pending" ? "Approval window ended" : "Departure time reached")}</h2>
    <p>{tr("Refresh to see the latest booking status.")}</p>
    <button className="primary" onClick={()=>act({op:"read"})}>{tr("Refresh board")}</button>
  </>
  function run(op) {
    if(op==="board")setPickupCode("")
    act(
      { op, id: r.id, from, to, revision:r.revision, ...(op==="join"?{seats,vehicle:responseVehicle}:{}), ...(op==="board"?{pickupCode}:{}) },
      tr(op==="noShow"?"Pickup missed · No contribution due":op === "join" ? "Sent for approval · Check My rides" : op==="approve"?"Booking approved · Check My rides":op==="leave"?(r.joined?"Withdrawal recorded":"Response declined"):op==="cancel"?(r.parentRide?"Booking cancelled":"Listing closed"):"Ride updated"),
    );
  }
  return (
    <>
      <BookingHeader language={language} r={r} now={now}/>
      {r.status==="Pending" && <section className="wf-approval wf-countdown" data-urgent={r.pendingUntil-now<=120000} lang={language}>
        <b>{translate(language,r.mine?"Your approval is needed":driver?"Waiting for the passenger":"Waiting for the driver")}</b>
        {r.pendingUntil-now<=120000&&<strong role="status">{translate(language,"Approval window closing soon")}</strong>}
        <span role="timer" aria-live="off">{tr("{m} min {s} s left").replace("{m}",Math.max(0,Math.floor((r.pendingUntil-now)/60000))).replace("{s}",Math.max(0,Math.floor((r.pendingUntil-now)/1000)%60))}</span>
        <progress max={HOLD_MINUTES*60000} value={Math.max(0,r.pendingUntil-now)} aria-label={tr("Time left for approval")}/>
        <small>{tr("Awaiting approval until")} {new Date(r.pendingUntil).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST. {tr("No seat is reserved until approval.")}</small>
        <b>{tr(r.mine?"Review the trip below, then accept or decline.":"No action needed. Check My rides for a response.")}</b>
      </section>}
      {live&&(phase||r.status==="Pending")&&!r.finishedAt&&<>
        {phase&&<TripHelp key={r.id} ride={r} language={language}/>}
        <section className="wf-trip-sync" data-stale={!!sync?.failed||offline} aria-label="Booking connection">
          <span role="status">{tr(offline?"Offline · Booking updates paused":sync?.checking?"Checking current booking…":sync?.failed?"Booking may be out of date":"Watching for booking updates")}</span>
          {sync?.at&&<small>{tr("Last checked at")} {new Date(sync.at).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>}
          {sync?.failed&&!sync?.checking&&!offline&&<button className="outline" disabled={busy} onClick={retry}>{tr("Retry update")}</button>}
        </section>
      </>}
      {!r.finishedAt&&<StopNote ride={r}/>}
      {phase&&<section className="wf-progress" lang={language} aria-label="Trip progress">
        <strong lang={language} role="status">{translate(language,phase.label)}</strong>
        {!driver&&!r.boardedAt&&!r.finishedAt&&<p>Check the driver’s name, pickup point and {r.vehicle} {r.plateEnd?"· plate ending "+r.plateEnd:"· plate unverified"}. If anything differs, stay out and report the mismatch. A code alone cannot verify identity.</p>}
        {phase.hint&&<p>{tr(phase.hint)}</p>}
        {driver&&!sync?.failed&&(!live||!offline)&&phase.label==="At pickup"&&r.pickupCode&&<p>{tr("Pickup code")} <strong data-testid="pickup-code">{r.pickupCode}</strong> · {tr("valid until")} {new Date(pickupDeadline(r,departure(r))).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}
        {phase.op==="board"&&<label>{tr("Pickup code")}<input inputMode="numeric" autoComplete="off" maxLength={6} value={pickupCode} onChange={e=>setPickupCode(e.target.value.replace(/\D/g,""))}/></label>}
        {phase.op==="board"&&r.codeAttempts>0&&<p role="alert">{tr("Code did not match. {n} attempts left.").replace("{n}",maxAttempts-r.codeAttempts)}</p>}
        {canReportAbsence(r,driver,now,departure(r))&&<button type="button" className="outline" disabled={busy||offline||sync?.failed} onClick={()=>{if(window.confirm(tr("Couldn’t meet? This ends the booking for both of you without boarding or a contribution.")))run("noShow")}}>{tr("Report missed pickup")}</button>}
        {phase.op&&<button type="button" className="primary" disabled={busy||offline||sync?.failed||(phase.op==="board"&&pickupCode.length!==6)} onClick={()=>{if(phase.op!=="finish"||window.confirm(tr("Has the passenger reached their stop? This marks the trip complete for both of you.")))run(phase.op)}}>{tr(phase.button)}</button>}
        {r.finishedAt&&!r.noShowAt&&<p>Completed at {new Date(r.finishedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}
        {r.finishedAt&&r.boardedAt&&<small>Ended by mistake? Choose Report this ride → Incorrect trip completion.</small>}
      </section>}
      {live&&phase&&!driver&&!r.finishedAt&&!r.boardedAt&&<label className="wf-consent">
        <input type="checkbox" checked={autoReplace===r.id} onChange={e=>setAutoReplace(e.target.checked?r.id:false)}/>
        {translate(language,"Search for replacements if my ride disappears. Never book automatically.")}
      </label>}
      {live&&<PickupUpdates {...{r,data,act,language}} busy={busy||offline||sync?.failed}/>}
      {live&&r.status==="Confirmed"&&r.parentRide&&!r.finishedAt&&now>=departure(r)-900000&&now<departure(r)+r.durationMinutes*60000&&
        <TripChat key={r.id} {...{request,driver,language,seen}} id={r.id} offline={offline||sync?.failed}/>}
      {r.finishedAt?<TripSummary ride={r} language={language}/>:<>
      <JourneySummary language={language} ride={r} from={r.from||from} to={r.to||to}/>
      {r.via&&<details><summary>Intermediate stops</summary>
        {[r.via,r.via2].filter(Boolean).map(stop=><p key={stop}>{stop} · {stopTime(r,stop)||"Time unconfirmed"}</p>)}
      </details>}
      <StopMap ride={r}/>
      {live&&r.pins?.some(Boolean)&&(r.mine||r.status==="Confirmed")&&<StreetMap key={r.id} points={r.pins} request={request}/>}
      {live&&!r.finishedAt&&r.status==="Confirmed"&&r.parentRide&&(r.mine||r.joined)&&<TripSharing key={"sharing-"+r.id} ride={r} request={request} language={language}/>}
      {live&&!r.finishedAt&&r.status==="Confirmed"&&(r.mine||r.joined)&&r.pins?.some(Boolean)&&
        <div className="wf-share"><small>Open directions while parked. Google Maps receives the selected public pin.</small>
          {r.pins.map((pin,i)=>navigationUrl(pin,r.vehicle)&&<button type="button" key={i}
            onClick={()=>window.open(navigationUrl(pin,r.vehicle),"_blank","noopener,noreferrer")}>
            Directions to {i===0?"pickup":i===r.pins.length-1?"destination":"stop "+i}</button>)}
        </div>}
      {r.kind==="offer" && <RoadEstimate ride={r} live={live}/>}
      <dl className="facts">
        {r.mine&&!r.parentRide&&<div><dt>{tr("Meeting point")}</dt><dd>{r.point}</dd></div>}
        <div><dt>{tr("Visible to")}</dt><dd>{r.p.co} {tr("only")}</dd></div>
      </dl>
      {r.seats&&r.kind==="offer"&&<p>{r.seats} {tr(r.seats>1?"passenger seats":"passenger seat")} · ₹{r.cost*r.seats} {tr("total")}</p>}
      {!r.mine&&!r.joined&&<small>{tr("Wayfolk charges no fees or cancellation penalty. Agree on any shared cost before travelling.")}</small>}
      {r.capacity>1&&<p>{r.capacity} {tr("passenger seats per leg")}</p>}
      {r.boardedAt||r.finishedAt?null:r.past||elapsed||now>=departure(r)?(canEndBeforeBoarding(r,now,departure(r))?
        <EndBooking language={language} key={r.id+"-"+r.revision} r={r} run={run} busy={busy||offline||!!sync?.failed}/>:phase?null:<p>{tr("Departure time has passed. This record is read-only.")}</p>):<>
      {!r.mine && !r.joined && (
        <>
          <div className="journey-check">
            <b>{tr(r.kind==="offer"?"Your pickup":"Passenger pickup")}</b>
            <div>{from} → {to}</div>
            <small>{from===r.start?r.point||tr("Shared after approval"):tr("Intermediate stop · Confirm the meeting point before travel.")} · {stopTime(r,from)||tr("Time to be confirmed")}</small>
          </div>
          {r.available>1&&<label>{tr("Seats to reserve")}<select value={seats} onChange={e=>setSeats(+e.target.value)}>
            {Array.from({length:r.available},(_,i)=><option key={i}>{i+1}</option>)}</select>
            <small>₹{r.cost} {tr("per seat")} · ₹{r.cost*seats} {tr("total")}. {tr("One pickup code covers your party.")}</small></label>}
          <div className="wf-approval">
            <b>{r.kind==="offer"?seats+" "+tr(seats===1?"seat":"seats")+" · ₹"+(r.cost*seats)+" "+tr("requested"):tr("Passenger budget")+" · ₹"+r.cost}</b>
            <small>{r.kind==="offer"?"₹"+r.cost+" × "+seats+" + ₹0 = ₹"+(r.cost*seats):"₹"+r.cost+" + ₹0 = ₹"+r.cost} · {translate(language,"No platform or cancellation fee. Nothing to pay now.")}</small>
            <span>{translate(language,r.kind==="offer"?"The driver must approve before your trip is confirmed.":"The passenger must approve before your trip is confirmed.")}</span>
            <small>{tr("Pending for up to {n} minutes. Approval shares names and pickup details and closes conflicting trips. Check My rides for updates.").replace("{n}",HOLD_MINUTES)}</small>
          </div>
          {r.vehicle==="Either"&&<label>Reviewed vehicle<select disabled={!!r.query?.vehicle} value={responseVehicle} onChange={e=>setResponseVehicle(e.target.value)}><option>Car</option><option>Bike</option></select></label>}
          {areaExpired&&<p role="status">Location expired. Close this request and go online in Drive for a fresh match.</p>}
          <button className="primary" disabled={busy||areaExpired||offline} onClick={() => run("join")}>
            {translate(language,r.kind === "offer" ? "Request seat" : "Offer a lift")}
          </button>
        </>
      )}
      {r.mine && r.status === "Pending" && <small>{tr("Confirming closes overlapping posts and responses for both people.")}</small>}
      {r.mine && r.status === "Pending" && (
        <button title="Confirm this trip for both people" disabled={busy||sync?.failed||(live&&offline)} className="primary" onClick={() => run("approve")}>
          {tr("Accept response")}
        </button>
      )}
      {(r.joined||r.mine)&&<EndBooking language={language} key={r.status+"-"+r.revision} r={r} run={run} busy={busy||offline||!!sync?.failed}/>}
      </>}
      </>}
      <ReportRide language={language} key={"report-"+r.id} ride={r} {...{data,act,live,busy,request}}/>
      {live&&<SafetyRide {...{data,r,act,busy}}/>}
    </>
  );
}

