"use client"
import React,{useEffect,useState} from "react"
import {mapsCall} from "./maps-client.js"

export function NearbyPhone({request,gid,vehicle,radius}){
  const [available,enable]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,say]=useState("")
  const [code,show]=useState("")
  useEffect(()=>{
    const c=new AbortController()
    mapsCall(request,{op:"capabilities"},c.signal).then(r=>enable(!!r.passive)).catch(()=>{})
    return ()=>c.abort()
  },[request])
  useEffect(()=>{
    if(!code)return
    const hide=()=>show("")
    const timer=setTimeout(hide,120000)
    document.addEventListener("visibilitychange",hide)
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",hide)}
  },[code])
  async function change(start){
    setBusy(true);show("");say("")
    try{
      const result=await mapsCall(request,start?{op:"nearbyPair",gid,vehicle,radius}:{op:"nearbyOff"})
      if(start)show(result.code)
      say(start?"Enter the code in Wayfolk Trips within two minutes while parked.":"Phone alerts disconnected.")
    }catch{say(start?"Could not pair. Check driver approval and connection.":"Could not disconnect. Stop on your phone and retry.")}
    finally{setBusy(false)}
  }
  if(!available)return null
  return <details>
    <summary>Nearby alerts while locked</summary>
    <p>Pair one phone for {vehicle} requests within about {radius} km in this group. Pairing replaces any earlier nearby session. Your phone sends a rounded area for up to 30 minutes, even after you leave Drive.</p>
    <p>Stop in Wayfolk Trips or disconnect here. Browser controls only stop browser matching. Open Drive when parked to check availability.</p>
    <button type="button" className="outline" disabled={busy} onClick={()=>change(true)}>Get nearby phone code</button>
    {code&&<output>{code}</output>}
    <p role="status">{message}</p>
    <button type="button" className="outline" disabled={busy} onClick={()=>change(false)}>Disconnect nearby phone</button>
  </details>
}
