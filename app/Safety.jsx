"use client"
import React from "react"

import "./safety.css"
import {translate} from "./journey.js"

const date=value=>new Date(value).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST"
const submit=fn=>event=>{
  event.preventDefault()
  fn(Object.fromEntries(new FormData(event.currentTarget)))
}

function Review({item,act,busy}){
  const decide=(decision,fields)=>act({op:"reviewDriver",ref:item.id,revision:item.revision,decision,...fields},"Review updated")
  return <details>
    <summary>{item.name} · {item.vehicle} · {item.status}</summary>
    <p>Match the applicant’s on-screen reference in person. Check originals. Do not copy or photograph documents.</p>
    <code>{item.id}</code>
    {item.status==="Pending"?<form onSubmit={submit(fields=>decide("Approved",{...fields,authorized:true,identity:true,licence:true,registration:true,insurance:true}))}>
      {["Adult photo ID and name match","Valid licence for this vehicle","Registration matches plate and driver is authorized","Insurance is current"].map(label=>
        <label key={label}><input type="checkbox" required/> {label}</label>)}
      <label>Next review or ID expiry within one year, whichever comes first<input type="date" name="until" required/></label>
      <label>Licence expiry<input type="date" name="licenceUntil" required/></label>
      <label>Registration expiry<input type="date" name="registrationUntil" required/></label>
      <label>Insurance expiry<input type="date" name="insuranceUntil" required/></label>
      <label>Last four plate digits<input name="plateEnd" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required/></label>
      <small>Approval stops at midnight IST as the earliest date begins. Decline if anything appears altered or cannot be confirmed.</small>
      <button className="primary" disabled={busy}>Approve documents</button>
      <button className="outline" type="button" disabled={busy} onClick={()=>decide("Declined")}>Decline review</button>
    </form>:<button className="outline" disabled={busy} onClick={()=>window.confirm("Revoke this approval and close outstanding bookings for this vehicle type?")&&decide("Revoked")}>Revoke approval</button>}
  </details>
}

export function SafetyCenter({data:{trust={}},act,busy}){
  const {reviews=[],blocks=[]}=trust
  const [now,tick]=React.useState(Date.now)
  React.useEffect(()=>{
    const refresh=()=>tick(Date.now())
    const timer=setInterval(refresh,1000)
    document.addEventListener("visibilitychange",refresh)
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh)}
  },[])
  const following=(trust.following||[]).filter(t=>t.expires>now)
  const sharing=(trust.sharing||[]).filter(t=>t.expires>now)
  const contactCode=trust.contactCode?.expires>now?trust.contactCode:null
  const queue=reviews.filter(t=>!t.mine&&["Pending","Approved"].includes(t.status))
  const stop=id=>act({op:"stopShare",ref:id},"Sharing stopped")
  return <details id="safety-settings" className="wf-safety">
    <summary>Safety & driver checks {following.length>0&&" · Shared trips ("+following.length+")"}</summary>
    <h3>Trusted trips</h3>
    <p>Give a one-use code privately to someone you trust. They can share their stops and trip status with you. Refresh to check for updates.</p>
    {contactCode&&<p><code>{contactCode.code}</code> · expires {date(contactCode.expires)}</p>}
    <button disabled={busy} className="outline" onClick={()=>act({op:"contactCode"},"Code ready")}>{contactCode?"Replace code":"Get a 10-minute code"}</button>
    {following.map(t=><div key={t.id}><b>{t.start} → {t.end}</b><p>{t.date} · {t.time} IST · {t.stage} · until {date(t.expires)}</p>
      <button className="outline" disabled={busy} onClick={()=>stop(t.id)}>Stop following</button></div>)}
    {sharing.map(t=><div key={t.id}>Sharing until {date(t.expires)} <button className="outline" disabled={busy} onClick={()=>stop(t.id)}>Stop sharing trip</button></div>)}
    <h3>Drive with Wayfolk</h3>
    <p>Before offering a ride, show your reference, ID, licence, registration and insurance to a safety reviewer in person. Only use the vehicle reviewed. We store the decision, review dates and last four plate digits for pickup.</p>
    {reviews.filter(t=>t.mine).map(t=><p key={t.id}><b>{t.vehicle} · {t.status}</b> {t.expires&&date(t.expires)} {t.status==="Pending"&&<code>{t.id}</code>}</p>)}
    <form onSubmit={submit(({vehicle})=>act({op:"applyDriver",vehicle,attest:true},"Review requested"))}>
      <label>Vehicle for review<select name="vehicle"><option>Car</option><option>Bike</option></select></label>
      <label><input type="checkbox" required/> I’m an adult authorised to drive this vehicle.</label>
      <button className="outline" disabled={busy}>Request driver review</button>
    </form>
    {queue.length>0&&<h3>Review driver documents</h3>}
    {queue.map(item=><Review key={item.id} {...{item,act,busy}}/>)}
    {blocks.length>0&&<h3>Blocked members</h3>}
    {blocks.map(t=><div key={t.id}>Blocked {date(t.created)} <button className="outline" disabled={busy} onClick={()=>act({op:"unblock",ref:t.id},"Block removed")}>Unblock</button></div>)}
  </details>
}

