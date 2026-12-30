"use client"
import React,{useEffect,useRef,useState} from "react"
import {PushControl} from "./DeviceControls.jsx"
import {translate} from "./journey.js"
import {Bell,CalendarDays,MapPin,Clock3} from "lucide-react"
import {sendBoard} from "./board-client.js"
import {pickupWindowOpen} from "./schedule.js"
import {nearbyPickups} from "./availability.js"

export default function Availability({otherTimes,language,query,origin,member,rides,filters,count,request,choose,date,time,requireMobile,paused}){
  const t=x=>translate(language,x)
  const [settings,setSettings]=useState(false)
  const [options,setOptions]=useState(null)
  const [loading,setLoading]=useState(false)
  const [problem,setProblem]=useState("")
  const [watch,setWatch]=useState(false)
  const [found,setFound]=useState(false)
  const [expired,setExpired]=useState(false)
  const mounted=useRef(false)
  const attempted=useRef(false)
  // Direct matches render first. Only expand an empty search once,
  // without submitting a request or changing stop selections.
  useEffect(()=>{
    if(count||paused||expired||attempted.current||loading||options)return
    const timer=setTimeout(()=>{attempted.current=true;check()},450)
    return ()=>clearTimeout(timer)
  },[count,paused,expired,loading,options])
  const pickups=nearbyPickups(query,origin,member,rides)
  useEffect(()=>{
    mounted.current=true
    const check=()=>setExpired(!pickupWindowOpen(query.date,query.time))
    check()
    const timer=setInterval(check,15000)
    return ()=>{mounted.current=false;clearInterval(timer)}
  },[query])
  useEffect(()=>{
    if(expired){setWatch(false);setFound(false);return}
    if(!count){setFound(false);return}
    if(watch&&!paused){setFound(true);setWatch(false)}
  },[count,watch,paused,expired])
  async function check(){
    attempted.current=true;setLoading(true);setProblem("");setOptions(null)
    try{
      const response=await sendBoard({op:"read",alternatives:true,query,filters,pickupNames:count?[]:pickups.map(p=>p.name)},request)
      if(!Array.isArray(response.options))throw Error()
      if(mounted.current)setOptions(response.options)
    }catch(e){
      if(!mounted.current)return
      if(["SIGNED_OUT","VERIFY_MOBILE"].includes(e.code))return requireMobile()
      setProblem("Couldn’t check alternatives. Try again in a minute.")
    }finally{if(mounted.current)setLoading(false)}
  }
  if(expired)return <p className="wf-validation" role="status">{t("Pickup window ended. Choose a new time.")}</p>
  const visible=options?.filter(slot=>slot.type==="weekly"||(!count&&(slot.type!=="pickup"||pickups.some(p=>p.name===slot.from))))
  return <section className="wf-flex" data-compact={count>0} aria-label="Ride availability">
    {found&&<div className="wf-found" role="alert"><Bell size={19}/>{t("A matching ride is available. Review it below.")}</div>}
    {count>0&&<button className="outline" onClick={check} disabled={loading||paused}>
      <CalendarDays size={18}/>{t(loading?"Checking…":"Check next 3 weeks")}
    </button>}
    {!count&&loading&&<small role="status">{t("Checking other pickup times…")}</small>}
    {problem&&<small role="alert">{t(problem)}</small>}
    {visible&&<div className="wf-slots">
      <small role="status">{translate(language,visible.length?"Available when checked · Select to search again":"No alternatives found with your current filters.")}</small>
      {visible.map(slot=>{
        const place=slot.type==="pickup"?pickups.find(p=>p.name===slot.from):null
        if(slot.type==="pickup"&&!place)return null
        const Icon=place?MapPin:slot.type==="weekly"?CalendarDays:Clock3
        return <button key={JSON.stringify(slot)} disabled={paused} onClick={()=>choose(slot,place)}>
          <Icon size={19}/><span><b>{place?place.name:translate(language,slot.type==="weekly"?"Same weekday":"Another time")}</b>
          <small>{t(date(slot.date))} · {time(slot.time)} IST{place?" · "+(place.distance<100?"under 100 m":(place.distance/1000).toFixed(1)+" km")+" from your pin":""}</small></span>
        </button>
      })}
    </div>}
    {!count&&<details className="wf-more">
      <summary>{t("Other times and alerts")}</summary>
      {otherTimes}
      <div className="wf-flex-head">
        <small>{t("Check 90 minutes either side and the next three weeks in your community.")}</small>
        <small>{t(pickups.length?"Includes public stops within 1.5 km in a straight line.":origin?"No other known pickup stops within 1.5 km.":"Choose a pickup pin to include nearby public stops.")}</small>
        <button className="outline" onClick={check} disabled={loading||paused}>{t(loading?"Checking…":"Check alternatives")}</button>
      </div>
      <button className="wf-watch" aria-pressed={watch} disabled={!watch&&paused} onClick={()=>setWatch(!watch)}>
      <Bell size={17}/>{translate(language,watch?"Stop watching":"Notify me here")}
    </button>
    <small role="status">{t(watch?(paused?"Updates paused. Reconnect to continue.":"Watching this search while Explore is visible. Checks about every 30 seconds."):"One in-app alert for this search. Leaving Explore or changing filters stops it.")}</small>
    {!count&&!paused&&!filters.price&&!filters.space&&!filters.directOnly&&filters.maxDetourMinutes==null&&filters.vehicle==="Any vehicle"&&
      <details className="wf-alert-settings" onToggle={e=>setSettings(e.currentTarget.open)}>
        <summary>{t("Get an alert after leaving Explore")}</summary>
        {settings&&<PushControl request={request} query={query}/>}
      </details>}
    </details>}
  </section>
}
