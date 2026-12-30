"use client"
import React,{useEffect,useState} from "react"
import {mapsCall} from "./maps-client.js"
import {driveQuote} from "./contribution.js"

export function OnlinePlaces({enabled,setEnabled}){
  return <div className="wf-online">
    <button type="button" aria-pressed={enabled} onClick={()=>setEnabled(!enabled)}>
      Online suggestions · {enabled?"On":"Off"}
    </button>
    <small>When on, Geoapify receives new stop searches after 3 characters. Choose a result to pin it.</small>
  </div>
}

// Remount on a new ordered set of public pins. Never send a device fix or
// implicitly authorize matching, even if a preview was already requested.
export function RouteGuide({points,request,quote,onQuote}){
  const [state,setState]=useState("idle")
  const signature=JSON.stringify(points)
  useEffect(()=>{
    if(state!=="loading")return
    const controller=new AbortController()
    const pins=JSON.parse(signature)
    mapsCall(request,{op:"route",points:pins},controller.signal).then(result=>{
      if(controller.signal.aborted)return
      const next=driveQuote(pins,result)
      if(!next)throw Error()
      onQuote(next)
      setState("idle")
    }).catch(()=>{if(!controller.signal.aborted)setState("failed")})
    return ()=>controller.abort()
  },[state,signature,request,onQuote])
  if(!request||!points.every(Boolean))return null
  return <div className="wf-guide" role="status">
    {quote?<><strong>{quote.km} km · {quote.minutes} min by car</strong>
      <small>Estimated congestion included · no live traffic or waiting time.</small></>:<>
      <button type="button" disabled={state==="loading"} onClick={()=>setState("loading")}>
        {state==="loading"?"Calculating…":state==="failed"?"Retry car estimate":"Estimate by car"}
      </button>
      <small>{state==="failed"?"No route available. Enter the time manually. ":""}Estimation sends these public pins to Geoapify.</small>
    </>}
  </div>
}
