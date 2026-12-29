"use client"
import React,{useEffect,useState} from "react"
import {ArrowRight,ChevronRight,Clock3,Route} from "lucide-react"
import {translate} from "./journey.js"
import {nextTrip} from "./next-trip.js"

export function ResumeTrip({rides,gid,language,busy,offline,details}){
  const [now,tick]=useState(Date.now)
  useEffect(()=>{
    const check=()=>{if(!document.hidden)tick(Date.now())}
    const interval=setInterval(check,15000)
    document.addEventListener("visibilitychange",check)
    return ()=>{clearInterval(interval);document.removeEventListener("visibilitychange",check)}
  },[])
  const trip=nextTrip(rides,gid,now)
  if(!trip)return null
  const t=text=>translate(language,text)
  const pending=trip.rank===2
  const Icon=pending?Clock3:Route
  const time=new Date(trip.deadline).toLocaleString(language+"-IN",{
    day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"})
  function open(){
    const current=nextTrip(rides,gid,Date.now())
    if(current?.id!==trip.id){tick(Date.now());return}
    const ride=rides.find(r=>r.id===current.id)
    if(ride)details(ride)
  }
  return <section className="wf-resume" data-wait={pending} aria-label={t("Your next trip")} lang={language}>
    <button type="button" onClick={open} disabled={busy}>
      <span className="wf-resume-icon"><Icon size={21} aria-hidden="true"/></span>
      <span className="wf-resume-text">
        <strong>{t(trip.label)}</strong>
        <span className="wf-resume-route"><b>{trip.from}</b><ArrowRight aria-label={t("To")} size={16}/><b>{trip.to}</b></span>
        <small>{t(pending?"Approval deadline":"Pickup")} · {time} IST{offline?" · "+t("Offline"):""}</small>
      </span>
      <span className="wf-resume-open">{t("View trip")}<ChevronRight aria-hidden="true" size={18}/></span>
    </button>
  </section>
}