export function TripHelp({ride,language}){
  const t=x=>translate(language,x)
  const [fix,setFix]=React.useState(null)
  const [message,say]=React.useState("")
  const [loading,setLoading]=React.useState(false)
  const sequence=React.useRef(0)
  const timer=React.useRef(null)
  function clear(){
    sequence.current++
    clearTimeout(timer.current)
    setFix(null);say("");setLoading(false)
  }
  React.useEffect(()=>{
    const hide=()=>{if(document.hidden)clear()}
    document.addEventListener("visibilitychange",hide)
    window.addEventListener("pagehide",clear)
    return ()=>{
      sequence.current++
      clearTimeout(timer.current)
      document.removeEventListener("visibilitychange",hide)
      window.removeEventListener("pagehide",clear)
    }
  },[])
  function locate(){
    clear()
    const attempt=sequence.current
    setLoading(true)
    say("Checking this phone’s location…")
    function unavailable(){
      if(sequence.current!==attempt)return
      setLoading(false)
      say("Location unavailable. Use a nearby landmark or street name.")
    }
    if(!navigator.geolocation)return unavailable()
    try{navigator.geolocation.getCurrentPosition(({coords,timestamp})=>{
      if(sequence.current!==attempt||document.hidden)return
      const age=Date.now()-timestamp
      if(!coords||![age,coords.latitude,coords.longitude,coords.accuracy].every(Number.isFinite)||
        age< -1000||age>15000||coords.accuracy<0||Math.abs(coords.latitude)>90||Math.abs(coords.longitude)>180)return unavailable()
      setLoading(false)
      say("")
      setFix({lat:coords.latitude.toFixed(5),lng:coords.longitude.toFixed(5),accuracy:Math.ceil(coords.accuracy),timestamp})
      timer.current=setTimeout(clear,60000-Math.max(age,0))
    },unavailable,{enableHighAccuracy:true,timeout:8000,maximumAge:0})}catch{unavailable()}
  }
  return <div className="wf-trip-help">
    <a href="tel:112">{t("SOS · Dial 112 in India")}</a>
    <small>{t("Opens your dialler. Wayfolk does not monitor emergencies.")}</small>
    <small>Without internet, use your phone dialler if service is available. Give a street or landmark. GPS may be inaccurate. Submit reports when reconnected.</small>
    <details onToggle={e=>{if(!e.currentTarget.open)clear()}}>
      <summary>{t("Emergency details")}</summary>
      {ride&&<p>{t("Planned trip")} · {ride.start} → {ride.end} · {ride.vehicle}</p>}
      <small>{ride&&t("These stops are not your current location.")} {t("Your location stays on this phone and clears within a minute.")}</small>
      <div role="status">
        {fix&&<p>Latitude {fix.lat} · Longitude {fix.lng}<br/>Reported accuracy {fix.accuracy} m · {date(fix.timestamp)}</p>}
        {t(message)}
      </div>
      <button type="button" disabled={loading} onClick={locate}>{t(fix?"Refresh location":"Show my location")}</button>
      {(fix||loading)&&<button type="button" onClick={clear}>{t("Clear location")}</button>}
    </details>
  </div>
}

export function SafetyRide({r,data,busy,act}){
  const confirmed=r.parentRide&&r.status==="Confirmed"&&(r.mine||r.joined)
  const share=data.trust?.sharing.find(t=>t.rideId===r.id)
  if(r.mine&&!r.parentRide)return null
  return <section className="wf-safety">

    {confirmed&&!r.finishedAt&&<>
      <b>Trusted contact</b>
      {share?<button disabled={busy} className="outline" onClick={()=>act({op:"stopShare",ref:share.id},"Sharing stopped")}>Stop sharing trip</button>:
        <details><summary>Share with a trusted contact</summary>
          <p>Ask them for a code from My rides → Safety. They’ll see stops, time and status until the trip ends or for up to 24 hours. GPS and member details stay private.</p>
          <form onSubmit={submit(({code})=>act({op:"shareTrip",id:r.id,code:code.trim().toLowerCase()},"Trip shared"))}>
            <label>Contact code<input required autoComplete="off" name="code" maxLength={16}/></label>
            <button disabled={busy} className="outline">Share trip status</button>
          </form>
        </details>}
    </>}
    {confirmed&&r.finishedAt&&r.boardedAt&&!r.noShowAt&&(r.rated?<p>Rating submitted</p>:
      <form onSubmit={submit(({score})=>act({op:"rateTrip",id:r.id,score:Number(score)},"Rating submitted"))}>
        <b>How was the trip?</b>
        <small>Your individual score stays private. Wayfolk shows an average on confirmed trips after ratings from at least three different members.</small>
        <label>Rate the other member<select required name="score" defaultValue=""><option disabled value="">Choose stars</option>{[5,4,3,2,1].map(x=><option key={x} value={x}>{x} / 5</option>)}</select></label>
        <button disabled={busy} className="outline">Submit rating</button>
      </form>)}
    <button className="outline" disabled={busy} onClick={()=>window.confirm("Block this member? This closes your shared bookings and prevents future matches. Report any safety concerns first.")&&act({op:"blockMember",id:r.id},"Member blocked")}>Block member</button>
  </section>
}

export function DeleteAccount({act,busy}){
  return <details className="wf-safety"><summary>Delete Wayfolk account</summary>
    <p>This permanently removes your profile, memberships and ride records and cancels open bookings. Safety reports may remain. Your external sign-in account stays active.</p>
    <form onSubmit={submit(({confirm})=>act({op:"deleteAccount",confirm}))}>
      <label>Type DELETE to confirm<input name="confirm" required pattern="DELETE" autoComplete="off"/></label>
      <button disabled={busy} className="outline">Permanently delete account</button>
    </form>
  </details>
}
