"use client"
import {mapsCall} from "./maps-client.js"
import {Bell} from "lucide-react"
import {translate} from "./journey.js"
import {PushControl} from "./DeviceControls.jsx"
import React,{useEffect,useState} from "react"
import {allowAlerts} from "./dispatch-health.js"

// Opt-in belongs to the authenticated tab, independent of the visible screen.
export function useTabAlerts(request,activity){
  const [owner,bind]=useState(null)
  const enabled=!!request&&owner===request
  const set=value=>bind(value?()=>request:null)
  const [message,say]=useState("")
  useEffect(()=>{bind(null);say("")},[request])
  useEffect(()=>{
    if(!enabled)return
    const seen=new Set((activity||[]).map(x=>x.id))
    const ctrl=new AbortController()
    let busy=false,notice
    const close=()=>{notice?.close();notice=null}
    async function poll(){
      if(!document.hidden){close();return}
      if(busy||ctrl.signal.aborted||!navigator.onLine)return
      busy=true
      try{
        const result=await request("/api/board",{method:"POST",cache:"no-store",
          headers:{"x-wayfolk":"1","Content-Type":"application/json"},
          body:JSON.stringify({op:"read",activityOnly:true}),
          signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(8000)])})
        if(ctrl.signal.aborted)return
        if(result.status===401||result.status===403){
          set(false);say("Reopen your account to resume alerts.");return
        }
        if(!result.ok)return
        const {events}=await result.json()
        if(ctrl.signal.aborted||!document.hidden||!events.some(id=>!seen.has(id)))return
        close()
        try{
          notice=new window.Notification("Wayfolk",{body:"Open My rides to see an update.",silent:true,tag:"wayfolk-trip"})
          events.forEach(id=>seen.add(id))
        }catch{set(false);say("Browser alerts unavailable. Check My rides for updates.")}
      }catch{ /* Retry only while the same account view stays open. */ }
      finally{busy=false}
    }
    function changed(){
      if(window.Notification?.permission==="denied"){
        set(false);say("Notifications blocked. Check My rides for updates.");return
      }
      poll()
    }
    const timer=setInterval(changed,15000)
    window.addEventListener("online",changed)
    document.addEventListener("visibilitychange",changed)
    return ()=>{ctrl.abort();clearInterval(timer);close();window.removeEventListener("online",changed);document.removeEventListener("visibilitychange",changed)}
  },[enabled,activity,request])
  return {enabled,set,message,say}
}

export default function TripAlerts({request,alerts,onReview,language}){
  const {enabled,set,message,say}=alerts
  return <section id="trip-alerts" className="activity wf-notifications">
    <h2 tabIndex={-1}><Bell size={19} aria-hidden="true"/>{translate(language,"Trip alerts")}</h2>
    <small>{translate(language,"Your open posts automatically show matching requests and offers. Enable device alerts for updates while away.")}</small>
    <div className="wf-push-settings">
    <PushControl request={request} onReview={onReview}/>
    </div>
    <div className="wf-tab-settings">
    <label><input type="checkbox" checked={enabled} onChange={async e=>{
      if(!e.target.checked){set(false);say("");return}
      const granted=await allowAlerts(window.Notification)
      set(granted);say(granted?"":"Allow notifications in a supported browser or check updates here.")
    }}/> <span>{translate(language,"Trip alerts while this tab is in the background")}</span></label>
    <small>{message||translate(language,"Works across screens in this tab. Browser suspension can delay alerts. Reopen My rides to check.")}</small>
    </div>
  </section>
}

// Match summaries are short-lived and scoped to the current board session.
// No account, location or route data is written to browser storage.
export function usePostMatches(request,rides,mine,offline){
  const [snapshot,setSnapshot]=useState(null)
  const scope=JSON.stringify(rides.filter(r=>r.mine&&!r.past&&!r.parentRide&&!r.status&&!r.fullyBooked)
    .map(r=>r.id).sort())
  useEffect(()=>{
    if(!request||scope==="[]"||offline){setSnapshot(null);return}
    const ctrl=new AbortController()
    let busy=false
    async function check(){
      if(busy||document.hidden||ctrl.signal.aborted)return
      busy=true
      try{
        const result=await mapsCall(request,{op:"routeStatus",posts:true},ctrl.signal)
        if(!ctrl.signal.aborted)setSnapshot({request,scope,matches:result.matches||[]})
      }catch{
        if(!ctrl.signal.aborted)setSnapshot({request,scope,failed:true,matches:[]})
      }finally{busy=false}
    }
    check()
    const timer=setInterval(check,30000)
    document.addEventListener("visibilitychange",check)
    window.addEventListener("focus",check)
    return ()=>{
      ctrl.abort();clearInterval(timer)
      document.removeEventListener("visibilitychange",check)
      window.removeEventListener("focus",check)
    }
  },[request,scope,mine,offline])
  return !offline&&snapshot?.scope===scope&&snapshot.request===request?snapshot:{matches:[]}
}

export function MatchAlerts({alerts,onReview,disabled,language,time}){
  const t=s=>translate(language,s)
  if(alerts.failed)return <small role="status">{t("Couldn’t check for matches. We’ll retry automatically.")}</small>
  if(!alerts.matches.length)return null
  return <section className="wf-post-alerts" lang={language}>
    <h2><Bell size={18}/>{t("Matches for your posts")}</h2>
    {alerts.matches.map(m=><button type="button" key={m.id} disabled={disabled} onClick={()=>onReview(m)}>
      <b>{t(m.kind==="request"?"Passenger needs a ride":"Driver offering a ride")}</b>
      <span>{m.start} → {m.end}</span>
      <small>{m.date} · {time(m.time)} IST</small>
      <strong>{t(m.kind==="request"?"Review requests":"Review offers")} →</strong>
    </button>)}
  </section>
}
