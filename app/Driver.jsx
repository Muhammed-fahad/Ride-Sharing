"use client"
import {NearbyPhone} from "./NearbyPhone.jsx"
import React,{useState,useEffect,useRef,useMemo,useEffectEvent} from "react"
import {Radio,ArrowRight} from "lucide-react"
import {createDispatch} from "./dispatch.js"
import {allowAlerts,showAlert,dispatchSignal} from "./dispatch-health.js"
import {demoRoadGraph} from "./roads.js"
import localRoads from "./local-roads.json"
import {createDriverMatcher} from "./driver.js"
import {trackPickup} from "./driver-location.js"
import {metres} from "./geo.js"
import {areaPoint,radii} from "./nearby.js"
import {PlaceSearch} from "./StreetMap.jsx"
import {translate} from "./journey.js"
import {pickupWindowOpen,soon} from "./schedule.js"
import {day,key} from "./model.js"

export default function Driver({draft,saveDraft,language,live,request,alerts,setAlerts,member,list,rides,groupId,limit,context,details,
    online,setOnline,refreshing,problem,from,to,setDriveQuery,when,pickupTime,leave,clock=Date.now}) {
  const [nextPickup]=useState(()=>new Date(clock()+19800000+1800000).toISOString())
  const [date,setDate]=useState(draft?.date??(live?nextPickup.slice(0,10):when))
  const [time,setTime]=useState(draft?.time??(live?nextPickup.slice(11,16):pickupTime))
  const [preferredVehicle,setVehicle]=useState(draft?.vehicle??"Car")
  const [horizon,setHorizon]=useState(live?60:2880)
  const [mode,setMode]=useState("route")
  const [pins,setPins]=useState([null,null])
  const [cap,setCap]=useState(5)
  const near=mode==="nearby",road=mode==="road"
  const [radius,setRadius]=useState(1)
  const [moving,setMoving]=useState(false)
  const [fixAt,setFixAt]=useState(null)
  const vehicle=road?"Car":preferredVehicle
  const [planned,setPlanned]=useState(draft?.route??(live?["","",""]:[from,"",to]))
  const [mapped,setMapped]=useState(["","",""])
  const route=road?mapped:planned
  // Only retain the named itinerary in this membership. Never restore GPS, consent or an online session.
  useEffect(()=>{
    if(live)saveDraft({gid:groupId,date,time,vehicle:preferredVehicle,route:planned})
  },[live,saveDraft,groupId,date,time,preferredVehicle,planned])
  const tr=label=>translate(language,label)
  function changeTime(slot){
    setDate(slot.date);setTime(slot.time);setMessage("")
  }
  function useExplore(){
    setPlanned([from,"",to])
    changeTime({date:when,time:pickupTime})
  }
  const [visible,setVisible]=useState(20)
  const [earliest,setEarliest]=useState(0)
  const graph=live?localRoads:demoRoadGraph
  const [ignored,setIgnored]=useState(new Set())
  const [message,setMessage]=useState("")
  const [endsAt,setEndsAt]=useState(0)
  const [now,setNow]=useState(Date.now)
  const [fallback,setFallback]=useState(false)
  const [notice,setNotice]=useState(null)
  const [stats,setStats]=useState({alerts:0,reopened:0})
  const ledger=useRef(null)
  const notification=useRef(null)
  const permission=useRef(0)
  function closeAlert(){
    const current=notification.current
    notification.current=null
    try{current?.close()}catch{ /* already closed */ }
  }
  async function toggleAlerts(enabled){
    const request=++permission.current
    setAlerts(enabled)
    setFallback(false)
    setNotice(null)
    closeAlert()
    if(enabled&&live){
      const granted=await allowAlerts(window.Notification)
      if(permission.current===request)setFallback(!granted)
    }
  }
  const stops=route.filter(s=>key(s))
  function stop(reason=""){
    ledger.current=null
    closeAlert()
    setNotice(null)
    setOnline(false)
    setFixAt(null)
    setDriveQuery(null)
    setMessage(reason)
  }
  const stopSession=useEffectEvent(stop)
  const located=useEffectEvent((point,at,inMotion)=>{
    if(!online||!near||document.hidden||!navigator.onLine)return
    setMoving(inMotion)
    at=Math.floor(at)
    setFixAt(at)
    setDriveQuery({mode:"nearby",gid:member.gid,kind:"request",vehicle,radius,area:areaPoint(point),fixAt:at})
    setOnline(true)
  })
  useEffect(()=>{
    if(!online||!near)return
    let close,deadline,until=0
    function start(){
      if(document.hidden||!navigator.onLine)return
      close=trackPickup(navigator.geolocation,located,stopSession)
    }
    function expired(){stopSession("Connection lost. Nearby matching stopped.")}
    function disconnected(){
      if(until)return
      close?.()
      setFixAt(null)
      setDriveQuery(null)
      until=Date.now()+30000
      deadline=setTimeout(expired,30000)
    }
    function connected(){
      if(!until)return
      clearTimeout(deadline)
      if(Date.now()>=until)return expired()
      until=0
      start()
    }
    window.addEventListener("offline",disconnected)
    window.addEventListener("online",connected)
    start()
    return ()=>{
      close?.()
      clearTimeout(deadline)
      window.removeEventListener("offline",disconnected)
      window.removeEventListener("online",connected)
    }
  },[online,near,radius])
  function begin(){
    if(road&&(!pins.every(Boolean)||metres(...pins)<1||vehicle!=="Car"))return setMessage("Choose two different mapped stops and Car.")
    if(!near&&(!date||!time||!key(route[0])||!key(route[2])||new Set(stops.map(key)).size!==stops.length))
      return setMessage("Enter different start and destination stops, in travel order.")
    if(!near&&!pickupWindowOpen(date,time,clock()))return setMessage(tr("Pickup window has passed. Choose a new time."))
    if(document.hidden||!navigator.onLine)return setMessage("Return to this page with a connection and try again.")
    if(near&&!navigator.geolocation)return setMessage("Location unavailable. Choose a planned route.")
    setDriveQuery(near?null:road?{mode,gid:member.gid,kind:"request",vehicle,date,time,pins,cap}:{gid:member.gid,from:route[0],via:route[1].trim(),to:route[2],kind:"request",vehicle,date,time})
    ledger.current=createDispatch(groupId)
    if(!live)setStats({alerts:0,reopened:0})
    setNotice(null)
    setEndsAt(clock()+1800000)
    setVisible(20);setMessage("");setIgnored(new Set());setNow(clock());setOnline(true)
  }
  useEffect(()=>{
    if(!online)return
    function pause(){dispatchSignal("offline");stopSession("You’re offline. Go online again when ready.")}
    function check(){if(document.hidden)pause()}
    if(document.hidden||!navigator.onLine){pause();return}
    const tick=setInterval(()=>setNow(Date.now()),1000)
    const expiry=setTimeout(()=>stopSession("Your 30-minute session ended. Go online to continue."),1800000)
    window.addEventListener("pagehide",pause)
    document.addEventListener("visibilitychange",check)
    return ()=>{
      closeAlert()
        clearTimeout(expiry);clearInterval(tick)
      window.removeEventListener("pagehide",pause)
      document.removeEventListener("visibilitychange",check)
    }
  },[online,live])
  const suspended=refreshing==="offline"||refreshing==="retry"
  const locked=online&&near&&moving&&!!fixAt
  const ready=!locked&&online&&!problem&&!refreshing&&(!near||(!!fixAt&&now-fixAt<45000))
  const match=useMemo(()=>online?createDriverMatcher(rides,member,{vehicle,memberships:list,groupId,limit,graph}):null,
    [online,rides,member,vehicle,list,groupId,limit,graph])
  const options=useMemo(()=>({mode,fixAt,pickupWindow:live&&!near?{date,time}:null,horizon:near?60:horizon,route:route.filter(s=>key(s)),ignored,earliest:near?0:earliest,maxDetourMinutes:0}),
    [mode,near,live,date,time,fixAt,horizon,route,ignored,earliest])
  const matches=useMemo(()=>ready?match(options,now):[],[ready,match,options,now])
  const deliver=useEffectEvent(()=>{
    if(!online)ledger.current=null
    if(!alerts||!ready||!matches.length||document.hidden||!navigator.onLine){
      closeAlert()
      setNotice(null)
      return
    }
    const at=clock()
    const counts=ledger.current?.(matches,at)
    if(!counts?.fresh){
      if(notice&&(matches.length!==notice.rows.size||matches.some(r=>notice.rows.get(r.id)!==r.revision))){
        closeAlert()
        setNotice(null)
      }
      return
    }
    const {fresh,rematched}=counts
    if(!live)setStats(previous=>({alerts:previous.alerts+1,reopened:previous.reopened+rematched}))
    const count=(n,type)=>n?n+" "+type+" request"+(n===1?"":"s"):""
    setNotice({rows:new Map(matches.slice(0,4096).map(r=>[r.id,r.revision])),
      text:[count(fresh-rematched,"new"),count(rematched,"reopened")].filter(Boolean).join(" · ")})
    if(fresh>rematched)dispatchSignal("new")
    if(rematched)dispatchSignal("reopened")
    closeAlert()
    if(live)notification.current=showAlert(window.Notification)
    if(live&&!notification.current)setFallback(true)
    dispatchSignal(notification.current?"browser":"in_app")
  })
  useEffect(()=>{
    // Cancel a queued notification if a newer projection arrives first.
    const timer=setTimeout(()=>deliver(),0)
    return ()=>clearTimeout(timer)
  },[matches,alerts,ready,online])
  useEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>{setNotice(null);closeAlert()},8000)
    return ()=>clearTimeout(timer)
  },[notice])
  const ordering=near?"Nearest area first":road?"Smallest detour first":"Earliest departure first"
  function review(ride){
    if(!ready||document.hidden||!navigator.onLine)
      return stop("Connection expired. Go online to refresh.")
    if(!match(options,clock()).some(row=>row.id===ride.id&&row.revision===ride.revision))return stop("This request is no longer in your time window.")
    stop("You went offline to review a request.")
    const selection={...ride}
    for(const field of ["areaKm","pickupKm","pickupMetres","pickupMinutes","arrivalBand","routeFit"])delete selection[field]
    details(selection)
  }
  return <section className="drive">
    <div className="drive-title" data-active={online}><div><h1>Drive</h1>{!online&&<p>Find passengers in your community.</p>}</div>
      <span className={online&&!suspended?"available":""}><Radio size={16}/>{suspended?"Paused":online?"Online":"Offline"}</span>
      {online&&<button id="drive-availability" className="outline" onClick={()=>{stop();window.scrollTo(0,0)}}>Go offline</button>}
    </div>
    <div className="drive-layout">
      <section className="drive-panel" aria-label="Availability">
        {online?<div className="drive-summary">
          <dl className="drive-metrics">
            <div><dt>Matches</dt><dd>{ready?matches.length:"—"}</dd></div>
            <div><dt>Session left</dt><dd>{Math.max(0,Math.ceil((endsAt-now)/60000))} min</dd></div>
            <div><dt>Alerts</dt><dd>{alerts?fallback||!live?"In app":"On":"Off"}</dd></div>
          </dl>
          {near?<><b>Nearby · {vehicle} · {radius} km</b>
            <p>{context} · next hour · {fixAt?"Location updated":"Finding location…"}</p>
            {radius<5&&<button className="outline" onClick={()=>{setDriveQuery(null);setFixAt(null);setRadius(radius===1?2:5)}}>Expand to {radius===1?2:5} km</button>}
          </>:<><b>{road?"Car route · up to "+cap+" min extra":"Planned route · "+vehicle}</b>
          <p>{stops.join(" → ")} · {!live&&<>{earliest>0?earliest+" min to ":""}{horizon===2880?"2 days":horizon<60?horizon+" min":horizon/60+" h"} · </>}{context}</p>
          <p>{date} · {time} IST ±30 min</p></>}
        </div>:<>
        <fieldset>
          <legend className="sr-journey">Driving preferences</legend>
          {live&&<div className="wf-drive-shortcuts">
            <button type="button" aria-pressed={near} onClick={()=>{setMode(near?"route":"nearby");setMessage("")}}>
              {near?"Use a planned route":"Drive without a destination"}
            </button>
            {!near&&!road&&<button type="button" disabled={!planned[0]&&!planned[2]} onClick={()=>{setPlanned([...planned].reverse());setMessage("")}}>Reverse stops</button>}
          </div>}
          {live&&<label>Matching mode<select value={mode} onChange={e=>{setMode(e.target.value);setMessage("")}}>
            <option value="route">Planned route</option><option value="road">Car route with detours</option><option value="nearby">Nearby · no destination</option></select></label>}
          {near?<><p>Wayfolk uses GPS to send your rounded area (about 1 km precision) to the server while Drive is visible. Go offline or leave Drive to stop. Only opted-in requests in {context} for the next hour are shown. Riders never receive your search location.</p>
          <label>Approximate radius<select value={radius} onChange={e=>setRadius(+e.target.value)}>{radii.map(n=><option key={n} value={n}>{n} km</option>)}</select></label></>:<>
          <p>Match passengers between your stops in travel order, within your selected community.</p>
          {live&&!road&&key(from)&&key(to)&&key(from)!==key(to)&&
            (from!==planned[0]||to!==planned[2]||date!==when||time!==pickupTime)&&
            <button type="button" className="wf-copy-route" onClick={useExplore}>
              <span>{tr("Use Explore route")}</span>
              <b>{from} → {to}</b><small>{when} · {pickupTime} IST</small>
            </button>}
          {road?<><PlaceSearch selectedPins={{start:pins[0],end:pins[1]}} request={request} from={route[0]} to={route[2]} apply={(side,name,pin)=>{
            setMapped(old=>old.with(side==="start"?0:2,name))
            setPins(old=>old.with(side==="start"?0:1,pin))
          }}/>
          <p>{route[0]||"Choose start"} → {route[2]||"Choose destination"}</p>
          <label>Maximum road detour<select value={cap} onChange={e=>setCap(+e.target.value)}>{[5,10,15].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>
          <small>Geoapify compares your two public pins with up to three upcoming requests every 30 seconds. No passenger pins appear here.</small></>: [0,1,2].map(i=><label key={i}>{["Route start","Via (optional)","Route destination"][i]}<input list="stops" maxLength={50} value={route[i]} onChange={e=>setPlanned(planned.with(i,e.target.value))}/></label>)}
          <label>Pickup date<input type="date" min={day()} value={date} onChange={e=>changeTime({date:e.target.value,time})}/></label>
          <label>Pickup time (IST ±30 min)<input type="time" value={time} onChange={e=>changeTime({date,time:e.target.value})}/></label>
          {live&&<button className="drive-link" onClick={()=>changeTime(soon(clock()))}>{tr("In 15 min")}</button>}
          {!live&&<label>Earliest departure<select value={earliest} onChange={e=>setEarliest(+e.target.value)}>
            {[0,15,30,60].filter(n=>n<horizon).map(n=><option key={n} value={n}>{n?"In "+n+" minutes":"Now"}</option>)}
          </select></label>}
          </>}
          <div className="drive-options">
            <label>Vehicle<select aria-label="Vehicle" disabled={road} value={vehicle} onChange={e=>setVehicle(e.target.value)}><option>Car</option><option>Bike</option></select></label>
            {!live&&!near&&<label>Leaving within<select value={horizon} onChange={e=>{setHorizon(+e.target.value);if(earliest>=+e.target.value)setEarliest(0)}}>
              <option value="30">30 minutes</option><option value="60">1 hour</option><option value="180">3 hours</option>
              {!live&&<option value="2880">2 days</option>}
            </select></label>}
          </div>
        </fieldset>
        <p><b>Audience</b> · {context}</p>
        {live&&near&&<NearbyPhone key={vehicle+radius} request={request} gid={member.gid} vehicle={vehicle} radius={radius}/>}
        <button className="drive-link" onClick={leave}>Change groups in Explore</button>
        <p>Stay on this screen for alerts. Going offline stops matching. {near?"After a brief outage, matching resumes with fresh GPS within 30 seconds.":"A brief connection loss pauses matching for up to 30 seconds. Matching resumes on reconnect."} Sessions end after 30 minutes.</p></>}
        <label className="request-alerts"><input type="checkbox" checked={alerts}
          onChange={e=>toggleAlerts(e.target.checked)}/>Request alerts for {context}</label>
        <p>{!live?"Demo alerts appear here only.":fallback?"Browser alerts unavailable. Alerts appear here only.":"Optional silent browser alerts hide trip details."} Only while Drive is open. This choice lasts until you reload or switch accounts.</p>
        {!online&&<button id="drive-availability" className="primary" onClick={begin}>{near?"Share area and go online":"Go online"}</button>}
        {message&&<p role="status">{message}</p>}
      </section>
      <section aria-label="Passenger requests" className="drive-feed">
        <h2>Passenger requests</h2>
        <p>Check requests only when parked. The passenger confirms your offer.</p>
        {ready&&alerts&&notice&&matches.length>0&&<p className="drive-notice" role="status">{notice.text}</p>}
        <div className="drive-status" role="status">{!online?"Go online to see requests.":locked?"Motion detected. Park before reviewing requests.":refreshing==="offline"?"Connection lost. Reconnecting for up to 30 seconds…":refreshing==="retry"?"Reconnecting… Requests are hidden until the board refreshes.":refreshing?"Checking requests…":problem?"Refresh the board to reconnect.":matches.length?matches.length+" matching "+(matches.length===1?"request":"requests")+" · "+ordering :near&&!fixAt?"Waiting for a fresh location…":"No matches yet. Listening for new requests…"}</div>
        {!live&&online&&<details className="demo-stats">
          <summary>Demo session stats</summary>
          <dl>
            <div><dt>Matches</dt><dd>{ready?matches.length:"—"}</dd></div>
            <div><dt>Alerts</dt><dd>{stats.alerts}</dd></div>
            <div><dt>Reopened</dt><dd>{stats.reopened}</dd></div>
          </dl>
          <p>{alerts?"One alert can cover several requests. Reopened counts requests that became available again.":"Turn on Request alerts to count notifications and reopened requests."} Counts reset each time you go online.</p>
        </details>}
        {matches.slice(0,visible).map((r,i)=><article key={r.id} className="drive-card">
          <div className="drive-row"><b>{new Date(r.date+"T"+r.time+":00+05:30").toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})} IST</b>
            <span>{r.cost?"₹"+r.cost+" budget":"Free"}</span></div>
          <h3 id={"request-route-"+i}>{r.start} <ArrowRight size={17} aria-label="to"/> {r.end}</h3>
          <p>{r.instant?"Ready now · ":""}{r.vehicle} · {r.viaGroup.co}</p>
          {live&&<div className="drive-fit">
            {near?"Within "+r.areaKm+" km of your rounded area · straight line":
              road?r.pickupMinutes===0?"Pickup at your starting pin":r.pickupMinutes!=null?
                "From route start · about "+r.pickupKm+" km · "+r.pickupMinutes+" min to pickup":"Pickup estimate unavailable":
              key(r.start)===key(stops[0])&&key(r.end)===key(stops.at(-1))?"Matches your full route":"Along your route · via "+route[1]}
          </div>}
          {r.routeFit&&<p>{r.routeFit.exact?"Exact stops":r.routeFit.detourMinutes?"About "+r.routeFit.detourMinutes+" min extra":"On the way"}{!live&&" · Demo roads"}</p>}
          <div className="drive-row"><button aria-describedby={"request-route-"+i} className="drive-link" onClick={()=>setIgnored(new Set(ignored).add(r.id))}>Ignore</button>
            <button aria-describedby={"request-route-"+i} className="primary" onClick={()=>review(r)}>Review request</button></div>
        </article>)}
        {matches.length>visible&&<button className="outline" onClick={()=>setVisible(visible+20)}>Show more requests</button>}
        {online&&ignored.size>0&&<button className="drive-link" onClick={()=>setIgnored(new Set())}>Show ignored requests</button>}
      </section>
    </div>
  </section>
}
