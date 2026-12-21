"use client"
import React,{useState,useEffect,useRef,useMemo,useEffectEvent} from "react"
import {Radio,Navigation,Route,ArrowRight} from "lucide-react"
import {createDispatch} from "./dispatch.js"
import {allowAlerts,showAlert,dispatchSignal} from "./dispatch-health.js"
import {parsePin} from "./geo.js"
import {demoRoadGraph,compileTrips} from "./roads.js"
import localRoads from "./local-roads.json"
import {createDriverMatcher,radii,nextRadius} from "./driver.js"
import {trackPickup} from "./driver-location.js"
import {key} from "./model.js"

export default function Driver({live,member,list,rides,groupId,limit,context,details,
    online,setOnline,refreshing,problem,from,to,leave,clock=Date.now}) {
  const [mode,setMode]=useState("open")
  const [vehicle,setVehicle]=useState("Car")
  const [radius,setRadius]=useState(2000)
  const [horizon,setHorizon]=useState(live?60:2880)
  const [route,setRoute]=useState(live?["","",""]: [from,"",to])
  const [visible,setVisible]=useState(20)
  const [expanded,setExpanded]=useState(null)
  const [earliest,setEarliest]=useState(0)
  const [sortBy,setSortBy]=useState("eta")
  const [cap,setCap]=useState(0)
  const [pinText,setPinText]=useState(["","",""])
  const [routePins,setRoutePins]=useState([])
  const graph=live?localRoads:demoRoadGraph
  const coverage=graph.edges.length>0
  const range=expanded??radius
  const next=nextRadius(range)
  const [ignored,setIgnored]=useState(new Set())
  const [fix,setFix]=useState(null)
  const [message,setMessage]=useState("")
  const [now,setNow]=useState(Date.now)
  const [alerts,setAlerts]=useState(false)
  const [fallback,setFallback]=useState(false)
  const [notice,setNotice]=useState(null)
  const [stats,setStats]=useState({alerts:0,reopened:0})
  const ledger=useRef(null)
  const notification=useRef(null)
  const permission=useRef(0)
  const cancel=useRef(null)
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
  const open=mode==="open"
  const stops=route.filter(s=>key(s))
  function stop(reason=""){
    cancel.current?.()
    cancel.current=null
    ledger.current=null
    closeAlert()
    setNotice(null)
    setExpanded(null)
    setOnline(false)
    setFix(null)
    setMessage(reason)
  }
  const stopSession=useEffectEvent(stop)
  function begin(){
    if(!open&&(!key(route[0])||!key(route[2])||new Set(stops.map(key)).size!==stops.length))
      return setMessage("Enter different start and destination stops, in travel order.")
    if(document.hidden||!navigator.onLine)return setMessage("Return to this page with a connection and try again.")
    if(!open&&cap){
      try{
        const pins=pinText.filter((_,i)=>key(route[i])).map(parsePin)
        if(!compileTrips(graph,vehicle)(pins))return setMessage("Check the public pins. We need a connected road route for detours.")
        setRoutePins(pins)
      }catch(error){return setMessage(error.message)}
    }
    setExpanded(null)
    setFix(null)
    ledger.current=createDispatch()
    if(!live)setStats({alerts:0,reopened:0})
    setNotice(null)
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
      cancel.current?.();cancel.current=null
      setFix(null)
      clearTimeout(expiry);clearInterval(tick)
      window.removeEventListener("pagehide",pause)
      document.removeEventListener("visibilitychange",check)
    }
  },[online,live,open])
  const suspended=refreshing==="offline"||refreshing==="retry"
  useEffect(()=>{
    if(!online||!open||!live||suspended||document.hidden||!navigator.onLine)return
    cancel.current=trackPickup(navigator.geolocation,(point,at)=>setFix({point,at}),error=>stopSession(error))
    return ()=>{
      cancel.current?.()
      cancel.current=null
      setFix(null)
    }
  },[online,open,live,suspended])
  const point=live?fix?.point:[.01,.005]
  const waiting=open&&!point
  const ready=online&&!waiting&&!problem&&!refreshing
  const match=useMemo(()=>online?createDriverMatcher(rides,member,{vehicle,memberships:list,groupId,limit,graph}):null,
    [online,rides,member,vehicle,list,groupId,limit,graph])
  const options=useMemo(()=>({mode,horizon,radius:range,point:live?fix?.point:[.01,.005],
    route:route.filter(s=>key(s)),ignored,earliest,sortBy,routePins,maxDetourMinutes:cap}),
    [mode,horizon,range,live,fix,route,ignored,earliest,sortBy,routePins,cap])
  const matches=useMemo(()=>ready?match(options,now):[],[ready,match,options,now])
  const deliver=useEffectEvent(()=>{
    if(!online)ledger.current=null
    if(!alerts||!ready||!matches.length||document.hidden||!navigator.onLine){
      closeAlert()
      setNotice(null)
      return
    }
    const at=clock()
    if(open&&live&&at-fix.at>=50000)return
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
  const ordering=open?(sortBy==="eta"&&matches.some(r=>r.pickupMinutes!=null)?"Pickup time first":"Nearest pickup first"):
    cap?"Smallest detour first":"Earliest departure first"
  function review(ride){
    if(!ready||document.hidden||!navigator.onLine||(open&&live&&clock()-fix.at>=50000))
      return stop("Location or connection expired. Go online to refresh.")
    if(!match(options,clock()).some(row=>row.id===ride.id&&row.revision===ride.revision))return stop("This request is no longer in your time window.")
    stop("You went offline to review a request.")
    const selection={...ride}
    for(const field of ["pickupMetres","pickupMinutes","arrivalBand","routeFit"])delete selection[field]
    details(selection)
  }
  return <section className="drive">
    <div className="drive-title"><div><h1>Drive</h1><p>Find passengers in your community.</p></div>
      <span className={online&&!suspended?"available":""}><Radio size={16}/>{suspended?"Paused":online?"Online":"Offline"}</span></div>
    <div className="drive-layout">
      <section className="drive-panel" aria-label="Availability">
        {online?<div className="drive-summary">
          <b>{open?"Open Ride":"Route Ride"} · {vehicle}</b>
          <p>{open?(range<1000?"500 m":range/1000+" km")+" radius":stops.join(" → ")} · {earliest>0?earliest+" min to ":""}{horizon===2880?"2 days":horizon<60?horizon+" min":horizon/60+" h"} · {context}</p>
          {!open&&<p>{cap?"Up to "+cap+" min extra":"Exact stops only"}</p>}
          {expanded&&<button className="drive-link" onClick={()=>setExpanded(null)}>Undo expansion</button>}
        </div>:<>
        <fieldset>
          <legend className="sr-journey">Driving preferences</legend>
          <div className="drive-tabs">
            <button aria-pressed={open} onClick={()=>{setMode("open");setMessage("")}}><Navigation size={16}/>Open Ride</button>
            <button aria-pressed={!open} onClick={()=>{setMode("route");setMessage("")}}><Route size={16}/>Route Ride</button>
          </div>
          <p>{open?"No destination needed. Match public pickup pins near you.":"Match requests between your stops in the order you enter them. No GPS needed."}</p>
          {open?<>
            <label>Pickup radius<select value={radius} onChange={e=>setRadius(+e.target.value)}>
              {radii.map(r=><option key={r} value={r}>{r<1000?"500 m":r/1000+" km"}</option>)}
            </select></label>
            <label>Pickup order<select value={sortBy} onChange={e=>setSortBy(e.target.value)}>
              <option value="eta">Soonest arrival</option><option value="distance">Nearest first</option>
            </select></label>
            <p>{live?"Road times require local coverage.":"Demo road times are simulated."} Without times, pickups appear nearest first.</p>
          </>:<>
            {!live&&<button className="drive-link" onClick={()=>{
              setRoute(["West entrance","","Market square"])
              setPinText(["0.002, 0.001","","0.024, 0.015"])
              setCap(5)
              setMessage("")
            }}>Try demo route</button>}
            <label>Maximum detour<select value={cap} onChange={e=>setCap(+e.target.value)}>
              <option value="0">Exact stops only</option>
              {coverage&&[5,10,15].map(n=><option key={n} value={n}>{n} minutes</option>)}
            </select></label>
            {!coverage&&<p>Only exact stops are available until road times are available here.</p>}
            {cap>0&&<p>{!live&&"Simulated roads. "}Enter public stop pins in latitude, longitude format. We check extra driving time on this device.</p>}
            {["Route start","Via (optional)","Route destination"].map((label,i)=><React.Fragment key={label}>
              <label>{label}<input list="stops" maxLength={50} value={route[i]} onChange={e=>{
                setRoute(route.with(i,e.target.value))
                setPinText(pinText.with(i,""))
              }}/></label>
              {cap>0&&key(route[i])&&<label>{label} pin<input maxLength={50} value={pinText[i]}
                onChange={e=>setPinText(pinText.with(i,e.target.value))}/></label>}
            </React.Fragment>)}
          </>}
          <label>Earliest departure<select value={earliest} onChange={e=>setEarliest(+e.target.value)}>
            {[0,15,30,60].filter(n=>n<horizon).map(n=><option key={n} value={n}>{n?"In "+n+" minutes":"Now"}</option>)}
          </select></label>
          <div className="drive-options">
            <label>Vehicle<select value={vehicle} onChange={e=>setVehicle(e.target.value)}><option>Car</option><option>Bike</option></select></label>
            <label>Leaving within<select value={horizon} onChange={e=>{setHorizon(+e.target.value);if(earliest>=+e.target.value)setEarliest(0)}}>
              <option value="30">30 minutes</option><option value="60">1 hour</option><option value="180">3 hours</option>
              {!live&&<option value="2880">2 days</option>}
            </select></label>
          </div>
        </fieldset>
        <p><b>Audience</b> · {context}</p>
        <button className="drive-link" onClick={leave}>Change groups in Explore</button>
        <p>{open&&(live?"While online your location updates on this device only. ":"Demo uses a simulated location. ")}Stay on this screen for alerts. Going offline stops matching. A brief connection loss pauses matching and location for up to 30 seconds. Both resume on reconnect. Sessions end after 30 minutes.</p></>}
        <label className="request-alerts"><input type="checkbox" checked={alerts}
          onChange={e=>toggleAlerts(e.target.checked)}/>Request alerts</label>
        <p>{!live?"Demo alerts appear here only.":fallback?"Browser alerts unavailable. Alerts appear here only.":"Optional silent browser alerts hide trip details."} Keep Drive open. Turn off alerts anytime.</p>
        <button id="drive-availability" className={online?"outline":"primary"} onClick={()=>online?stop():begin()}>{online?"Go offline":"Go online"}</button>
        {message&&<p role="status">{message}</p>}
      </section>
      <section aria-label="Passenger requests" className="drive-feed">
        <h2>Passenger requests</h2>
        <p>Check requests only when parked. The passenger confirms your offer.</p>
        {ready&&alerts&&notice&&matches.length>0&&<p className="drive-notice" role="status">{notice.text}</p>}
        <div className="drive-status" role="status">{!online?"Go online to see requests.":refreshing==="offline"?"Connection lost. Location paused. Reconnecting for up to 30 seconds…":refreshing==="retry"?"Reconnecting… Requests are hidden until the board refreshes.":waiting?"Checking location…":refreshing?"Checking requests…":problem?"Refresh the board to reconnect.":matches.length?matches.length+" matching "+(matches.length===1?"request":"requests")+" · "+ordering:"No matches yet. Listening for new requests…"}</div>
        {!live&&online&&<details className="demo-stats">
          <summary>Demo session stats</summary>
          <dl>
            <div><dt>Matches</dt><dd>{ready?matches.length:"—"}</dd></div>
            <div><dt>Alerts</dt><dd>{stats.alerts}</dd></div>
            <div><dt>Reopened</dt><dd>{stats.reopened}</dd></div>
          </dl>
          <p>{alerts?"One alert can cover several requests. Reopened counts requests that became available again.":"Turn on Request alerts to count notifications and reopened requests."} Counts reset each time you go online.</p>
        </details>}
        {ready&&open&&!matches.length&&next&&<button className="outline" onClick={()=>setExpanded(next)}>Expand to {next/1000} km</button>}
        {matches.slice(0,visible).map((r,i)=><article key={r.id} className="drive-card">
          <div className="drive-row"><b>{new Date(r.date+"T"+r.time+":00+05:30").toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})} IST</b>
            <span>{r.cost?"₹"+r.cost+" budget":"Free"}</span></div>
          <h3 id={"request-route-"+i}>{r.start} <ArrowRight size={17} aria-label="to"/> {r.end}</h3>
          <p>{r.point} · {r.vehicle} · {r.viaGroup.co}</p>
          {open&&<p>{r.pickupMetres<100?"Under 100 m":"About "+(r.pickupMetres/1000).toFixed(1)+" km"} to pickup in a straight line</p>}
          {open&&<p>{r.pickupMinutes==null?"Road time unavailable":(live?"Estimated":"Simulated")+" drive · "+r.pickupMinutes+" min"}
            {r.arrivalBand===2&&" · You may arrive after departure"}</p>}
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
