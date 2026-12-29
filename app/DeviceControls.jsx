"use client"
import React,{useState,useEffect} from "react"
import {mapsCall} from "./maps-client.js"

export function PushControl({request}){
  const [key,setKey]=useState("")
  const [enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false)
  const [notice,say]=useState("")
  useEffect(()=>{
    let live=true
    async function load(){
      const {pushKey}=await mapsCall(request,{op:"capabilities"})
      if(!live||!pushKey)return
      if(!navigator.serviceWorker||!window.PushManager){
        say("For closed-app alerts use a supported browser. On iPhone, add Wayfolk to the Home Screen and open it there.")
        return
      }
      const reg=await navigator.serviceWorker.register("/trip-worker.js")
      const sub=await reg.pushManager.getSubscription()
      const current=sub&&await mapsCall(request,{op:"pushStatus",endpoint:sub.endpoint})
      if(live){setEnabled(!!current?.enabled);setKey(pushKey)}
    }
    load().catch(()=>{if(live)say("Closed-app alerts unavailable.")})
    return ()=>{live=false}
  },[request])
  async function toggle(){
    setBusy(true)
    try{
      if(!enabled&&await Notification.requestPermission()!=="granted")throw Error()
      const reg=await navigator.serviceWorker.ready
      const old=await reg.pushManager.getSubscription()
      if(enabled){
        await mapsCall(request,{op:"pushOff"})
        setEnabled(false)
        if(old)await old.unsubscribe()
        say("Closed-app alerts off.")
      }else{
        if(old)await old.unsubscribe()
        const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
        try{
          const result=await mapsCall(request,{op:"pushOn",endpoint:sub.endpoint})
          if(!result.enabled)throw Error()
        }catch(error){await sub.unsubscribe();throw error}
        setEnabled(true);say("Closed-app alerts on for this device.")
      }
    }catch{say("Could not update alerts. Check permission or turn off notifications in browser settings.")}
    finally{setBusy(false)}
  }
  return <>
    {key&&<><button className="outline" type="button" disabled={busy} onClick={toggle}>
      {enabled?"Turn off closed-app alerts":"Enable closed-app alerts"}</button>
    <small>One device for up to 24 hours or until verification expires. Notifications contain no ride details. Use a personal phone.</small></>}
    {notice&&<small role="status">{notice}</small>}
  </>
}

export function PhoneControl({request,id,routeConsent,disconnectOnly=false}){
  const [code,setCode]=useState("")
  const [message,say]=useState("")
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    let mounted=true
    async function check(){
      if(document.hidden)return
      try{
        const info=await mapsCall(request,{op:"deviceStatus",id})
        if(!mounted)return
        if(!info.pairing)setCode("")
        say(info.connected?"Phone connected. Check the companion for GPS status.":info.pairing?"Waiting for the companion…":"")
      }catch{if(mounted)say("Phone status unavailable. Stop sharing in the companion.")}
    }
    check()
    const timer=setInterval(check,10000)
    const hide=()=>{if(document.hidden)setCode("");else check()}
    document.addEventListener("visibilitychange",hide)
    return ()=>{mounted=false;clearInterval(timer);document.removeEventListener("visibilitychange",hide)}
  },[request,id])
  async function run(op){
    setBusy(true);setCode("")
    try{
      const info=await mapsCall(request,{op,id,routeConsent})
      if(!document.hidden)setCode(info.code||"")
      say(info.code?"Waiting for the companion…":"Disconnected.")
    }catch{say("Check your connection and trip time. Stop sharing in the companion if needed.")}
    finally{setBusy(false)}
  }
  return <details>
    <summary>{disconnectOnly?"Manage companion connection":"Share while the phone is locked"}</summary>
    {!disconnectOnly&&<>
    <small>Use the Wayfolk companion while parked. A new code replaces the previous session. This keeps sharing with this passenger after leaving this page. Stop here or in the companion.</small>
    <button type="button" disabled={busy} onClick={()=>run("pair")}>Pair phone</button></>}
    {code&&<p>Enter in your companion within two minutes. Never send this to another person. <strong>{code.match(/.{4}/g).join(" ")}</strong></p>}
    <button type="button" disabled={busy} onClick={()=>run("disconnect")}>Disconnect phone</button>
    <small role="status">{message}</small>
  </details>
}
