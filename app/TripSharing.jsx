"use client"
import React,{useEffect,useState} from "react"
import {mapsCall} from "./maps-client.js"
import {trackPickup} from "./driver-location.js"
import {StreetMap} from "./StreetMap.jsx"
import {departure} from "./model.js"

export default function TripSharing({ride,request}){
  const driver=ride.kind==="offer"?ride.mine:ride.joined
  const [enabled,allow]=useState(false),[active,set]=useState(false)
  const [message,say]=useState(""),[point,mark]=useState(null)
  const id=ride.id
  const start=departure(ride),end=start+ride.durationMinutes*60000
  useEffect(()=>{
    let mounted=true
    mapsCall(request,{op:"capabilities"}).then(c=>{if(mounted)allow(c.tracking)}).catch(()=>{})
    return ()=>{mounted=false}
  },[request])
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
    }
    function stop(){
      finish();mark(null);set(false)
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
          mark(result.point);say("Approximate driver location · checking every 10 seconds")
          expiry=setTimeout(()=>{mark(null);say("Waiting for a fresh location.")},remaining)
        }else{mark(null);say("Waiting for the driver to share a fresh location.")}
        timer=setTimeout(watch,10000)
      }catch{fail()}
    }
    async function begin(){
      try{
        session=(await mapsCall(request,{op:"begin",id})).session
        if(closed)return revoke()
        cancel=trackPickup(navigator.geolocation,async(p,time)=>{
          try{
            await mapsCall(request,{op:"fix",id,session,point:p,sampled:Math.floor(time)})
            if(closed)return
            const remaining=45000-(Date.now()-time)
            if(remaining<=0)return fail()
            mark(p)
            clearTimeout(expiry)
            expiry=setTimeout(()=>mark(null),remaining)
            say("Sharing approximate location with this passenger.")
          }catch{fail()}
        },fail)
      }catch{fail()}
    }
    if(document.hidden||Date.now()<start-900000||Date.now()>=end){fail();return}
    document.addEventListener("visibilitychange",hidden)
    window.addEventListener("pagehide",stop)
    deadline=setTimeout(stop,end-Date.now())
    if(driver)begin()
    else watch()
    return finish
  },[active,driver,end,id,request,start])
  if(!enabled)return null
  return <div className="wf-share">
    <small>{driver?"Share rounded GPS with this confirmed passenger. Wayfolk stores the latest fix for up to 45 seconds of viewing. Map tiles can reveal the area to OpenStreetMap. Start while parked.":"The driver can share an approximate location for this booking."} Available from 15 minutes before pickup until scheduled arrival. Leaving this view stops updates.</small>
    <button type="button" onClick={()=>{set(!active);mark(null);say(!active?"Connecting…":driver?"Stopped. The last fix expires within 45 seconds.":"")}}>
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
