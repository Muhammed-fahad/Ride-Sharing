"use client"
import React,{useState,useRef,useEffect} from "react"
import {mapsCall,navigationUrl} from "./maps-client.js"
import {coarsePoint,metres} from "./geo.js"

export function PickupAccess({pickup,request,choose}){
  const [notice,say]=useState("")
  const [places,list]=useState([])
  const [busy,setBusy]=useState(false)
  const active=useRef(null)
  useEffect(()=>()=>active.current?.abort(),[])
  function cancel(){
    active.current?.abort()
    setBusy(false)
    list([])
    say("")
  }
  async function run(walk){
    cancel()
    const controller=new AbortController()
    active.current=controller
    const signal=controller.signal
    setBusy(true)
    try{
      if(!walk){
        const result=await mapsCall(request,{op:"landmarks",points:[pickup]},signal)
        if(signal.aborted)return
        list(result.places)
        say(result.places.length?"Check the side of the road before choosing a stop.":"No nearby landmarks found.")
        return
      }
      say("Checking your location once…")
      const {coords,timestamp}=await new Promise((resolve,reject)=>
        navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:0,timeout:10000}))
      if(signal.aborted)return
      const age=Date.now()-timestamp
      if(!Number.isFinite(age)||age<0||age>15000||!Number.isFinite(coords.accuracy)||coords.accuracy<0||coords.accuracy>100)
        throw Error()
      const origin=coarsePoint(coords.latitude,coords.longitude)
      const gap=metres(origin,pickup)
      if(gap<1)return say("You’re near the pickup pin. Confirm the entrance with your driver.")
      if(gap>10000)return say("Choose a pickup within 10 km for a walking estimate.")
      say("Checking walking distance…")
      const result=await mapsCall(request,{op:"walk",points:[origin,pickup]},signal)
      if(!signal.aborted)say("About "+result.distance+" m · "+result.minutes+" min on foot. Check the gate and pedestrian access.")
    }catch{
      if(!signal.aborted)say(walk?"Walking estimate unavailable. Check location permission and GPS, then try again.":"Landmarks unavailable. Try again or use the map.")
    }finally{if(!signal.aborted)setBusy(false)}
  }
  return <details onToggle={e=>{if(!e.currentTarget.open)cancel()}}>
    <summary>Walking distance and pickup landmarks</summary>
    <small>For an office or apartment, confirm the public gate name and street side. Rounded pins may miss the entrance.</small>
    <button type="button" className="wf-open" disabled={busy} onClick={()=>run(true)}>Use location once for walking distance</button>
    <small>This sends a rounded location and pickup to Wayfolk and Geoapify for this estimate only. Your driver won’t see your location.</small>
    <button type="button" className="wf-open" disabled={busy} onClick={()=>run(false)}>Find stops and cafés near pickup</button>
    <small>Shares the pickup pin with Geoapify. Results cover about 600 m.</small>
    {busy&&<button type="button" onClick={cancel}>Cancel lookup</button>}
    <p role="status">{notice}</p>
    {places.map((place,i)=>choose?<button key={i} type="button" className="wf-place" onClick={()=>choose(place)}>{place.label}</button>:<p key={i}>{place.label}</p>)}
    <a href={navigationUrl(pickup,"Walk")} target="_blank" rel="noopener noreferrer">Walk to pickup in Google Maps</a>
  </details>
}
