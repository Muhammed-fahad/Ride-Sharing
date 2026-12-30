"use client"
import {Bell} from "lucide-react"
import {translate} from "./journey.js"
import {PushControl} from "./DeviceControls.jsx"
import React,{useEffect,useState} from "react"
import {allowAlerts} from "./dispatch-health.js"

export default function TripAlerts({request,activity,onReview,language}){
  const [enabled,set]=useState(false)
  const [message,say]=useState("")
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
    const timer=setInterval(poll,15000)
    document.addEventListener("visibilitychange",poll)
    return ()=>{ctrl.abort();clearInterval(timer);close();document.removeEventListener("visibilitychange",poll)}
  },[enabled,activity,request])
  return <section id="trip-alerts" className="activity wf-notifications">
    <h2 tabIndex={-1}><Bell size={19} aria-hidden="true"/>{translate(language,"Trip alerts")}</h2>
    <div className="wf-push-settings">
    <PushControl request={request} onReview={onReview}/>
    </div>
    <div className="wf-tab-settings">
    <label><input type="checkbox" checked={enabled} onChange={async e=>{
      if(!e.target.checked){set(false);say("");return}
      const granted=await allowAlerts(window.Notification)
      set(granted);say(granted?"":"Allow notifications in a supported browser or check updates here.")
    }}/> <span>{translate(language,"Trip alerts while this tab is in the background")}</span></label>
    <small>{message||translate(language,"Leave My rides open. Browser suspension can delay alerts. Location sharing stops when hidden.")}</small>
    </div>
  </section>
}
