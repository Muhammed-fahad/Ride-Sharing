"use client"
import {translate} from "./journey.js"
import {TripNotice} from "./TripChat.jsx"
import {sendBoard} from "./board-client.js"
import {soon} from "./schedule.js"
import React,{useEffect,useState} from "react"
import {ChevronRight,ShieldCheck,UserRound,MapPin} from "lucide-react"
import {bookingState,dashboard,isDriver,otherMember} from "./booking-status.js"
import {signals} from "./trust.js"
import {contribution} from "./contribution.js"
import {statements,downloadStatement} from "./commute.js"
import {departure} from "./model.js"

const clock=ts=>new Date(ts).toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"})
export function MyTrips({rides,details,date,time,request,seen,language}){
  const t=x=>translate(language,x)
  const [filter,setFilter]=useState("")
  const [now,tick]=useState(Date.now)
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),15000)
    return ()=>clearInterval(timer)
  },[])
  const groups=dashboard(rides,now)
  const active=groups.some(g=>g.title===filter)?filter:""
  if(!groups.length)return null
  return <section className="wf-trips" aria-label="My rides">
    {groups.length>1&&<div className="wf-tabs" role="group" aria-label="Filter my rides">
      <button aria-pressed={!active} onClick={()=>setFilter("")}>{t("All")} · {rides.length}</button>
      {groups.map(g=><button key={g.title} aria-pressed={active===g.title} onClick={()=>setFilter(g.title)}>{t(g.title)} · {g.rows.length}</button>)}
    </div>}
    {groups.filter(g=>!active||active===g.title).map(g=><section key={g.title}>
      <h2>{t(g.title)}</h2>
      <div className="grid rides">{g.rows.map(({ride:r,status})=>{
        const person=otherMember(r)
        const total=r.noShowAt?0:r.kind==="offer"?(r.seats||1)*r.cost:r.cost
        return <button key={r.id} className="trip wf-booking" onClick={()=>details(r)}>
          <span className="wf-line"><span className="wf-badge" data-group={g.title}>{t(status)}</span><ChevronRight size={18}/></span>
          {request&&g.title==="Active trips"&&r.status==="Confirmed"&&r.parentRide&&now<departure(r)+r.durationMinutes*60000&&
            <TripNotice {...{request,seen,language}} id={r.id}/>}
          <b>{t(date(r.date))} · {time(r.time)} IST</b>
          <span className="wf-itinerary">{r.from||r.start} → {r.to||r.end}</span>
          <span>{t(r.vehicle)} · {r.finishedAt?"":r.durationMinutes+" "+t("min")+" · "}{r.noShowAt?t("No charge"):r.kind==="request"?"₹"+total+" "+t("budget"):total?"₹"+total+" "+t(r.seats?"total":"per seat"):t("Free")}</span>
          {r.finishedAt&&r.boardedAt&&!r.noShowAt&&<small>{r.rated?"Rating submitted":"Rate your trip"} · View breakdown</small>}
          {g.title==="Pending"&&<small>{t("Approval by")} {clock(r.pendingUntil)} IST · {t("Seat unreserved")}</small>}
          <span className="wf-who">{person?t(person.role)+" · "+person.name:t(g.title==="Listings"?r.kind==="offer"?"Your offer":"Your request":isDriver(r)?"You drive":"You ride")}<small>{r.p.co}</small></span>
        </button>
      })}</div>
    </section>)}
  </section>
}
export function BookingHeader({r,now,language}){
  const t=x=>translate(language,x)
  const {step,status}=bookingState(r,now)
  const person=otherMember(r)
  const pending=r.status==="Pending"
  const listed=r.mine&&!r.parentRide&&!r.status
  const role=r.kind==="offer"?"Driver":"Passenger"
  return <>
    <h2>{person?t("Ride with")+" "+person.name:t(pending?"Review booking":r.kind==="offer"?"Ride offer":"Ride request")}</h2>
    {step!=null?<ol className="wf-steps" aria-label={t("Booking timeline")} lang={language}>
      {["Pending","Confirmed","Pickup","On board","Completed"].map((label,i)=>
        <li key={label} aria-current={i===step?"step":undefined} data-reached={i<=step}>{t(label)}</li>)}
    </ol>:r.status==="Expired"?<p>{t(status)}</p>:null}
    <div className="wf-counterpart">
      <UserRound size={24}/>
      <div><b>{person?t(person.role)+" · "+person.name:listed?t("Your listing"):pending||r.status==="Expired"?t("Community member"):t(role)+" · "+r.p.name}</b>
        <small>{r.p.co} · {t(r.vehicle)}{r.available?" · "+r.available+" "+t(r.available===1?"seat":"seats"):""}{r.instant?" · "+t("Ready now"):""}</small>
        {r.reviewed&&<small><ShieldCheck size={15}/> {t("Driver documents reviewed")}</small>}
        {!person&&!listed&&<small>{t("Names stay private until approval.")}</small>}
        {person&&r.rating&&<small>Member rating · {r.rating} / 5 from at least three people</small>}
        {r.foldingSpace&&<small>{t("Driver reports room for a folded wheelchair")}</small>}
      </div>
    </div>
    {person&&<details className="wf-extra">
      <summary>{translate(language,"About trust checks")}</summary>
      <p>{translate(language,r.reviewed?"The document review covers this vehicle type through the scheduled ride.":"No current document review shown for this vehicle type.")}</p>
      <p>{translate(language,"Ratings use the latest score from each of at least three members. They do not guarantee punctuality.")}</p>
    </details>}
    {person&&!r.finishedAt&&!r.boardedAt&&<div className="wf-meet"><MapPin size={20}/><div>
      <b>{r.point||r.start}</b><small>{t("Meeting point")} · {clock(departure(r))} IST</small>
    </div></div>}
  </>
}

