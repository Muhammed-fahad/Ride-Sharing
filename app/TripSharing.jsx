"use client"
import {checkRoute} from "./deviation.js"
import {PhoneControl} from "./DeviceControls.jsx"
import React,{useEffect,useState} from "react"
import {mapsCall} from "./maps-client.js"
import {trackPickup} from "./driver-location.js"
import {StreetMap} from "./StreetMap.jsx"
import {translate} from "./journey.js"
import {departure} from "./model.js"

export default function TripSharing({ride,request,language}){
  const t=x=>translate(language,x)
  const driver=ride.kind==="offer"?ride.mine:ride.joined
  const [phone,setPhone]=useState(false)
  const [attempt,recheck]=useState(0)
  const [enabled,allow]=useState(null),[active,set]=useState(false)
  const [message,say]=useState(""),[point,mark]=useState(null)
  const [routeConsent,consent]=useState(false)
  const [canRoute,permit]=useState(false)
  const id=ride.id
  const start=departure(ride),end=start+ride.durationMinutes*60000
  useEffect(()=>{
    let mounted=true
    mapsCall(request,{op:"capabilities"}).then(c=>{if(mounted){allow(c.tracking===true);setPhone(c.phone===true)}}).catch(()=>{if(mounted)allow(false)})
    return ()=>{mounted=false}
  },[request,attempt])
  useEffect(()=>{
    if(!active)return
    let closed=false,session,cancel,timer,expiry,deadline
    function revoke(){
      if(session)mapsCall(request,{op:"stop",id,session}).catch(()=>{})
      session=null
    }
    function finish(){
      closed=true
      cancel?.();clearTimeout(timer);clearTimeout(expiry);clearTimeout(deadline)
      revoke()
      document.removeEventListener("visibilitychange",hidden)
      window.removeEventListener("pagehide",stop)
      window.removeEventListener("offline",fail)
    }
    function stop(){
      finish();mark(null);set(false);consent(false)
      say(driver?"Sharing stopped. A previously sent fix can remain visible for up to 45 seconds.":"Live view closed.")
    }
    function hidden(){if(document.hidden)stop()}
    function fail(){
      if(closed)return
      stop();say("Live location unavailable. Check access, GPS and trip time. Previous fixes expire within 45 seconds.")
    }
    async function watch(){
      try{
        const before=Date.now()
        const result=await mapsCall(request,{op:"watch",id})
        if(closed)return
        const remaining=result.ttl-(Date.now()-before)
        clearTimeout(expiry)
        if(result.point&&remaining>0){
          permit(result.routeConsent===true)
          mark(previous=>previous?.[0]===result.point[0]&&previous[1]===result.point[1]?previous:result.point);say("Approximate driver location · checking every 10 seconds")
          expiry=setTimeout(()=>{mark(null);say("Waiting for a fresh location.")},remaining)
        }else{mark(null);say("Waiting for the driver to share a fresh location.")}
        timer=setTimeout(watch,10000)
      }catch{fail()}
    }
    async function begin(){
      try{
        session=(await mapsCall(request,{op:"begin",id,routeConsent})).session
        if(closed)return revoke()
        cancel=trackPickup(navigator.geolocation,async(p,time)=>{
          try{
            const ack=await mapsCall(request,{op:"fix",id,session,point:p,sampled:Math.floor(time)})
            if(closed)return
            const remaining=Math.min(time+45000,ack.expires)-Date.now()
            if(!Number.isSafeInteger(ack.expires))return fail()
            if(remaining<=0)return fail()
            mark(p)
            clearTimeout(expiry)
            expiry=setTimeout(()=>{mark(null);say("Last update expired. Waiting for GPS.")},remaining)
            say("Sharing approximate location with this passenger.")
          }catch{fail()}
        },fail)
      }catch{fail()}
    }
    if(!navigator.onLine||document.hidden||Date.now()<start-900000||Date.now()>=end){fail();return}
    document.addEventListener("visibilitychange",hidden)
    window.addEventListener("pagehide",stop)
    window.addEventListener("offline",fail)
    deadline=setTimeout(stop,end-Date.now())
    if(driver)begin()
    else watch()
    return finish
  },[active,driver,end,id,request,start,routeConsent])
  function contact(event,target){
    const node=event.currentTarget.closest('[role="dialog"]')?.querySelector(target)
    if(!node)return
    const action=node.querySelector("summary,button:not(:disabled),select")
    if(node.tagName==="DETAILS")node.open=true
    action?.focus({preventScroll:true})
    node.scrollIntoView({block:"start"})
  }
  const inWindow=Date.now()>=start-900000&&Date.now()<end
  if(!enabled)return <div className="wf-share wf-contact-options">
    <small role="status">{t(enabled===null?"Checking live location availability…":"Live location is off.")}</small>
    {enabled===false&&!ride.boardedAt&&Date.now()<end&&<button type="button" onClick={e=>contact(e,".wf-pickup")}>{t("Go to pickup updates")}</button>}
    {enabled===false&&inWindow&&<button type="button" onClick={e=>contact(e,".wf-chat")}>{t("Open trip chat")}</button>}
    {enabled===false&&<button type="button" className="outline" onClick={()=>{allow(null);recheck(n=>n+1)}}>{t("Check location availability")}</button>}
    {driver&&phone&&<PhoneControl request={request} id={id} disconnectOnly/>}
  </div>
  return <div className="wf-share">
    <small>{driver?"Share rounded GPS with this confirmed passenger. Wayfolk stores the latest fix for up to 45 seconds of viewing. Map tiles can reveal the area to OpenStreetMap. Start while parked.":"With driver consent, watching sends rounded locations and stop pins to Geoapify for car ETA and route checks."} Available from 15 minutes before pickup until scheduled arrival. Leaving this view stops browser updates.</small>
    {driver&&!active&&ride.vehicle==="Car"&&ride.pins?.some(Boolean)&&<label><input type="checkbox" checked={routeConsent} onChange={e=>consent(e.target.checked)}/> Allow passenger ETA and route checks for this session. Geoapify receives rounded locations and stop pins while the passenger watches.</label>}
    {driver&&!active&&phone&&<PhoneControl request={request} id={id} routeConsent={routeConsent}/>}
    {!driver&&active&&point&&canRoute&&ride.vehicle==="Car"&&ride.pins?.[ride.boardedAt?1:0]&&
      <LiveEstimate scheduled={ride.boardedAt?end:start} key={ride.boardedAt?"drop":"pickup"} request={request} point={point} target={ride.pins[ride.boardedAt?1:0]} label={ride.boardedAt?"destination":"pickup"}/>}
    {!driver&&active&&point&&canRoute&&ride.boardedAt&&ride.vehicle==="Car"&&ride.pins?.[0]&&ride.pins[1]&&<RouteCheck key={JSON.stringify(ride.pins)} request={request} point={point} pins={ride.pins}/>}
    <button type="button" onClick={()=>{permit(false);if(active)consent(false);set(!active);mark(null);say(!active?"Connecting…":driver?"Stopped. The last fix expires within 45 seconds.":"")}}>
      {driver?(active?"Stop sharing":"Share my location"):(active?"Close live view":"Watch driver")}</button>
    <small role="status">{message}</small>
    {driver&&active&&point&&ride.vehicle==="Car"&&ride.pins?.[ride.boardedAt?1:0]&&
      <Estimate key={ride.boardedAt?"destination":"pickup"} point={point} target={ride.pins[ride.boardedAt?1:0]} request={request} label={ride.boardedAt?"destination":"pickup"}/>}
    {!driver&&active&&<StreetMap points={ride.pins||[]} driver={point} watch/>}
  </div>
}

