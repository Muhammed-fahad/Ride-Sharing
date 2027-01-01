"use client"
import React,{useState,useEffect} from "react"
import {mapsCall} from "./maps-client.js"

export function PushControl({request,query,onReview}){
  const [preferences,configure]=useState(null)
  const [key,setKey]=useState("")
  const [enabled,setEnabled]=useState(false)
  const [expires,setExpires]=useState(0)
  const [testAt,setTestAt]=useState(0)
  const [busy,setBusy]=useState(false)
  const [notice,say]=useState("")
  useEffect(()=>{
    let live=true
    async function load(){
      const {pushKey}=await mapsCall(request,{op:"capabilities"})
      if(!live)return
      if(!pushKey){if(query)say('Device push is unavailable here. Check My rides when you return.');return}
      if(!navigator.serviceWorker||!window.PushManager||!window.Notification){
        say("For closed-app alerts use a supported browser. On iPhone, add Wayfolk to the Home Screen and open it there.")
        return
      }
      const reg=await navigator.serviceWorker.register("/trip-worker.js")
      const sub=await reg.pushManager.getSubscription()
      const current=sub&&await mapsCall(request,{op:"pushStatus",endpoint:sub.endpoint})
      if(live){
        setEnabled(!!current?.enabled&&Notification.permission==="granted")
        setExpires(current?.expires||0);configure(current)
        if(current?.enabled&&current.test&&Notification.permission==="granted"){
          const {started,state}=current.test
          if(typeof reg.getNotifications==="function")setTestAt(started+15000)
          say(({queued:"The test is pending. Reopen My rides after a minute to check again.",
            accepted:"The push service accepted the test. If it didn’t appear, check site and phone notification settings.",
            failed:"The push service did not accept the test. Try again in a minute.",
            unknown:"No send result was recorded. Try the immediate test while Wayfolk is open.",
            expired:"Enable alerts again on this device."})[state])
        }
        setKey(pushKey)
      }
    }
    load().catch(()=>{if(live)say("Closed-app alerts unavailable.")})
    return ()=>{live=false}
  },[request])
  useEffect(()=>{
    if(!enabled||!expires)return
    function check(){
      if(Date.now()>=expires||Notification.permission!=="granted"){
        setEnabled(false);setTestAt(0);say("Alerts expired or permission changed. Enable alerts again.")
      }
    }
    const timer=setTimeout(check,Math.max(0,expires-Date.now()+1))
    document.addEventListener("visibilitychange",check)
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",check)}
  },[enabled,expires])
  async function verifyNotice(){
    try{
      const reg=await navigator.serviceWorker.ready
      const notices=await reg.getNotifications({tag:"wayfolk-trip"})
      say(notices.some(n=>n.timestamp>=testAt)?
        "This browser reports a new Wayfolk notification. Check that it appeared on your phone.":
        "No new active Wayfolk notification found. It may be delayed or dismissed. Check your notification centre and permissions.")
    }catch{say("This browser cannot check active alerts. Look in your notification centre.")}
  }
  async function testDevice(delayed=false){
    setBusy(true)
    setTestAt(0)
    const started=Date.now()
    say("Sending a private test…")
    try{
      const reg=await navigator.serviceWorker.ready
      const sub=await reg.pushManager.getSubscription()
      const {state}=sub&&Notification.permission==="granted"?
        await mapsCall(request,{op:"pushTest",endpoint:sub.endpoint,delayed}):{state:"expired"}
      if(state==="expired")setEnabled(false)
      if(state==="scheduled"){
        if(typeof reg.getNotifications==="function")setTestAt(started+15000)
        say("Close Wayfolk now. A test will be attempted in 15 seconds. Check your notification centre before reopening.")
        return
      }
      if(state==="accepted"&&typeof reg.getNotifications==="function")setTestAt(started)
      say(({accepted:"Test accepted. Check your phone’s notification centre for Wayfolk. If missing, check browser and system permissions.",
        wait:"Wait a minute before sending another test.",expired:"Alerts expired or permission changed. Enable alerts again."})[state]||
        "Test failed. Check your connection and try again in a minute.")
    }catch{say("Could not send a test. Check your connection and try again.")}
    finally{setBusy(false)}
  }
  async function toggle(){
    setBusy(true)
    try{
      if(!enabled&&await Notification.requestPermission()!=="granted")throw Error()
      const reg=await navigator.serviceWorker.ready
      const old=await reg.pushManager.getSubscription()
      if(enabled){
        if(old)await mapsCall(request,{op:"pushOff",endpoint:old.endpoint})
        setEnabled(false);setTestAt(0);setExpires(0)
        if(old)await old.unsubscribe()
        say("Closed-app alerts off.")
      }else{
        if(old)await old.unsubscribe()
        const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
        try{
          const result=await mapsCall(request,{op:"pushOn",endpoint:sub.endpoint})
          if(!result.enabled)throw Error()
          setExpires(result.expires||0);configure(result)
        }catch(error){await sub.unsubscribe();throw error}
        setEnabled(true);say("Closed-app alerts on for this device.")
      }
    }catch{say("Could not update alerts. Check permission or turn off notifications in browser settings.")}
    finally{setBusy(false)}
  }
  return <>
    {key&&<><button className="outline" type="button" disabled={busy} onClick={toggle}>
      {enabled?"Turn off closed-app alerts":"Enable closed-app alerts"}</button>
    {enabled&&<button type="button" className="outline" disabled={busy} onClick={()=>testDevice()}>Send test alert</button>}
    {enabled&&<button type="button" className="outline" disabled={busy} onClick={()=>testDevice(true)}>Test after closing · 15 sec</button>}
    {enabled&&preferences&&onReview&&<AlertPreferences request={request} initial={preferences} onSaved={configure}/>}
    {enabled&&!!testAt&&<button type="button" className="outline" disabled={busy} onClick={verifyNotice}>Check this device</button>}
    {enabled&&!!expires&&<small>Alerts expire {new Date(expires).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST.</small>}
    <small>Enabling another device moves alerts and active preferences to it. Pickup reminders start five minutes before departure. Alerts last up to 24 hours or until verification expires. Notifications contain no ride details. Use a personal phone.</small></>}
    <RouteWatch {...{request,query,onReview,enabled}}/>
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
        say(info.paused?"Sharing paused. Pair again when live location returns.":info.connected?
          info.fresh?"Phone connected · latest GPS update valid when checked.":"Phone paired. Waiting for the first GPS update.":
          info.pairing?"Waiting for the companion…":"")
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

function RouteWatch({request,query,onReview,enabled}){
  const [state,setState]=useState(null)
  const [pending,setPending]=useState(false)
  const [problem,setProblem]=useState("")
  useEffect(()=>{
    let active=true
    async function load(){
      if(document.hidden)return
      try{
        const data=await mapsCall(request,{op:"routeStatus"})
        if(active)setState(data)
      }catch{if(active)setProblem("Couldn’t check your route alert. Reopen My rides to retry.")}
    }
    load()
    const refresh=onReview?setInterval(load,30000):null
    document.addEventListener("visibilitychange",load)
    return ()=>{active=false;clearInterval(refresh);document.removeEventListener("visibilitychange",load)}
  },[request])
  async function save(op){
    setPending(true);setProblem("")
    try{setState(await mapsCall(request,{op,query:op==="routeOn"?query:undefined}))}
    catch{setProblem("Couldn’t change the alert. Check your connection, community and pickup time.")}
    finally{setPending(false)}
  }
  if(!state&&!problem)return null
  return <div className="wf-route-watch">
    {(query||state?.active)&&<small>{enabled?"Device alerts are enabled.":"Check My rides for results. This watch works without device notifications."}</small>}
    {state?.active&&<small role="status">Watching one route until {new Date(state.until).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST.</small>}
    {state?.match&&onReview&&<>
      <b>{state.match.kind==="request"?"New ride request":"New offer"} · {state.match.start} → {state.match.end}</b>
      <button className="outline" onClick={()=>onReview(state.match)}>Check current availability</button>
    </>}
    {state?.gone&&<small>That match is no longer available.</small>}
    {query&&state&&<>
      <small>One alert for {query.kind==="request"?"a new passenger request between your stops":"a new driver offer, including rides that pass through your stops"}, within 30 minutes of pickup. Up to 24 hours. This replaces your previous alert. Delivery can be delayed.</small>
      <button type="button" className="outline" disabled={pending} onClick={()=>save("routeOn")}>{state.active?"Replace route alert":"Alert me after I leave"}</button>
    </>}
    {(state?.active||state?.match||state?.gone)&&<button type="button" className="outline" disabled={pending} onClick={()=>save("routeOff")}>{state.active?"Stop route alert":"Dismiss route alert"}</button>}
    {problem&&<small role="alert">{problem}</small>}
  </div>
}

const asTime=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0")
const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3))
function AlertPreferences({request,initial,onSaved}){
  const [mask,select]=useState(initial.categories)
  const [quiet,enable]=useState(initial.quietStart!==initial.quietEnd)
  const [start,from]=useState(asTime(quiet?initial.quietStart:1320))
  const [end,to]=useState(asTime(quiet?initial.quietEnd:420))
  const [saving,setSaving]=useState(false)
  const [status,say]=useState("")
  async function save(e){
    e.preventDefault()
    if(saving)return
    if(quiet&&start===end)return say("Choose different start and end times.")
    setSaving(true)
    try{
      const sub=await (await navigator.serviceWorker.ready).pushManager.getSubscription()
      const updated=await mapsCall(request,{op:"pushPreferences",endpoint:sub.endpoint,
        categories:mask,quietStart:quiet?minutes(start):0,quietEnd:quiet?minutes(end):0})
      if(!updated.enabled)throw Error()
      onSaved(updated)
      say("Alert settings saved.")
    }catch{say("Could not save. Check your connection and device subscription.")}
    finally{setSaving(false)}
  }
  return <details className="wf-prefs">
    <summary>Alert categories and quiet hours</summary>
    <form onSubmit={save} onChange={()=>say("")}>
      <fieldset disabled={saving}>
        <legend>Closed-app alerts on this device</legend>
        {["Booking updates","Route matches","Trip messages","Incoming calls"].map((label,i)=>
          <label key={label}><input type="checkbox" checked={!!(mask&(1<<i))} onChange={()=>select(mask^(1<<i))}/>{label}</label>)}
        <label><input type="checkbox" checked={quiet} onChange={e=>enable(e.target.checked)}/>Quiet hours</label>
        {quiet&&<>
          <label>From (IST)<input required type="time" value={start} onChange={e=>from(e.target.value)}/></label>
          <label>Until (IST)<input required type="time" value={end} onChange={e=>to(e.target.value)}/></label>
          <small>Quiet hours skip all automatic push alerts, including calls. Test alerts still work.</small>
        </>}
        <small>Saving clears queued alerts. Settings expire with this device subscription. My rides still shows updates.</small>
        <button className="outline" type="submit">Save alert settings</button>
      </fieldset>
      <small role="status">{status}</small>
    </form>
  </details>
}