export function TripSummary({ride:r,language}){
  const t=x=>translate(language,x)
  const [statement]=statements([r])
  const q=contribution(r)
  const elapsed=r.finishedAt-r.boardedAt
  return <section className="wf-trip-summary" aria-label="Trip summary">
    <header><span>{t(r.noShowAt?"Missed pickup":q?.budget?"Passenger budget":"Listed contribution")}</span>
      <strong>{!q?t("Unavailable"):q.missed?"₹0":"₹"+q.total}</strong></header>
    <h3>{r.from||r.start} → {r.to||r.end}</h3>
    <p>{t(r.vehicle)} · {t(isDriver(r)?"Driver":"Passenger")} · {new Date(r.finishedAt).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata"})}</p>
    <dl>
      {r.boardedAt&&!r.noShowAt&&Number.isFinite(elapsed)&&elapsed>=0&&<>
        <div><dt>{t("On board")}</dt><dd>{clock(r.boardedAt)} – {clock(r.finishedAt)} IST</dd></div>
        <div><dt>{t("Recorded duration")}</dt><dd>{elapsed<60000?t("Under 1 min"):Math.floor(elapsed/60000)+" "+t("min")}</dd></div>
      </>}
      {q&&!q.budget&&!q.missed&&<div><dt>{q.seats} {t(q.seats===1?"seat":"seats")}</dt><dd>₹{q.unit} {t("each")}</dd></div>}
      <div><dt>{t("Wayfolk fees")}</dt><dd>₹0</dd></div>
    </dl>
    {statement&&<button type="button" className="outline" onClick={()=>downloadStatement(statement)}>{translate(language,"Download trip summary")}</button>}
    <small>{t("Booking")} {r.id.slice(0,8)} · {t(q?.missed?"No charge for missed pickup.":q?.total===0?"No contribution requested.":"No money collected by Wayfolk. This summary does not confirm payment.")}</small>
  </section>
}

export function PickupUpdates({r,data,busy,act,language}){
  const t=x=>translate(language,x)
  const updates=(data.me?.activity||[]).filter(a=>a.bookingId===r.id&&signals.includes(a.message)).slice(0,3)
  const [latest,...previous]=updates
  const [now,tick]=useState(Date.now)
  const until=data.trust?.signalUntil||0
  useEffect(()=>{
    if(!until)return
    tick(Date.now())
    const timer=setInterval(()=>{
      tick(Date.now())
      if(Date.now()>=until)clearInterval(timer)
    },1000)
    return ()=>clearInterval(timer)
  },[until])
  const wait=Math.max(0,Math.ceil((until-now)/1000))
  const [message,setMessage]=useState("")
  if(!otherMember(r)||r.finishedAt||Date.now()>=departure(r)+r.durationMinutes*60000)return null
  const missing="I can’t find you. Are you at the agreed meeting point?"
  return <section className="wf-pickup">
    {!r.boardedAt&&!r.arrivedAt&&<div className="wf-meet-help">
      <b>{translate(language,"Meeting point")} · {r.point||r.start}</b>
      <button type="button" className="outline" disabled={busy||wait>0}
        onClick={()=>act({op:"signal",id:r.id,message:"Which entrance are you at?"},"Update sent")}>
        {translate(language,"Ask which entrance")}
      </button>
    </div>}
    {!r.boardedAt&&r.arrivedAt&&<div className="wf-meet-help">
      <b>{t("Meeting at")} {r.point||r.start}</b>
      <span>{t(isDriver(r)?"Can’t find your passenger?":"Can’t find your driver?")}</span>
      <button className="outline" type="button" disabled={busy||wait>0}
        onClick={()=>act({op:"signal",id:r.id,message:missing},"Update sent")}>
        {wait?t("Next update in {n} s").replace("{n}",wait):t("Ask if they’re here")}
      </button>
      <small>{t("If you still can’t meet, you can report a missed pickup from {time} IST.").replace("{time}",clock(Math.max(departure(r),r.arrivedAt)+300000))}</small>
    </div>}
    {latest&&<p role="status">{otherMember(r).name} · {clock(latest.at)} IST<br/><b>{t(latest.message)}</b></p>}
    {previous.length>0&&<details><summary>{t("Earlier updates")}</summary>{previous.map(item=><p key={item.id}>{clock(item.at)} IST · {t(item.message)}</p>)}</details>}
    {!r.boardedAt&&<div className="wf-quick-updates" aria-label="Quick pickup messages">
      {["I’m at the meeting point","Running five minutes late",...(latest?["Got it, thank you"]:[])].map(text=>
        <button key={text} type="button" className="outline" disabled={busy||wait>0}
          aria-label={t("Send")+" · "+t(text)} onClick={()=>act({op:"signal",id:r.id,message:text},"Update sent")}>{t(text)}</button>)}
    </div>}
    <details><summary>{t(r.boardedAt?"Send a private update":"Coordinate pickup")}</summary>
      <label>{t("Private update")}<select aria-label={t("Private update")} value={message} onChange={e=>setMessage(e.target.value)}>
        <option disabled value="">{t("Choose an update")}</option>
        {signals.map(m=><option key={m} value={m}>{t(m)}</option>)}
      </select></label>
      <button type="button" className="outline" disabled={busy||!message||wait>0} onClick={async()=>{
        if(await act({op:"signal",id:r.id,message},"Update sent"))setMessage("")
      }}>{t("Send update")}</button>
      <small>{wait?t("Next update in {n} s").replace("{n}",wait):t("Only the other member receives this update. Wait 30 seconds between messages.")}</small>
    </details>
  </section>
}

export function EndBooking({r,busy,run,language}){
  const t=x=>translate(language,x)
  const [review,setReview]=useState(false)
  const leave=r.joined||r.status==="Pending"
  const listing=!leave&&!r.parentRide
  const label=t(r.joined?"Withdraw from ride":leave?"Decline response":listing?"Close listing":"Cancel booking")
  if(!review)return <button className="outline danger" disabled={busy} onClick={()=>setReview(true)}>{label}</button>
  return <section className="wf-end" aria-label={t("Review cancellation")}>
    <b>{label}?</b>
    <p>{t(listing?"Pending responses will close. Confirmed bookings stay active.":r.status==="Pending"?"This response will close and the other member will be notified.":"This ends the booking for both people. The other member will be notified.")}</p>
    <button className="outline" disabled={busy} onClick={()=>setReview(false)}>{t(listing?"Keep listing":r.status==="Pending"?"Keep response":"Keep booking")}</button>
    <button className="outline danger" disabled={busy} onClick={()=>run(leave?"leave":"cancel")}>{t("Confirm cancellation")}</button>
  </section>
}

// A cancellation never reserves another seat. Preview the first other
// eligible offer and search again on selection to recheck availability.
export function ReplacementPreview({route,request,offline}){
  const [message,say]=useState("")
  useEffect(()=>{
    if(offline)return
    let active=true
    const slot=departure(route)>Date.now()?route:soon()
    const query={kind:"offer",gid:route.gid,from:route.start,to:route.end,date:slot.date,time:slot.time}
    say("Checking other rides…")
    sendBoard({op:"read",query},request).then(board=>{
      if(!active)return
      const option=board.rides.find(r=>r.kind==="offer"&&r.p.gid===route.gid&&!r.mine&&!r.joined&&
        r.id!==route.previous&&r.available>=(route.seats||1)&&departure(r)>Date.now())
      say(option?"Another option when checked · "+option.vehicle+" · "+clock(departure(option))+" IST · "+
        (option.cost?"₹"+option.cost+" per seat":"Free"):"No other ride found for your party at this time. Try adjusting your search.")
    }).catch(()=>{if(active)say("Couldn’t check other rides. Try searching again.")})
    return ()=>{active=false}
  },[route,request,offline])
  return <small role="status">{offline?"Reconnect to check other rides.":message}</small>
}