// The driver opts in for one estimate. Never forward a passenger's live view.
function Estimate({point,target,request,label}){
  const [sample,choose]=useState(null)
  const [result,show]=useState("")
  useEffect(()=>{
    if(!sample||sample.point!==point)return
    const ctrl=new AbortController()
    mapsCall(request,{op:"route",points:[sample.point,sample.target]},ctrl.signal).then(route=>{
      if(!ctrl.signal.aborted)show(route.km+" km · about "+route.minutes+" min by car")
    }).catch(()=>{if(!ctrl.signal.aborted)show("Road estimate unavailable. Try again.")})
    return ()=>ctrl.abort()
  },[sample,point,request])
  return <>
    <small>While parked, send this rounded position and the {label} pin to Geoapify for one driving estimate.</small>
    <button type="button" disabled={sample?.point===point&&!result} onClick={()=>{show("");choose({point,target})}}>Estimate to {label}</button>
    {sample?.point===point&&<small role="status">{result||"Checking road time…"}</small>}
  </>
}


function LiveEstimate({point,target,request,label,scheduled}){
  const [estimate,show]=useState(null)
  const [lat,lng]=target
  useEffect(()=>{
    const ctrl=new AbortController()
    let timer
    async function refresh(){
      try{
        const result=await mapsCall(request,{op:"route",points:[point,[lat,lng]]},ctrl.signal)
        if(ctrl.signal.aborted)return
        const eta=Date.now()+result.minutes*60000
        const delay=Math.round((eta-scheduled)/60000)
        const arrival=new Date(eta).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"})
        show({point,text:result.minutes+" min · around "+arrival+" IST",delay})
      }catch{
        if(ctrl.signal.aborted)return
        show({point,text:"Road estimate unavailable. Retrying…"})
      }
      timer=setTimeout(refresh,30000)
    }
    refresh()
    return ()=>{ctrl.abort();clearTimeout(timer)}
  },[point,lat,lng,request])
  return <div role="status">Estimated time to {label} · {estimate?.point===point?estimate.text:"Checking roads…"}
    {estimate?.point===point&&estimate.delay>=5&&<p><b>About {estimate.delay} min behind schedule.</b> Use Trip chat to coordinate.</p>}
    <small>Includes estimated congestion. Traffic is not live.</small>
  </div>
}

function RouteCheck({request,point,pins}){
  const [stops]=useState(pins)
  const [legs,route]=useState(null)
  const [sample,record]=useState(null)
  useEffect(()=>{
    const ctrl=new AbortController()
    mapsCall(request,{op:"route",points:stops},ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted)route(result.legs||[])
    }).catch(()=>{if(!ctrl.signal.aborted)route([])})
    return ()=>ctrl.abort()
  },[stops,request])
  useEffect(()=>{
    if(!legs)return
    const timer=setTimeout(()=>record(previous=>checkRoute(previous,point,legs)),0)
    return ()=>clearTimeout(timer)
  },[point,legs])
  if(sample?.alert)return <p role="alert">You appear far from the suggested road route. Check with your driver when safe. Detours and GPS errors can cause this. Nobody has been alerted. <a href="tel:112">Dial 112 in India</a></p>
  return <small>{sample?.unavailable?"Route check unavailable":sample?"Checking against a suggested route while this view stays open":"Checking the suggested route…"}</small>
}
