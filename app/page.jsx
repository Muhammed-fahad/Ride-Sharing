"use client";
import {soon,pickupWindowOpen} from "./schedule.js"
import {coarsePoint} from "./geo.js"
import {SafetyCenter,SafetyRide,TripHelp,DeleteAccount} from "./Safety.jsx"
import {restoreDemoPins} from "./demo-pins.js"
import {routeSuggestion} from "./stop-input.js"
import {pickupLandmarks} from "./landmarks.js"
import {OnlinePlaces,RouteGuide} from "./RouteGuide.jsx"
import {driveQuote} from "./contribution.js"
import StopInput from "./StopInput.jsx"
import JourneySummary from "./JourneySummary.jsx"
import {pendingBookings,dismissBooking} from "./recovery.js"
import {dispatchSignal,retryDelay,searchOutcome} from "./dispatch-health.js"
import Availability from "./Availability.jsx"
import {PushControl} from "./DeviceControls.jsx"
import TripAlerts,{useTabAlerts,usePostMatches,MatchAlerts} from "./TripAlerts.jsx"
import Driver from "./Driver.jsx"
import Mobile from "./Mobile.jsx"
import {translate} from "./journey.js"
import RoadEstimate from "./RoadEstimate.jsx"
import {StreetMap,PlaceSearch} from "./StreetMap.jsx"
import {navigationUrl} from "./maps-client.js"
import {progress,progressOps,canReportAbsence,pickupDeadline,maxAttempts} from "./trip-progress.js"
import TripSharing from "./TripSharing.jsx"
import StopMap from "./StopMap.jsx"
import {privateView as view, privateUpdate as update} from "./private-board.js"
import { ReportRide, Reports } from "./Reports.jsx"
import { stopTime } from "./timetable.js"
import {ResumeTrip} from "./ResumeTrip.jsx"
import {nextTrip} from "./next-trip.js"
import {watchTrip} from "./trip-watch.js"
import {boardSession} from "./board-session.js"
import { sendBoard } from "./board-client.js"

import {isDriver} from "./booking-status.js"
import {Favourites,History,Preferences,ThemePicker,usePreferences,pulse} from "./Premium.jsx"
import {SearchDraft} from "./SearchDraft.jsx"
import {TripChat} from "./TripChat.jsx"
import {ReplacementPreview,TripSummary,MyTrips,BookingHeader,PickupUpdates,EndBooking} from "./Bookings.jsx"
import MatchCard,{detourText} from "./MatchCard.jsx"
import {adjacentWindows,comparePickup} from "./match-order.js"
import {discover} from "./feed.js"
import Directory from "./Directory.jsx";
import { init } from "./directory.js";

import RideEditor from "./RideEditor.jsx"
import React, { useState, useEffect, useRef } from "react";
import {
  Bell,Compass,SlidersHorizontal,MessageSquarePlus,
  CarFront,
  Users,
  MapPin,
  Plus,
  Search,
  ArrowLeftRight,
  CalendarDays,
  X,
  ChevronDown,
  Route,
  MapPinned,
  RefreshCw,
} from "lucide-react";
import {
  holdExpired, HOLD_MINUTES, departure,

  day,
  hubs,

  places,
  groups,
  current,
  examples,


  key,
} from "./model.js";
function LanguagePicker({language,onChange}){
  return <select aria-label="Language" value={language} onChange={e=>onChange(e.target.value)}>
    <option value="en">English</option><option value="ta">தமிழ்</option><option value="kn">ಕನ್ನಡ</option>
  </select>
}

function MainNav({language,current,member,count,navigate,compose}){
  const items=member?[["Explore",Compass],["My rides",CarFront],["Post ride",Plus],["Drive",Route],["Directory",Users]]:[["Directory",Users]]
  return <nav className="wf-nav" lang={language} aria-label="Wayfolk">
    {items.map(([name,Icon])=>{
      const post=name==="Post ride",active=current===name
      return <button type="button" key={name} aria-current={active?"page":undefined}
        aria-haspopup={post?"dialog":undefined}
        aria-description={name==="My rides"&&count>0?count+" ride updates":undefined} className={post?"post-mobile":active?"on":""}
        onClick={post?compose:()=>navigate(name)}>
        <span className="wf-nav-symbol"><Icon size={20} aria-hidden="true"/>
          {name==="My rides"&&count>0&&<span className="wf-updates-count" aria-hidden="true">{count}</span>}
        </span>
        <span className="wf-nav-label">{translate(language,name)}</span>
      </button>
    })}
  </nav>
}
const start = places[0],
  end = places[5];
function seed() {
  let users = {},
    rides = [];
  [
    "Fahad M",
    "Aarav Rao",
    "Nisha K",
    "Vikram S",
    "Ananya Paul",
    "Dev Menon",
    "Riya Shah",
  ].forEach((name, i) => {
    let p = (users[i] = {
      name,
      co: ["BSH", "BSH", "Orbit", "Nova", "Sora", "BSH", "Nova"][i],
      hub: [0, 0, 0, 1, 2, 0, 1][i],
    });
    if (i)
      rides.push({
        id: String(i),
        pins: i===3?[[.018,.01],[.002,.001],[.024,.015]]:[[.002*i,.001*i],[.012,.016]],
        owner: String(i),
        p,
        kind: i < 5 ? "offer" : "request",
        vehicle: i === 2 ? "Bike" : "Car",
        start,
        end: i === 3 ? "Bellandur" : end,
        via: i === 3 ? end : "",
        ...(i===3 ? {viaMinutes:20,detourMinutes:5} : {}),
        time: ["", "18:05", "18:15", "18:30", "18:45", "18:10", "18:35"][i],
        date: day(1),
        cost: [0, 45, 30, 50, 40, 50, 45][i],
        limit: 0,
        point: "Main gate, visitor pickup",
      });
  });
  for (let i = 0; i < 7; i++) {
    let u = users[i];
    users[i] = { name: u.name, groups: [...groups(u), ...examples.slice(1)] };
  }
  examples.slice(1).forEach((g, k) => {
    for (let j = 1; j <= 3; j++) {
      let owner = String(k + j),
        p = current(users[owner], k + 1);
      rides.push({
        ...rides[j - 1],
        id: "example" + k + j,
        pins: j===1?[[.012,.008],[.004,.003],[.019,.01]]:[[.015,.01],[.02,.016]],
        owner,
        p,
        start: g.co,
        via: j === 1 ? end : "",
        viaMinutes: j===1 ? 25 : undefined, detourMinutes: j===1 ? 10 : undefined,
        end: j === 1 ? "Bellandur" : end,
        kind: j === 3 ? "request" : "offer",
        limit: 0,
        point: "Main gate, public pickup zone",
      });
    }
  });
  let board = { users, rides };
  init(board, true);
  return board;
}
const time = (t) =>
  (+t.slice(0, 2) % 12 || 12) +
  t.slice(2) +
  (+t.slice(0, 2) >= 12 ? " PM" : " AM");
const date = (d) =>
  d === day()
    ? "Today"
    : d === day(1)
      ? "Tomorrow"
      : new Date(d + "T12:00").toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        });
const initials = (p) =>
  p.name
    .split(/ +/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
const opts = (items) =>
  items.map((x) => (
    <option key={x} value={x}>
      {x}
    </option>
  ));
const demoReviewer = id => ["0","5","6"].includes(id)
function demo() {
  let s = JSON.parse(localStorage.getItem("wayfolk-v1") || "null") || seed();
  if (!s.users[0].groups) {
    for (let u of Object.values(s.users))
      u.groups = [...groups(u), ...examples.slice(1)];
    s.rides.push(...seed().rides.filter((r) => r.id.startsWith("example")));
  }
  init(s, true);
  s.rides=s.rides.map(ride=>restoreDemoPins(ride,start,end))
  for (let r of s.rides)
    if ((r.id.length === 1 || r.id.startsWith("example")) && !r.status)
      r.date = day(1);
  return s;
}
export default function Page() {
  const [pending,setPending]=useState([])
  const [autoReplace,setAutoReplace]=useState(false)
  const [replacement,setReplacement]=useState(null)
  const [notice,setNotice]=useState("")
  const [drive,setDrive]=useState(false)
  const [online,setAvailable]=useState(false)
  const [checking,setChecking]=useState(false)
  const firstRead=useRef(false)
  const channel=useRef(null)
  function setOnline(value){
    firstRead.current=value
    setChecking(value)
    setAvailable(value)
    if(!value)setDriveQuery(null)
    if(value)E("")
  }
  function exitDrive(){setOnline(false);setDrive(false)}
  const [prefs,updatePrefs]=usePreferences()
  const [language,setLanguage]=useState("en")
  const tr=label=>translate(language,label)
  function changeLanguage(value){
    setLanguage(value)
    try{localStorage.setItem("wayfolk-language",value)}catch{}
  }
  const pickupRef=useRef(null)
  const [offline,setOffline]=useState(false)
  const [invalidQuery,setInvalidQuery]=useState(null)
  const [looking,setLooking]=useState(false)
  const [slowSearch,setSlowSearch]=useState(false)
  useEffect(()=>{
    if(!looking){setSlowSearch(false);return}
    const timer=setTimeout(()=>setSlowSearch(true),2500)
    return ()=>clearTimeout(timer)
  },[looking])
  useEffect(()=>{
    const sync=()=>setOffline(!navigator.onLine)
    sync()
    window.addEventListener("online",sync)
    window.addEventListener("offline",sync)
    return ()=>{
      window.removeEventListener("online",sync)
      window.removeEventListener("offline",sync)
    }
  },[])
  const [entry,setEntry]=useState(true)
  const [live, L] = useState(false),
    [id, I] = useState("0"),
    [data, setBoard] = useState({me:null,rides:[]}),
    [tab, T] = useState("offer"),
    [mine, M] = useState(false),
    [modal, B] = useState(""),
    [selected, R] = useState(null),
    [error, E] = useState(""),
    [busy, Y] = useState(false),
    [msg, N] = useState("");
  const [initialTime]=useState(()=>soon())
  const [from, setFrom] = useState(start),
    [to, setTo] = useState(end),
    [when, W] = useState(initialTime.date),
    [pickupTime,setPickupTime]=useState(initialTime.time),
    [vehicle, V] = useState("Any vehicle"),
    [kind, K] = useState("offer");
  const [fullRoute,setFullRoute]=useState(false)
  const [price,setPrice]=useState("")
  const [space,setSpace]=useState(false)
  const [extra,setExtra]=useState("")
  const directOnly=tab==="offer" && fullRoute
  const maxDetourMinutes=tab==="offer" && extra!=="" ? Number(extra) : undefined
  const [order,setOrder]=useState("pickup")
  function clearFilters(){setFullRoute(false);setExtra("");setSpace(false);setPrice("");V("Any vehicle")}
  const [filterOpen,setFilterOpen]=useState(false)
  const resultsRef=useRef(null)
  const dialogRef=useRef(null)
  const opener=useRef(null)
  const [settingsTarget,goToSettings]=useState("")
  useEffect(()=>{
    if(!settingsTarget||modal)return
    const node=document.getElementById(settingsTarget)
    if(node){
      if(node.tagName==="DETAILS")node.open=true
      const focus=node.querySelector("summary,h2")
      focus?.focus({preventScroll:true})
      node.scrollIntoView({block:"start"})
    }
    goToSettings("")
  },[settingsTarget,modal])
  const [recheck,setRecheck]=useState(false)
  useEffect(()=>{
    if(!modal||modal==='post')return
    const prior=opener.current, box=dialogRef.current
    box?.focus({preventScroll:true})
    const scroll=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{document.body.style.overflow=scroll;(prior?.isConnected?prior:document.getElementById("drive-availability"))?.focus?.({preventScroll:true})}
  },[modal])
  const lock=useRef(false);
  const [alertGroups,setAlertGroups]=useState(()=>new Set())
  function setGroupAlerts(enabled){
    setAlertGroups(previous=>{
      const next=new Set(previous)
      if(enabled)next.add(groupId)
      else next.delete(groupId)
      return next
    })
  }
  const [driveQuery,setDriveQuery]=useState(null)
  const [exactFrom,setExactFrom]=useState(false),[exactTo,setExactTo]=useState(false)
  const dateRef=useRef(null)
  const [submitted,setSearch]=useState(false)
  const [failedSearch,setFailedSearch]=useState(null)
  const [resumeSearch,setResumeSearch]=useState(null)
  const [driverDraft,setDriverDraft]=useState(null)
  const [idx, G] = useState(0),
    [directory, showDir] = useState(false);
  const { me, rides } = data,
    member = React.useMemo(()=>current(me,idx),[me,idx]),
    list = React.useMemo(()=>groups(me),[me]);
  const groupId=member?.gid, limit=0
  const alerts=usePostMatches(live&&!entry&&member?channel.current:null,rides,mine,offline)
  const tabAlerts=useTabAlerts(live&&!entry&&member?channel.current:null,me?.activity)
  // Only explicit public map selections travel with a stop. Never persist GPS fixes.
  const [toolsOpen,setToolsOpen]=useState(false)
  const [pins,setPins]=useState({})
  // Keep an unfinished search only for the current tab, account and group.
  const drafts=useRef(new Map())
  const seenMessages=useRef(new Map())
  const restorePins=useRef(null)
  useEffect(()=>{drafts.current.clear();seenMessages.current.clear();restorePins.current=null},[id,live,entry])
  const [onlinePlaces,setOnlinePlaces]=useState(false)
  const [estimate,setEstimate]=useState(null)
  const points=[pins.start,pins.end]
  const quote=estimate?.key===JSON.stringify(points)?estimate:null
  const F=(name,point)=>{setEstimate(null);setFrom(name);setPins(old=>({...old,start:point}))}
  const O=(name,point)=>{setEstimate(null);setTo(name);setPins(old=>({...old,end:point}))}
  useEffect(()=>{setDriverDraft(null);setResumeSearch(null);setFailedSearch(null)
    const saved=restorePins.current
    restorePins.current=null
    setPins(saved&&saved.gid===groupId?saved.points:{})
    setToolsOpen(false);setOnlinePlaces(false);setEstimate(null)},[groupId,id,live,entry])
  function leaveSoon(minutes=15){
    const next=soon(Date.now(),minutes)
    W(next.date);setPickupTime(next.time);setSearch(false)
  }
  function D(board){
    setBoard(board)
    const memberships=groups(board.me)
    for(const gid of drafts.current.keys()){
      if(!memberships.some(g=>g.gid===gid))drafts.current.delete(gid)
    }
    // A removed membership must not silently regain alert consent on rejoining.
    setAlertGroups(previous=>{
      const retained=new Set([...previous].filter(gid=>memberships.some(g=>g.gid===gid)))
      return retained.size===previous.size?previous:retained
    })
  }
  const query=React.useMemo(()=>({gid:groupId,from,to,kind:tab,date:when,time:pickupTime}),
    [groupId,from,to,tab,when,pickupTime])
  const routeError=invalidQuery===query?(!pickupWindowOpen(when,pickupTime)?
    tr("Pickup window has passed. Choose a new time."):tr("Choose two different stops and a pickup time.")):""
  const retrySearch=failedSearch?.query===query&&!drive&&!mine&&!directory
  useEffect(()=>{
    if(!resumeSearch||mine||directory||drive||modal||busy||looking)return
    setResumeSearch(null)
    if(resumeSearch===query)document.getElementById("private-search")?.requestSubmit()
  },[resumeSearch,query,mine,directory,drive,modal,busy,looking])
  const search=submitted===query
  useEffect(()=>{
    if(!search||looking||!window.matchMedia("(max-width:760px)").matches)return
    const frame=requestAnimationFrame(()=>resultsRef.current?.scrollIntoView({block:"start"}))
    return ()=>cancelAnimationFrame(frame)
  },[search,looking])
  const activeQuery=drive?(online?driveQuery:undefined):search&&!mine&&!directory?query:undefined
  const suggestions = [
    ...new Set(
      [...list.map((x) => x.co), ...places, ...(live?pickupLandmarks(member,true).map(p=>p.name):[])].filter(
        Boolean,
      ),
    ),
  ];
  function choose(i, g = list[i], hosted = live) {
    showDir(false);
    setSearch(false);
    G(i);setExactFrom(false);setExactTo(false)
    F(g.type === "Workplace" ? g.area : g.co);
    O(hosted ? "" : end);

    clearFilters();setOrder("pickup")
    M(false);
    T("offer");
  }
  function profile() {
    open("profile");
  }
  function requireMobile(){
    try{sessionStorage.removeItem("wf-open-trip")}catch{}
    setAutoReplace(false)
    setReplacement(null)
    setAlertGroups(new Set())
    exitDrive();setPending([]);setNotice("")
    R(null);N("");L(false);I("0");D({me:null,rides:[]})
    G(0);M(false);showDir(false);setSearch(false)
    F(start);O(end);setExactFrom(false);setExactTo(false)
    setEntry(true);setRecheck(true);open("")
  }
  function open(m) {
    if(m!=="ride")R(null)
    if(m)setOnline(false)
    if(m&&!modal)opener.current=document.activeElement
    E("");
    B(m);
  }
  async function act(a, n = "", real = live, user = id, switching = false) {
    if (busy||lock.current) return;
    if(real&&!navigator.onLine&&!switching){
      if(a.op==="read"&&a.query===query)return setFailedSearch({query,message:"Reconnect to retry this search."})
      return E("You’re offline. Reconnect before trying again.")
    }
    lock.current=true;
    setFailedSearch(null)
    Y(true);
    E("");
    if (!switching && a.op !== "post") a.activeId = a.op==="join" ? selected?.viaGroup?.gid : member?.gid;
    const explicitSearch = a.op==="read" && a.query===query
    if (!switching && ["read","savePlace","removePlace"].includes(a.op)) a.query??=activeQuery
    if (["join","reportRide","blockMember"].includes(a.op)) a.query??=selected?.query??activeQuery
    try {
      let d;
      if (real) {
        if(switching||!channel.current)channel.current=boardSession()
        d = await sendBoard(a,channel.current)
        if(a.op==="deleteAccount"){
          for(const key of pendingBookings())dismissBooking(key)
          try{sessionStorage.removeItem("wayfolk-board")}catch{}
          requireMobile()
          return true
        }
      } else {
        let s = demo();
        if (a.op !== "read") update(s, user, a, user === "0",demoReviewer(user));
        if(a.op!=="read")localStorage.setItem("wayfolk-v1", JSON.stringify(s));
        d = view(s, user, user === "0",demoReviewer(user),a.query);
      }
      if(switching)try{sessionStorage.setItem('wayfolk-board',real?'live':'demo')}catch{}
      if(switching){drafts.current.clear();setReplacement(null);leaveSoon();setAlertGroups(new Set());setEntry(false);setRecheck(false)}
      L(real);
      I(user);
      if(explicitSearch)searchOutcome(d.rides)
      D(d);
      const updated=(progressOps.includes(a.op)||a.op==="signal")&&d.rides.find(r=>r.id===a.id)
      if(updated)R(updated)
      else {R(null);B("")}
      const gs = groups(d.me);
      if (!gs.length) {
        setSearch(false)
        G(0);

        showDir(true);
        if (!d.me) profile();
      } else if (switching) {
        choose(
          Math.min(real ? 0 : idx, gs.length - 1),
          gs[Math.min(real ? 0 : idx, gs.length - 1)],real,
        );
      } else if (gs[idx]?.gid !== member?.gid) {
        const next=gs.findIndex(g=>g.gid===member?.gid)
        if(next>=0)G(next)
        else{
        setSearch(false);setExactFrom(false);setExactTo(false)
        G(0);
        F(gs[0].type === "Workplace" ? gs[0].area : gs[0].co);

      }
      }
      if(["cancel","leave","noShow"].includes(a.op)&&selected?.id===a.id){
        const r=selected
        setReplacement((r.joined||r.status==="Confirmed")&&!isDriver(r)&&gs.some(g=>g.gid===r.p.gid)?
          {gid:r.p.gid,start:r.start,end:r.end,date:r.date,time:r.time,previous:r.parentRide,seats:r.seats}:null)
      }else if(["join","post","approve"].includes(a.op))setReplacement(null)
      if (a.op === "join") {exitDrive();M(true)}
      if (a.op === "post") {
        const index=gs.findIndex(g=>g.gid===a.activeId);
        if(index>=0){
          choose(index,gs[index]);
          T(a.kind); F(a.start); O(a.end); W(a.date);setPickupTime(a.time);M(true);
          window.scrollTo(0,0);
        } else M(true);
      }
      if(switching&&real&&gs.length&&window.location.hash!=="#my-rides"&&!pendingBookings().length){
        // A tab remembers only a booking reference. Always use the newly
        // authenticated projection, never cached trip details or write actions.
        let last
        try{last=sessionStorage.getItem("wf-open-trip")}catch{}
        const trip=d.rides.find(x=>x.id===last&&x.parentRide&&(x.mine||x.joined)&&!x.finishedAt&&!x.archived&&
          (x.status==="Confirmed"&&departure(x)+x.durationMinutes*60000>Date.now()||
           x.status==="Pending"&&x.pendingUntil>Date.now()))
        const index=trip?gs.findIndex(g=>g.gid===trip.p.gid):-1
        if(index>=0){
          choose(index,gs[index],true);M(true);R(trip);B("ride");setSyncState(null)
        }
      }
      if(switching&&real&&gs.length&&window.location.hash==="#my-rides"){
        M(true);showDir(false)
        window.history.replaceState(null,"",window.location.pathname+window.location.search)
      }
      if(switching)setNotice("")
      if(a.checkBooking){
        exitDrive()
        if(gs.length){showDir(false);M(true)}
        if(d.recorded===true)dismissBooking(a.checkBooking)
        setNotice(d.recorded===true?"Update recorded. Check the current ride status below.":"No receipt found for this account yet. Check My rides before trying again.")
      }
      if (n) N(a.op==="board"&&updated&&!updated.boardedAt?"Pickup code did not match":n);
      return true;
    } catch (e) {
      if(real && (e.code==="VERIFY_MOBILE" || e.code==="SIGNED_OUT"))requireMobile()
      else if(explicitSearch)setFailedSearch({query,message:e.message})
      else E(e.message);
    } finally {
      setPending(real?pendingBookings():[])
      lock.current=false; Y(false);
    }
  }
  function switchBoard(real, user = "0") {
    exitDrive();
    M(false);
    T("offer");
    if(real){setRecheck(false);return open("mobile")}
    act({ op: "read" }, "", false, user, true);
  }
  const restoreBoard=React.useEffectEvent(()=>{
    try {
      const saved=localStorage.getItem("wayfolk-language")
      if(["ta","kn"].includes(saved))setLanguage(saved)
      if(process.env.NODE_ENV==='development'&&sessionStorage.getItem('wayfolk-board')==='demo')switchBoard(false)
    }catch{ /* Hosted access does not depend on browser storage. */ }

  })
  useEffect(()=>{
    let active=true
    queueMicrotask(()=>{if(active)restoreBoard()})
    return ()=>{active=false}
  },[]);
  useEffect(() => {
    if (msg) {
      let t = setTimeout(() => N(""), 3500);
      return () => clearTimeout(t);
    }
  }, [msg]);
  const [syncState,setSyncState]=useState(null)
  const refreshTrip=useRef(null)
  const watching=modal==="ride"&&selected&&!selected.finishedAt&&(selected.status==="Pending"||selected.parentRide&&selected.status==="Confirmed")?selected.id:null
  useEffect(()=>{
    if(!live||entry)return
    try{
      if(watching&&selected?.parentRide&&(selected.mine||selected.joined))sessionStorage.setItem("wf-open-trip",watching)
      else sessionStorage.removeItem("wf-open-trip")
    }catch{}
  },[live,entry,watching,selected?.id])
  const authLost=React.useEffectEvent(requireMobile)
  const leaveDrive=React.useEffectEvent(exitDrive)
  const endSession=React.useEffectEvent(()=>setOnline(false))
  useEffect(()=>{
    if(entry||(modal&&!watching)||busy||!me)return
    let disposed=false,reading=false,retryTimer,attempt=0,offlineTimer
    let networkPaused=false,generation=0,resumeBy=0
    function endOutage(){
      if(disposed||!networkPaused)return
      dispatchSignal("stopped")
      endSession()
      E("Connection lost. Go online again when connected.")
    }
    function invalidate(){
      generation++
      reading=false
      if(watching&&live)setSyncState(old=>({id:watching,failed:true,checking:true,at:old?.id===watching?old.at:null}))
    }
    function disconnect(){
      if(!online){invalidate();return}
      if(networkPaused)return
      generation++
      reading=false
      networkPaused=true
      clearTimeout(retryTimer)
      retryTimer=undefined
      setChecking("offline")
      dispatchSignal("offline")
      resumeBy=Date.now()+30000
      offlineTimer=setTimeout(endOutage,30000)
    }
    function reconnect(){
      if(!online){
        if(!retrySearch||watching||mine)refresh()
        return
      }
      if(!networkPaused||document.hidden||!navigator.onLine)return
      clearTimeout(offlineTimer)
      if(Date.now()>=resumeBy)return endOutage()
      networkPaused=false
      setChecking("retry")
      refresh()
    }
    const ctrl=new AbortController()
    async function refresh(){
      if(document.hidden||live&&!navigator.onLine||lock.current||disposed||reading||retryTimer||networkPaused)return
      const session=generation
      let failure=0
      reading=true
      try{
        let d
        if(live){
          const res=await channel.current('/api/board',{method:'POST',headers:{'Content-Type':'application/json','x-wayfolk':'1'},body:JSON.stringify({op:"read",query:activeQuery}),signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(12000)])})
          if(disposed||session!==generation)return
          if(res.status===401||res.status===403){
            if(online)dispatchSignal("access_lost")
            return authLost()
          }
          failure=res.ok?400:res.status
          if(!res.ok)throw Error()
          d=await res.json()
        }else d=view(demo(),id,id==='0',demoReviewer(id),activeQuery)
        if(disposed||lock.current||session!==generation)return
        const lost=rides.find(r=>r.parentRide&&r.status==="Confirmed"&&!r.finishedAt&&!r.boardedAt&&!isDriver(r)&&
          r.p.gid===member?.gid&&groups(d.me).some(g=>g.gid===r.p.gid)&&
          !d.rides.some(x=>x.id===r.id)&&departure(r)+r.durationMinutes*60000>Date.now())
        if(lost){
          setReplacement({gid:lost.p.gid,start:lost.start,end:lost.end,date:lost.date,time:lost.time,previous:lost.parentRide,seats:lost.seats,automatic:lost.id})
          if(watching===lost.id||autoReplace===lost.id&&!modal&&!drive&&!directory&&!activeQuery)M(true)
          N("Your ride is no longer available. Check My rides for alternatives.")
        }
        if(watching){
          const trip=d.rides.find(r=>r.id===watching&&["Pending","Confirmed"].includes(r.status))
          if(trip){
            R(trip)
            setSyncState({id:watching,at:Date.now()})
          }
          else {
            R(null);B("")
            setNotice(translate(language,"This booking is no longer available. Check My rides before making another request."))
          }
        }
        const next=groups(d.me).findIndex(g=>g.gid===member?.gid)
        if(next<0){leaveDrive();G(0);N("Membership changed. Check your community.");setSearch(false);if(!groups(d.me).length)showDir(true)}else G(next)
        D(d)
        E(previous=>previous==="Could not refresh. Check your connection and refresh again."?"":previous)
        if(online){
          if(attempt||generation)dispatchSignal("recovered")
          setChecking(false)
        }
      }catch{
        if(!disposed&&session===generation){
          if(watching){
            setSyncState(old=>({id:watching,failed:true,at:old?.id===watching?old.at:null}))
            return
          }
          if(online){
            const delay=retryDelay(++attempt,failure)
            if(delay!==null){
              dispatchSignal("retry")
              setChecking("retry")
              retryTimer=setTimeout(()=>{retryTimer=undefined;refresh()},delay)
              return
            }
            dispatchSignal("stopped")
            endSession()
          }
          E('Could not refresh. Check your connection and refresh again.')
        }
      }finally{if(session===generation)reading=false}
    }
    const deadline=Math.min(...rides.filter(r=>!r.past && r.status==="Pending").map(r=>r.pendingUntil))
    const expiry=Number.isFinite(deadline) && deadline>Date.now() && setTimeout(refresh,Math.min(2147483647,Math.max(100,deadline-Date.now()+100)))
    window.addEventListener("offline",disconnect)
    window.addEventListener("online",reconnect)
    if(watching)refreshTrip.current=refresh
    const shortcut=live&&!modal&&!drive&&!mine&&!directory&&!activeQuery&&nextTrip(rides,member?.gid,Date.now())
    const watched=watching?selected:shortcut&&rides.find(r=>r.id===shortcut.id)
    const stream=new AbortController()
    let lastPulse=-Infinity
    const opened=performance.now()
    if(live&&watched&&channel.current&&!document.hidden&&navigator.onLine)
      void watchTrip(channel.current,watched,AbortSignal.any([ctrl.signal,stream.signal]),refresh,()=>{lastPulse=performance.now()})
    if(watching&&live&&(syncState?.id!==watching||syncState?.checking)){
      invalidate()
      refresh()
    }
    if(online&&firstRead.current){firstRead.current=false;refresh()}
    const immediate=rides.some(r=>r.mine&&r.instant&&!r.past&&!r.fullyBooked)
    const timeSensitive=mine&&rides.some(r=>(r.mine||r.joined)&&!r.finishedAt&&
      (r.status==="Pending"&&r.pendingUntil>Date.now()||r.parentRide&&r.status==="Confirmed"&&
        departure(r)-Date.now()<=900000&&departure(r)+r.durationMinutes*60000>Date.now()))
    const interval=setInterval(()=>{
      const now=performance.now()
      if(watching||now-lastPulse>3500||now-opened>=17500)refresh()
    },watching||shortcut||timeSensitive?6000:activeQuery?.mode==="road"?30000:online||immediate?5000:prefs.save?60000:30000)
    // A response started before suspension must never restore stale approval or pickup controls.
    function suspend(){
      stream.abort()
      if(!online)invalidate()
    }
    function resume(){
      if(document.hidden)return suspend()
      if(networkPaused)return reconnect()
      refresh()
    }
    function restore(e){if(e.persisted)resume()}
    window.addEventListener("pagehide",suspend)
    window.addEventListener("pageshow",restore)
    document.addEventListener("visibilitychange",resume)
    window.addEventListener('focus',refresh)
    window.addEventListener('storage',refresh)
    return ()=>{
      disposed=true
      if(refreshTrip.current===refresh)refreshTrip.current=null
      clearTimeout(offlineTimer)
      clearTimeout(retryTimer)
      clearTimeout(expiry)
      ctrl.abort()
      clearInterval(interval)
      document.removeEventListener("visibilitychange",resume)
      window.removeEventListener("pagehide",suspend)
      window.removeEventListener("pageshow",restore)
      window.removeEventListener("offline",disconnect)
      window.removeEventListener("online",reconnect)
      window.removeEventListener("focus",refresh)
      window.removeEventListener("storage",refresh)
    }
  },[prefs.save,entry,live,id,modal,watching,busy,member?.gid,me,rides,online,activeQuery,drive,mine,directory,autoReplace])
  function post(k){
    exitDrive()
    K(k)
    const scheduled=Date.parse(when+"T"+pickupTime+":00+05:30")
    open(!Number.isFinite(scheduled)||scheduled<=Date.now()?"reschedule":"post")
  }
 function submit(e){
   e.preventDefault()
   act({name:new FormData(e.target).get('name'),op:'profile',adult:true},'Profile saved')
 }
 const outcome=mine?{rides:rides.filter(r=>r.mine||r.joined),choices:[]}:search?
    discover(rides.filter(r=>!r.mine&&!r.joined&&(tab!=="offer"||((!space||r.foldingSpace)&&(price===""||r.cost<=Number(price))))&&(!directOnly||!r.partial)&&(maxDetourMinutes==null||(r.detourMinutes??(r.partial?Infinity:0))<=maxDetourMinutes)),member,{tab,limit,vehicle,directOnly,maxDetourMinutes,search,from,to,when,exactFrom,exactTo,memberships:list,groupId}):{rides:[],choices:[]}
 const {choices,side}=outcome
 const compare=comparePickup(query)
 const active=choices.length?[]:mine?outcome.rides:[...outcome.rides].sort((a,b)=>
   (order==="price"&&tab==="offer"?a.cost-b.cost:order==="duration"?a.durationMinutes-b.durationMinutes:0)||compare(a,b))
 const hiddenMatches=search&&!mine&&!active.length&&!choices.length&&rides.some(r=>!r.mine&&!r.joined&&r.kind===tab&&departure(r)>Date.now())
 const calendarDay=when?new Date(when+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Choose date'
  function details(r) {
    setSyncState(live?{id:r.id,failed:true,checking:true}:null)
    R({...r,query:activeQuery});
    open("ride");
  }
  const correction=search&&!mine&&!active.length&&!choices.length&&!error&&
    routeSuggestion(from,to,suggestions,me?.savedPlaces)
  const retryRoute=useRef(null)
  useEffect(()=>{
    const target=retryRoute.current
    retryRoute.current=null
    if(target&&target.gid===groupId&&target.from===from&&target.to===to&&(!target.time||(target.time===pickupTime&&target.date===when)))
      document.getElementById("private-search")?.requestSubmit()
  },[query,groupId,from,to,pickupTime,when])
  const context=member?.co
  const recent=rides.filter(r=>r.p.gid===groupId&&r.finishedAt&&r.boardedAt&&(r.mine||r.joined)).sort((a,b)=>b.finishedAt-a.finishedAt).slice(0,3)
  const dirty=(tab==="offer"&&(price!==""||space))||directOnly||maxDetourMinutes!=null||vehicle!=='Any vehicle'
  function restoreStops(ride,reverse=false){
    const a=ride.pins?.[0],b=ride.pins?.at(-1)
    F(reverse?ride.end:ride.start,reverse?b:a)
    O(reverse?ride.start:ride.end,reverse?a:b)
    setExactFrom(false);setExactTo(false);setToolsOpen(false);setOnlinePlaces(false)
    resetSearch()
  }
  function restoreDraft(draft){
    restoreStops({...draft,start:draft.from,end:draft.to})
    T(draft.kind);clearFilters();setInvalidQuery(null)
    const valid=pickupWindowOpen(draft.date,draft.time)
    if(valid){W(draft.date);setPickupTime(draft.time)}
    else leaveSoon()
    return valid
  }
  function repeatTrip(reverse){
    const ride=recent[0]
    if(!ride||busy||looking||lock.current||offline)return
    const start=reverse?ride.end:ride.start,end=reverse?ride.start:ride.end
    retryRoute.current={gid:groupId,from:start,to:end,date:when,time:pickupTime}
    restoreStops(ride,reverse)
    // Same values may already be on screen. React skips effects in that case.
    if(from===start&&to===end){
      retryRoute.current=null
      document.getElementById("private-search")?.requestSubmit()
    }
  }
  const [nextSearch,queueSearch]=useState(null)
  function findFavourite(route,reverse=false,slot){
    if(busy||looking||lock.current||offline||networkNotice)return
    const next=slot&&pickupWindowOpen(slot.date,slot.time)?slot:pickupWindowOpen(when,pickupTime)?{date:when,time:pickupTime}:soon()
    restoreStops(route,reverse)
    clearFilters();setInvalidQuery(null)
    W(next.date);setPickupTime(next.time)
    queueSearch({gid:groupId,from:reverse?route.end:route.start,to:reverse?route.start:route.end,date:next.date,time:next.time})
  }
  function reviewRoute(route){
    const i=list.findIndex(g=>g.gid===route.gid)
    if(i<0||busy||looking||offline)return
    const slot=departure(route)>Date.now()?route:soon()
    const kind=route.kind==="request"?"request":"offer"
    choose(i);T(kind);F(route.start);O(route.end)
    W(slot.date);setPickupTime(slot.time);setReplacement(null)
    queueSearch({kind,gid:route.gid,from:route.start,to:route.end,date:slot.date,time:slot.time})
  }
  useEffect(()=>{
    if(!nextSearch)return
    queueSearch(null)
    if(mine||directory||drive||entry||modal||query.kind!==(nextSearch.kind||"offer")||
      !Object.keys(nextSearch).every(k=>nextSearch[k]===query[k]))return
    document.getElementById("private-search")?.requestSubmit()
  },[nextSearch,query,mine,directory,drive,entry,modal])
  useEffect(()=>{
    if(autoReplace&&autoReplace===replacement?.automatic&&!entry&&!modal&&!busy&&!looking&&!offline&&mine&&!drive&&!directory&&
      groupId===replacement.gid)reviewRoute(replacement)
  },[autoReplace,replacement,entry,modal,busy,looking,offline,mine,drive,directory,groupId])
  const reconnectSearch=React.useEffectEvent(()=>{
    if(retrySearch&&!busy&&!looking&&!modal&&!entry&&!offline)document.getElementById("private-search")?.requestSubmit()
  })
  const previouslyOffline=useRef(offline)
  useEffect(()=>{
    if(previouslyOffline.current&&!offline)reconnectSearch()
    previouslyOffline.current=offline
  },[offline])
  function resetSearch(){setSearch(false);setFilterOpen(false)}
  function selectScope(v){
    if(v==='directory'){showDir(true);return}
    const index=list.findIndex(g=>g.gid===v)
    if(index<0||v===groupId||busy||looking)return
    drafts.current.set(groupId,{from,to,when,pickupTime,pins,tab,price,space,vehicle,fullRoute,extra,order,exactFrom,exactTo})
    const saved=drafts.current.get(v)
    choose(index)
    if(!saved)return
    drafts.current.delete(v)
    F(saved.from);O(saved.to);T(saved.tab)
    W(saved.when);setPickupTime(saved.pickupTime)
    setExactFrom(saved.exactFrom);setExactTo(saved.exactTo)
    setPrice(saved.price);setSpace(saved.space);V(saved.vehicle)
    setFullRoute(saved.fullRoute);setExtra(saved.extra);setOrder(saved.order)
    restorePins.current={gid:v,points:saved.pins}
  }
  const saveActions={
    suggestions,saved:me?.savedPlaces,
    onSave:label=>act({op:"savePlace",label},live?"Place saved to your profile":"Place saved in this demo profile"),
    onRemove:label=>act({op:"removePlace",label},"Saved place removed")
  }
  const recovery=live&&pending.length>0?<section className="booking-check" aria-label="Interrupted booking">
    <b role="alert">Booking update interrupted</b>
    <p>{offline?"Reconnect to check your booking. Your request won’t be resent.":"Check the latest update before retrying. This reads your current account without resending anything."}</p>
    <button type="button" className="outline" disabled={busy||offline} onClick={()=>act({op:"read",checkBooking:pending.at(-1)})}>Check booking status</button>
    <button type="button" disabled={busy} onClick={()=>{dismissBooking(pending.at(-1));setPending(pendingBookings());setNotice("")}}>Dismiss reminder</button>
  </section>:null
  const networkNotice=offline&&live?<p className="wf-offline" role="status">You’re offline. Reconnect to check availability or post a ride.</p>:null
  const otherTimes=!mine&&search&&!looking&&!error&&!active.length&&!choices.length&&<div className="wf-time-actions">
                <div className="wf-alternatives">
                  {adjacentWindows(query).map(slot=><button key={slot.time} disabled={busy||!!networkNotice} onClick={()=>{
                    retryRoute.current={...slot,from,to,gid:groupId}
                    W(slot.date);setPickupTime(slot.time)
                  }}>{tr("Try")} {slot.date===when?"":date(slot.date)+" · "}{time(slot.time)}</button>)}
                </div>
                  <button className="outline" onClick={()=>{dateRef.current?.focus();try{dateRef.current?.showPicker?.()}catch{}}}>{tr("Change date")}</button>
  </div>
  const currentScreen=directory||!member?"Directory":drive?"Drive":mine?"My rides":"Explore"
  useEffect(()=>{
    if(!toolsOpen)return
    const panel=document.getElementById("wf-location")
    panel?.focus({preventScroll:true})
    panel?.scrollIntoView({block:"start"})
  },[toolsOpen])
  function reviewStops(){
    setToolsOpen(false)
    const form=document.getElementById("private-search")
    form?.focus({preventScroll:true})
    requestAnimationFrame(()=>form?.scrollIntoView({block:"start"}))
  }
  function navigate(screen){
    if(screen!=="Explore")setToolsOpen(false)
    window.scrollTo(0,0)
    if(screen===currentScreen)return
    if(screen==="Drive")setDrive(true)
    else exitDrive()
    showDir(screen==="Directory")
    M(screen==="My rides")
    if(screen==="Explore"&&search){
      // The current board may contain another tab's results. Re-read before displaying matches.
      setSearch(false)
      setResumeSearch(query)
    }
  }
  function jumpToSettings(target){
    goToSettings(target)
    open("")
    navigate(member?"My rides":"Directory")
  }
  if(entry)return <main className="wf-entry" lang={language}>
    <section aria-label="Community sign in">
      <div className="wf-welcome"><strong><Route aria-hidden="true"/> Wayfolk</strong>
        <LanguagePicker language={language} onChange={changeLanguage}/>
      </div>
      <h1>{tr("Share your commute")}</h1>
      <p>{tr("Find a seat or offer one to people in your community.")}</p>
      {!recheck&&<details className="wf-intro">
        <summary>{tr("How Wayfolk works")}</summary>
        <ol>
          <li>{tr("Verify your phone and join a community you belong to.")}</li>
          <li>{tr("Search your group for rides or offer a seat.")}</li>
          <li>{tr("Check the cost and time. Your ride is confirmed only after approval.")}</li>
        </ol>
        <details><summary>{tr("My first ride")}</summary>
          <p>{tr("At pickup, the driver shows a code. Enter it only after boarding. Never use your sign-in code.")}</p>
        </details>
        <details><summary>{tr("My first offer")}</summary>
          <p>{tr("Mark your arrival while parked. Show the pickup code to the passenger in person. Never share a sign-in code.")}</p>
        </details>
      </details>}
      {recheck&&<>
              <h2>{tr("Sign-in needs attention")}</h2>
              <p role="alert">{tr("Your session changed. Check your account and verify your mobile before continuing. Check My rides before repeating an update.")}</p>
              <button className="primary" onClick={()=>setRecheck(false)}>{tr("Check account")}</button>
            </>}
      {!recheck&&<Mobile language={language} busy={busy} enter={()=>act({op:"read"},"",true,"0",true)}/>}
      {error&&<p role="alert">{error}</p>}
      {offline&&<p role="status">{tr("You’re offline. Reconnect to verify your number.")}</p>}
    </section>
  </main>
  if(modal==='post')return <RideEditor initialQuote={quote} initialPins={pins} offline={offline&&live} request={live?channel.current:null} {...{recovery,kind,from,to,when,list,data,live,busy,error,act,suggestions,pickupTime,initialGroup:groupId}} close={()=>open('')}/>
 return (
    <>
      <header inert={!!modal}>
        <div className="wrap bar">
          <strong>
            <span className="logo">
              <Route />
            </span>
            Wayfolk
          </strong>
          <MainNav {...{language,member,navigate}} current={currentScreen}
            count={(me?.activity?.length||0)+alerts.matches.length} compose={()=>open("compose")}/>
          <ThemePicker {...{prefs,language}} update={updatePrefs} compact/>
          <button
            className="avatar"
            aria-label={tr("Your profile")}
            onClick={() => profile(me)}
          >
            {me ? initials(me) : "+"}
          </button>
        </div>
      </header>
      <main className="wrap" data-screen={currentScreen} inert={!!modal}>
        {networkNotice}
        <div className="sr-journey" role="status">{alerts.matches.length?tr("Matches for your posts")+" · "+alerts.matches.length:""}</div>
        {!mine&&!drive&&!directory&&!modal&&!search&&alerts.matches.length>0&&<button className="wf-post-bell" onClick={()=>navigate("My rides")}>
          <Bell size={18}/>{tr("Matches for your posts")} · {alerts.matches.length}
        </button>}
        <datalist id="stops">{opts(suggestions)}</datalist>
        <datalist id="areas">
          {opts([...hubs, "Brookefield, Bengaluru", "Whitefield, Bengaluru"])}
        </datalist>
        {!modal&&notice&&<div role="status" className="booking-check">{notice}<button onClick={()=>setNotice("")}>Dismiss</button></div>}
        {!modal&&recovery}
        {member&&!drive&&!mine&&!directory&&!search&&!pending.length&&
          <ResumeTrip rides={rides} gid={member.gid} language={language} busy={busy}
            offline={offline&&live} details={details}/> }
        {!modal&&busy&&<div className="sync-state" role="status">Updating rides…</div>}
        {!modal && error && <div role="alert" className="retry-box">{error} <button disabled={busy} onClick={()=>act({op:"read"})}>{search||mine?"Refresh board":"Retry connection"}</button></div>}
        {drive&&member&&!directory?<Driver request={channel.current} key={String(live)+id+member.gid}
          alerts={alertGroups.has(groupId)} setAlerts={setGroupAlerts}
          {...{live,member,list,groupId,limit,context,details,online,setOnline,from,to,setDriveQuery,when,pickupTime}} rides={rides}
          draft={driverDraft?.gid===groupId?driverDraft:null} saveDraft={setDriverDraft} language={language}
          refreshing={checking} problem={error} leave={()=>navigate("Explore")}/> : directory || !member ? (
          <>
            {me && (
              <Directory
                language={language}
                key={live ? "live" : id}
                data={data}
                act={act}
                choose={choose}
                busy={busy}
                live={live}
              />
            )}
          </>
        ) : (
          <>
            {!mine ? (
              <>
                {live&&toolsOpen&&<section id="wf-location" tabIndex={-1} aria-label={tr("Map & places")} lang={language}>
                  <div className="wf-map-header">
                    <h2>{tr("Pick stops on map")}</h2>
                  </div>
                  <PlaceSearch startOnMap={!prefs.save} language={language} onPreview={(p,r)=>setEstimate(driveQuote(p,r))} key={member.gid} from={from} to={to} request={channel.current} selectedPins={pins} apply={(side,name,point)=>{
                  const pin=coarsePoint(...point)
                  if(side==="start"){F(name,pin);setExactFrom(false)}else{O(name,pin);setExactTo(false)}
                }}/>
                  <div className="wf-map-review">
                    <span>{from||tr("From")} → {to||tr("To")}</span>
                    <button type="button" className="primary" onClick={reviewStops}>{tr("Review stops")}</button>
                  </div>
                  <OnlinePlaces enabled={onlinePlaces} setEnabled={setOnlinePlaces}/>
                </section>}
                <section className="wf-journey" lang={language}>
                  <div className="wf-heading">
                    <span className="wf-scene" aria-hidden="true"/>
                    <h1 lang={language}>{tr("Where to?")}</h1>
                  <div className="group-picker">
                    <Users size={19}/><b>{context}</b><ChevronDown size={16}/>
                    <select aria-label={search?'Search communities':'Browse community'} value={groupId} onChange={e=>selectScope(e.target.value)}>
                      {list.map(g=><option key={g.gid} value={g.gid}>{g.co} · {g.area}</option>)}
                      <option value="directory">Find a community…</option>
                    </select>
                  </div>
                <div className="ride-tools">
                  <div lang={language} className="actions">
                    <button className="outline" onClick={()=>post("request")}><MessageSquarePlus size={18}/>{tr("Request a ride")}</button>
                    <button className="outline" onClick={()=>post("offer")}><Plus size={19}/>{tr("Offer a ride")}</button>
                  </div>
                </div>
                  </div>
                <div className="wf-plan">
                  <div lang={language} className="switcher" role="group" aria-label="Ride type">
                    <button aria-pressed={tab==="offer"} onClick={()=>T("offer")}>{tr("Available rides")}</button>
                    <button aria-pressed={tab==="request"} onClick={()=>T("request")}>{tr("Ride requests")}</button>
                  </div>
                <form tabIndex={-1} id="private-search" className="search wf-route" role="search" aria-busy={looking} onSubmit={e=>{
                  e.preventDefault()

                  if(!pickupWindowOpen(when,pickupTime)){
                    setInvalidQuery(query)
                    e.currentTarget.querySelector('input[type="time"]')?.focus()
                    return
                  }
                  if(!key(from)||!key(to)||key(from)===key(to)||!pickupTime){
                    setInvalidQuery(query)
                    const missing=!key(from)?pickupRef.current:e.currentTarget.querySelector(".loc:nth-child(3) input")
                    missing?.focus()
                    return
                  }
                  if(busy||lock.current||looking)return
                  pulse(prefs.touch)
                  setSearch(false)
                  setLooking(true);setToolsOpen(false);setInvalidQuery(null)
                  act({op:"read",query}).then(ok=>{
                    if(ok)setSearch(query)
                  }).finally(()=>setLooking(false))
                  if(window.matchMedia('(max-width:760px)').matches){
                    document.activeElement?.blur()
                  }
                }}>
                  <div className="loc">
                    <i />
                    <label>
                      <span lang={language}>{tr("From")}</span>
                      <StopInput {...saveActions}
                        ref={pickupRef}
                        maxLength={50}
                        onlineRequest={onlinePlaces&&channel.current} onPlace={place=>{F(place.name,place.point);setExactFrom(false)}}
                        placeholder={tr("Pickup location")} value={from}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>{F(e.target.value);setExactFrom(false)}}
                      />
                    </label>
                  </div>
                  <button type="button"
                    aria-label="Swap stops"
                    className="swap"
                    onClick={() => {
                      F(to,pins.end);setExactFrom(exactTo);setExactTo(exactFrom);
                      O(from,pins.start);
                    }}
                  >
                    <ArrowLeftRight size={17} />
                  </button>
                  <div className="loc">
                    <MapPin color="#f2644c" />
                    <label>
                      <span lang={language}>{tr("To")}</span>
                      <StopInput {...saveActions}
                        maxLength={50}
                        onlineRequest={onlinePlaces&&channel.current} onPlace={place=>{O(place.name,place.point);setExactTo(false)}}
                        placeholder={tr("Destination")} value={to}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>{O(e.target.value);setExactTo(false)}}
                      />
                    </label>
                  </div>
                  <div className="wf-schedule">
                  <label className="when">
                    <CalendarDays size={21}/>
                    <span>{tr("Departure")}{(when===day()||when===day(1))?(" · "+calendarDay.slice(0,-5)):""}<b>{tr(date(when))} <ChevronDown size={15}/></b></span>
                    <input required ref={dateRef} aria-label="Departure date" type="date" min={day()} value={when}
                      onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}}
                      onChange={e=>W(e.target.value||day())}/>
                  </label>

                  <label className="wf-time">{tr("Pickup (IST)")}
                    <input aria-label="Pickup time (IST)" required type="time" value={pickupTime} onChange={e=>setPickupTime(e.target.value)}/>
                  </label>
                  </div>
                </form>
                  {routeError&&<p className="wf-validation" role="alert">{routeError}</p>}
                  {retrySearch&&<p className="wf-validation" role="alert">{failedSearch.message}</p>}
                  <div className="wf-submit">
                    <button form="private-search" className="primary" lang={language} disabled={busy||looking||!!networkNotice}>
                      <Search size={19} aria-hidden="true"/>{looking?tr("Searching…"):tr(retrySearch?"Retry search":tab==="offer"?"Find rides":"Search")}
                    </button>
                    <button aria-expanded={filterOpen} aria-controls="options" className="filter-toggle" onClick={()=>setFilterOpen(!filterOpen)}>
                      <SlidersHorizontal size={17}/>{tr("Filters")}{dirty?" •":""}
                    </button>
                  </div>
                  <div className="wf-filters">
                {!filterOpen&&dirty&&<div className="applied">
                  {tab==="offer"&&space&&<button onClick={()=>setSpace(false)}>Folding wheelchair space<X size={14}/></button>}
                  {tab==="offer"&&price!==""&&<button onClick={()=>setPrice("")}>Up to ₹{price}<X size={14}/></button>}
                  {directOnly&&<button onClick={()=>setFullRoute(false)}>Full route<X size={14}/></button>}
                  {maxDetourMinutes!=null&&<button onClick={()=>setExtra("")}>≤ {extra} extra min<X size={14}/></button>}
                  {vehicle!=='Any vehicle'&&<button aria-label={"Remove "+vehicle+" filter"} onClick={()=>V("Any vehicle")}>{vehicle}<X size={14}/></button>}
                </div>}
                {filterOpen&&<div className="options" id="options">
                  <label>{tr("Vehicle")}<select value={vehicle} onChange={e=>V(e.target.value)}>{["Any vehicle","Car","Bike"].map(v=><option key={v} value={v}>{tr(v)}</option>)}</select></label>
                  {tab==="offer"&&<>
                    <label>{tr("Maximum per seat (₹)")}<input inputMode="numeric" placeholder={tr("Any price")} value={price} onChange={e=>setPrice(e.target.value.replace(/[^0-9]/g,"").slice(0,3))}/></label>
                    <label><input type="checkbox" checked={space} onChange={e=>setSpace(e.target.checked)}/> {tr("Room for a folded wheelchair")}</label>
                    <label>{tr("Pickup and drop")}<select value={fullRoute?"full":"any"} onChange={e=>setFullRoute(e.target.value==="full")}>
                      <option value="any">{tr("Include intermediate stops")}</option><option value="full">{tr("Full route only")}</option>
                    </select></label>
                    <label>{tr("Max extra minutes")}<select value={extra} onChange={e=>setExtra(e.target.value)}>
                      <option value="">{tr("Any or unknown")}</option>
                      {[0,5,10,15,30].map(x=><option value={x} key={x}>{x===0?tr("No detour"):x+" "+tr("minutes")}</option>)}
                    </select></label>
                  </>}
                  <button onClick={clearFilters}>{tr("Reset")}</button>
                  <button className="primary" onClick={()=>setFilterOpen(false)}>{tr("Done")}</button>
                </div>}
                  </div>
                  <details className="wf-search-info">
                    <summary className="wf-rule">{tr("How matching works")}</summary>
                    <p>{tr("Exact stops within 30 minutes of pickup")}</p>
                    <p>{tr("Names and meeting points stay private until approval.")}</p>
                  </details>
                </div>
                <div className="wf-map-tools">
                <details className="wf-shortcuts" key={"shortcuts-"+groupId}>
                  <summary><CalendarDays size={17}/>{tr("Shortcuts")}<ChevronDown size={16}/></summary>
                <div className="wf-quick">
                  <button type="button" onClick={()=>leaveSoon()}><CalendarDays size={16}/>{tr("In 15 min")}</button>
                  <button type="button" onClick={()=>leaveSoon(30)}>{tr("In 30 min")}</button>
                  <button type="button" onClick={()=>leaveSoon(60)}>{tr("In 1 hour")}</button>
                </div>
                  {!search&&me.savedPlaces?.some(label=>key(label)!==key(from))&&<div className="wf-destinations" role="group" aria-label={tr("Saved destinations")}>
                    <small>{tr("Saved destinations")}</small>
                    {me.savedPlaces.filter(label=>key(label)!==key(from)).slice(0,3).map(label=><button type="button" key={label}
                      aria-pressed={to===label} onClick={()=>{if(to!==label){O(label);setExactTo(false)}}}>
                      <MapPin size={15}/>{label}
                    </button>)}
                  </div>}
                {live&&tab==="offer"&&<Favourites key={"favourites-"+groupId} {...{query,points,language,rides}} suggest={prefs.suggest} request={channel.current} go={findFavourite} disabled={busy||looking||!!networkNotice||offline}/>}
                {live&&<SearchDraft key={"draft-"+groupId} {...{query,points,language}} request={channel.current} restore={restoreDraft} disabled={busy||looking||offline}/>}
                {!!recent.length&&<details className="saved-stops">
                  <summary>{tr("Recent trips in this community")}</summary>
                  {recent.map(r=><button type="button" key={r.id} onClick={()=>{restoreStops(r)}}>{r.start} → {r.end}</button>)}
                </details>}
                {!!me.savedPlaces?.length&&<details className="saved-stops">
                  <summary>{tr("Saved places")} ({me.savedPlaces.length})</summary>
                  <p>{live?"Only your profile sees this list.":"Demo places stay in this browser."} Choosing a place fills a search field. Only post public stops.</p>
                  {me.savedPlaces.map(label=><div key={label}><b>{label}</b>
                    <button onClick={()=>{F(label);setExactFrom(false)}}>{tr("From")}</button>
                    <button onClick={()=>{O(label);setExactTo(false)}}>{tr("To")}</button>
                    <button disabled={busy} aria-label={"Remove "+label} onClick={()=>saveActions.onRemove(label)}>{tr("Remove")}</button>
                  </div>)}
                </details>}
                </details>
                <div className="wf-quick wf-map-choices">
                  {live&&<button type="button" aria-describedby={!prefs.save&&!toolsOpen?"wf-tile-notice":undefined} aria-controls="wf-location" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}><MapPinned size={16}/>{tr("Map & places")}<ChevronDown size={15}/></button>}
                </div>
                {live&&!prefs.save&&!toolsOpen&&<small id="wf-tile-notice">{tr("OpenStreetMap receives the map area and IP")}</small>}
                {live&&onlinePlaces&&!toolsOpen&&<OnlinePlaces enabled={onlinePlaces} setEnabled={setOnlinePlaces}/>}
                {prefs.suggest&&!toolsOpen&&!looking&&!search&&tab==="offer"&&recent.length>0&&<div className="wf-repeat" lang={language}>
                  <small>{tr("Last trip")} · {tr("In this community")}</small>
                  <b>{recent[0].start} → {recent[0].end}</b>
                  <div>
                    <button disabled={busy||looking||offline} onClick={()=>repeatTrip(false)}><Search size={16}/>{tr("Search again")}</button>
                    <button disabled={busy||looking||offline} onClick={()=>repeatTrip(true)}><ArrowLeftRight size={16}/>{tr("Find return ride")}</button>
                  </div>
                  <small>{calendarDay} · {pickupTime?time(pickupTime)+" IST":tr("Pickup (IST)")}</small>
                </div>}
                {live&&<RouteGuide key={JSON.stringify(points)} points={points} request={channel.current} quote={quote} onQuote={setEstimate}/>}
                </div>
                </section>
                <div ref={resultsRef} className="wf-results" role="status" aria-atomic="true">
                  {looking?tr(slowSearch?"Still searching. Your stops are saved on this screen.":"Checking availability…"):search&&<>
                    <b>{choices.length?tr("Choose a stop"):active.length+" "+tr(active.length===1?"match":"matches")}</b>
                    <button onClick={resetSearch}>{tr("Clear search")}</button>
                  </>}
                </div>
                {looking&&<div className="wf-loading-rides" aria-hidden="true">
                  {[0,1].map(n=><div key={n}><span/><span/><span/></div>)}
                </div>}
              </>
            ) : (
              <div className="row title wf-rides-title">
                <h1 lang={language}>{tr("My rides")}</h1>
                <button
                  className="outline"
                  onClick={() => act({ op: "read" }, "Up to date")}
                >
                  <RefreshCw size={16} />
                  {tr("Refresh")}
                </button>
              </div>
            )}
            {mine&&<MatchAlerts {...{alerts,time,language}} disabled={busy||looking||offline} onReview={reviewRoute}/>}
            {mine&&replacement&&list.some(g=>g.gid===replacement.gid)&&<section className="wf-rebook">
              <b>{tr("Need another ride?")}</b><span>{replacement.start} → {replacement.end}</span>
              {live&&<ReplacementPreview route={replacement} request={channel.current} offline={offline}/>}
              <button className="primary" disabled={busy||offline} onClick={()=>reviewRoute(replacement)}>{tr("Find replacement rides")}</button>
              <small>{departure(replacement)>Date.now()?"Same pickup time":"Search for pickup in 15 minutes"} · All available vehicles</small>
              <button className="outline" onClick={()=>{
                choose(list.findIndex(g=>g.gid===replacement.gid))
                F(replacement.start);O(replacement.end)
                const slot=departure(replacement)>Date.now()?replacement:soon()
                W(slot.date);setPickupTime(slot.time);setReplacement(null);window.scrollTo(0,0)
              }}>{tr("Review another search")}</button>
              <button onClick={()=>setReplacement(null)}>Dismiss</button>
            </section>}
            {mine&&me.activity?.length>0&&<details className="wf-inbox">
              <summary><Bell size={18}/>Ride updates <b>{me.activity.length}</b><ChevronDown size={18}/></summary>
              {me.activity.map(x=>{
                const trip=x.bookingId&&active.find(r=>r.id===x.bookingId&&r.parentRide&&["Confirmed","Pending"].includes(r.status)&&!r.archived)
                return <article key={x.id}>
                  <div><b>{x.message}</b><small>{x.route} · {date(x.date)} · {time(x.time)} IST</small></div>
                  {trip&&<button className="outline" onClick={()=>details(trip)}>View trip</button>}
                </article>
              })}
              <button disabled={busy} onClick={()=>act({op:"clearActivity",ids:me.activity.map(x=>x.id)})}>Dismiss updates</button>
            </details>}
            {mine&&<History rides={active} language={language}/>}
            {mine&&<MyTrips request={live&&!offline&&!modal?channel.current:null} seen={seenMessages} language={language} rides={active} details={details} date={date} time={time}/>}
            {!mine&&search&&<p className="route-summary">{from} → {to||'Any drop-off'} · {calendarDay} · {tr(vehicle)}</p>}
            {choices.length>0&&<section className="stop-choice" aria-live="polite">
              <h2>{tr(side==="pickup"?"Which pickup did you mean?":"Which drop-off did you mean?")}</h2>
              {choices.map(label=>{
                const ride=outcome.rides.find(r=>r[side]===label)
                return <button key={label} onClick={()=>{
                  retryRoute.current={gid:groupId,from:side==="pickup"?label:from,to:side==="pickup"?to:label}
                  if(side==="pickup"){F(label);setExactFrom(true)}else{O(label);setExactTo(true)}
                }}>
                  <b>{label}</b>{ride&&<small>{[ride.p.co,ride.p.area,side==='pickup'&&ride.start===label&&ride.point].filter(Boolean).join(' · ')}</small>}
                </button>
              })}
            </section>}
            <span className="sr-journey" role="status">{busy||(!mine&&!search)?"":choices.length?choices.length+" "+tr("stops to choose from"):active.length+" "+tr("rides shown")}</span>
            {!mine&&search&&!active.length&&!choices.length&&!looking&&!error&&<section className="wf-recovery" lang={language}>
              <div><h2>{tr("No matches yet")}</h2>
              <p>{hiddenMatches&&dirty?tr("Your filters exclude the available matches."):tr("No rides within 30 minutes of {time}.").replace("{time}",time(pickupTime)+" IST")}</p>
              </div>
              {hiddenMatches&&dirty?<button className="primary" onClick={clearFilters}>{tr("Clear filters")}</button>:
                correction?<button className="primary" disabled={busy||!!networkNotice} onClick={()=>{
                  retryRoute.current={...correction,gid:groupId}
                  F(correction.from);O(correction.to);setExactFrom(false);setExactTo(false)
                }}>{tr("Search")} {correction.from} → {correction.to}</button>:
                <button className="primary" disabled={busy||!!networkNotice} onClick={()=>post(tab==="offer"?"request":"offer")}>{tr(tab==="offer"?"Post request":"Offer ride")}</button>}
            </section>}
            {live&&!mine&&search&&tab==="request"&&!choices.length&&!modal&&!dirty&&
              <details className="wf-alert-settings wf-request-watch" key={JSON.stringify(query)}>
                <summary><Bell size={17}/> {tr("Notify me about new ride requests")}</summary>
                <PushControl request={channel.current} query={query}/>
              </details>}
            {otherTimes&&(!live||tab!=="offer")&&otherTimes}
            {live&&!mine&&search&&tab==="offer"&&!choices.length&&!modal&&<Availability otherTimes={otherTimes} language={language}
              key={JSON.stringify([query,price,vehicle,space,directOnly,maxDetourMinutes,pins.start])}
              {...{query,member,rides,date,time,requireMobile}} request={channel.current}
              origin={pins.start} count={active.length} paused={!!(offline||busy||error)}
              filters={{price,vehicle,space,directOnly,maxDetourMinutes}}
              choose={(slot,place)=>{
                retryRoute.current={from:slot.from,to,gid:groupId,date:slot.date,time:slot.time}
                if(place){F(place.name,place.point);setExactFrom(true)}
                W(slot.date);setPickupTime(slot.time)
              }}/>}
            {!mine&&search&&active.length>0&&<div className="wf-order">
              <span>{time(pickupTime)} IST · {tr("pickup within 30 min either side")}</span>
              {active.length>1&&<label>{tr("Sort matches")} <select value={tab!=="offer"&&order==="price"?"pickup":order} onChange={e=>setOrder(e.target.value)}>
                <option value="pickup">{tr("Closest pickup time")}</option>
                <option value="duration">{tr("Shortest trip")}</option>
                {tab==="offer"&&<option value="price">{tr("Lowest share")}</option>}
              </select></label>}
            </div>}
            {!mine&&!looking&&<section className="grid rides wf-comparison" aria-label={tab==="offer"?"Available rides":"Ride requests"}>
              {active.map(r=><MatchCard language={language} key={r.id} ride={r} query={query} time={time} onOpen={()=>details(r)}/>)}
            </section>}
            {!mine&&search&&!looking&&active.length>0&&<button className="wf-edit-search" onClick={reviewStops}>
              <Search size={18} aria-hidden="true"/>{tr("Edit search")}
            </button>}
            {mine && !looking && !active.length && !choices.length && !error && (!live||!offline) && (
              <section className="empty">
                  <MapPinned className="wf-empty-symbol" />
                  <h2>{tr("No rides yet")}</h2>
                  <p>{tr("Your posts and responses will appear here.")}</p>
                <div className="row">
                  <button className="primary" onClick={()=>navigate("Explore")}>{tr("Explore rides")}</button>
                </div>
              </section>
            )}
          </>
        )}
        {mine&&!directory&&member&&live&&<TripAlerts language={language} onReview={reviewRoute} request={channel.current} alerts={tabAlerts}/>}
        {(mine||directory||!member)&&me&&<>
          {live&&<SafetyCenter {...{data,act,busy}}/>}
          <Reports {...{data,act,busy,language}} details={details}/>
        </>}
        <footer>
          Adults only · Times in IST · Memberships reviewed.{" "}
          {!live && "Demo trips and distances are illustrative."}
        </footer>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && me && !busy) open("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && me && !busy) open("");
          }}
        >
          <section ref={dialogRef} tabIndex={-1} className="dialog wf-sheet" role="dialog" aria-modal="true" aria-label={({ride:'Ride details',profile:'Your profile',board:'Choose a board',mobile:'Mobile verification',compose:'Post a ride',reschedule:'Choose a new departure'})[modal]}
          onKeyDown={e=>{
            if(e.key!=='Tab')return
            const els=Array.from(e.currentTarget.querySelectorAll('input,select,button,summary,a[href],textarea,[tabindex]'))
              .filter(el=>el.tabIndex>=0&&!el.disabled&&el.getClientRects().length)
            const first=els[0],last=els[els.length-1]
            if(e.shiftKey&&(document.activeElement===first||document.activeElement===e.currentTarget)){e.preventDefault();last?.focus()}
            else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
          }}>
            <div className="wf-sheet-bar">
              <span aria-hidden="true"/>
            <button
              className="close"
              aria-label="Close" disabled={busy}
              onClick={() => (me ? open("") : setEntry(true))}
            >
              <X />
            </button>
            </div>
            <div className="wf-sheet-body" key={modal}>
            {modal==="reschedule"&&<>
              <h2>Choose a new departure</h2>
              <p>{pickupTime&&when?"Your selected departure has passed.":"Choose a pickup time."} Your stops are still here.</p>
              {[15,30,60].map(minutes=><button type="button" className="choice" key={minutes}
                onClick={()=>{leaveSoon(minutes);open("post")}}>
                <CalendarDays size={18}/>{tr(minutes===60?"In 1 hour":"In "+minutes+" min")}
              </button>)}
              <button type="button" className="outline" onClick={()=>{open("");navigate("Explore");requestAnimationFrame(()=>dateRef.current?.focus())}}>Edit date and time</button>
            </>}
            {modal==='compose'&&<>
              <h2>Post a ride</h2>
              <p className="wf-compose-group"><Users size={17}/>{context}</p>
              <button className="choice" onClick={()=>post("offer")}><CarFront/><span>{tr("Offer a ride")}<small>Share a spare seat on your route.</small></span></button>
              <button className="choice" onClick={()=>post("request")}><MessageSquarePlus/><span>{tr("Request a ride")}<small>Let your community know where you’re going.</small></span></button>
            </>}
            {modal==="mobile"&&<Mobile language={language} busy={busy} enter={()=>act({op:"read"},"",true,"0",true)}/>}
            {modal === "board" && (
              <>
                <h2>Choose a board</h2>
                {!live&&<>                <p>
                  Sign in and verify your mobile number. Then create your profile and join a group to offer a seat or request a ride.
                </p>
                <button className="primary" onClick={() => switchBoard(true)}>
                  Open community board
                </button>
                </>}
                {process.env.NODE_ENV==="development"&&<details className="wf-samples">
                  <summary>Sample rides · local only</summary>
                  <p>Sample rides stay in this browser. Switching to a sample profile leaves the live board.</p>
                  <button className="outline" onClick={()=>switchBoard(false)}>Explore sample rides</button>
                  {!live&&<label>Demo member<select value={id} onChange={e=>switchBoard(false,e.target.value)}>
                    {Object.entries(data.me?demo().users:{}).map(([uid,p])=><option key={uid} value={uid}>{p.name} · Demo {Number(uid)+1}</option>)}
                  </select></label>}
                </details>}
              </>
            )}
            {modal === "profile" && (
              <div className="wf-settings" lang={language}>
                <h2>{tr("Your profile")}</h2>
                <div className="wf-settings-pickers">
                  <ThemePicker {...{prefs,language}} update={updatePrefs}/>
                  <label><span>{tr("Language")}</span><LanguagePicker language={language} onChange={changeLanguage}/></label>
                </div>
                <details className="wf-account" open={!me}>
                  <summary>{tr("Account")}<small>{me?.name}</small></summary>
                  <form className="wf-profile" onSubmit={submit}>
                <p>
                  Use a name other members will recognize. Community membership does not verify identity.
                </p>
                <label>
                  <span lang={language}>{tr("Display name")}</span>
                  <input
                    required
                    maxLength={40}
                    name="name"
                    defaultValue={me?.name}
                  />
                </label>
                <label>
                  <input type="checkbox" required /> I’m 18 or older.
                </label>
                <button className="primary" disabled={busy||!!networkNotice} lang={language}>{tr("Save profile")}</button>
                {networkNotice}
                  </form>
                  {live&&me&&<DeleteAccount {...{act,busy}}/>}
                </details>
                {live&&me&&member&&<button className="wf-settings-link" type="button" disabled={busy} onClick={()=>jumpToSettings("trip-alerts")}>
                  {tr("Notifications")}<ChevronDown size={16}/></button>}
                {live&&me&&<button className="wf-settings-link" type="button" disabled={busy} onClick={()=>jumpToSettings("safety-settings")}>
                  {tr("Safety and driver checks")}<ChevronDown size={16}/></button>}
                {live&&me&&<TripHelp language={language}/>}
                {me&&<Preferences prefs={prefs} update={updatePrefs} language={language} request={live?channel.current:null}/>}
                {me&&(!live||process.env.NODE_ENV==="development")&&<button className="wf-settings-link" type="button" onClick={()=>open("board")}>
                  {live?"Community board":"Demo board"} <ChevronDown size={16}/></button>}
              </div>
            )}
            {modal==="ride"&&networkNotice}
            {modal === "ride" && selected && (
              <Ride {...{autoReplace,setAutoReplace}} seen={seenMessages} key={selected.id} sync={live&&watching&&syncState?.id===watching?syncState:null} retry={()=>refreshTrip.current?.()} offline={offline} request={live?channel.current:null} {...{data,live,language}} busy={busy||!!networkNotice} r={selected} act={act} from={selected.pickup||selected.start} to={selected.drop||selected.end} />
            )}
            {modal==="ride"&&recovery}
            {error && <p role="alert">{error}</p>}
            {busy && <small role="status">Updating…</small>}
            </div>
          </section>
        </div>
      )}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </>
  );
}
function StopNote({ride:r}) {
  if(!r.via) return detourText(r)?<small className="stop-note">{detourText(r)}</small>:null
  const pickup=r.from||r.pickup||r.start
  const estimate=stopTime(r,pickup)
  return <small className="stop-note">
    {pickup!==r.start && (estimate ? "Est. pickup at "+pickup+" · "+estimate+" · " : "Confirm pickup time with the driver · ")}
    {r.detourMinutes==null?"Detour unknown":r.detourMinutes===0?"No detour":r.detourMinutes+" extra min included"}
  </small>
}
function Ride({ autoReplace,setAutoReplace,seen, request, r, sync, retry, offline, act, from, to, data, live, busy, language }) {

  const [now,setNow]=useState(Date.now)
  const tr=x=>translate(language,x)
  const [responseVehicle,setResponseVehicle]=useState(r.query?.vehicle==="Bike"?"Bike":"Car")
  const [seats,setSeats]=useState(1)
  const [pickupCode,setPickupCode]=useState("")
  const driver=isDriver(r)
  const phase=progress(r,driver,now,departure(r))
  const nearbyReview=r.query?.mode==="nearby"&&!r.joined&&!r.mine
  const areaExpired=nearbyReview&&now-r.query.fixAt>=45000
  const needsTimer=!!phase&&!r.finishedAt||r.status==="Pending"||nearbyReview&&!areaExpired
  useEffect(()=>{
    if(!needsTimer)return
    const tick=setInterval(()=>setNow(Date.now()),nearbyReview||r.status==="Pending"?1000:5000)
    return ()=>clearInterval(tick)
  },[r.id,needsTimer,nearbyReview,r.status])
  const [elapsed, setElapsed] = useState(false)
  useEffect(() => {
    if (r.past) return
    const deadline = r.status==="Pending"?r.pendingUntil:departure(r)
    setElapsed(false)
    function checkTime() {
      if (Date.now() >= deadline) setElapsed(true)
    }
    const timer = setInterval(checkTime, 1000)
    checkTime()
    return () => clearInterval(timer)
  }, [r])
  if (!r.past && r.status!=="Confirmed" && (elapsed || holdExpired(r))) return <>
    <h2>{tr(r.status==="Pending" ? "Approval window ended" : "Departure time reached")}</h2>
    <p>{tr("Refresh to see the latest booking status.")}</p>
    <button className="primary" onClick={()=>act({op:"read"})}>{tr("Refresh board")}</button>
  </>
  function run(op) {
    if(op==="board")setPickupCode("")
    act(
      { op, id: r.id, from, to, revision:r.revision, ...(op==="join"?{seats,vehicle:responseVehicle}:{}), ...(op==="board"?{pickupCode}:{}) },
      tr(op==="noShow"?"Pickup missed · No contribution due":op === "join" ? "Sent for approval · Check My rides" : op==="approve"?"Booking approved · Check My rides":op==="leave"?(r.joined?"Withdrawal recorded":"Response declined"):op==="cancel"?(r.parentRide?"Booking cancelled":"Listing closed"):"Ride updated"),
    );
  }
  return (
    <>
      <BookingHeader language={language} r={r} now={now}/>
      {r.status==="Pending" && <section className="wf-approval wf-countdown" data-urgent={r.pendingUntil-now<=120000} lang={language}>
        <b>{translate(language,r.mine?"Your approval is needed":driver?"Waiting for the passenger":"Waiting for the driver")}</b>
        {r.pendingUntil-now<=120000&&<strong role="status">{translate(language,"Approval window closing soon")}</strong>}
        <span role="timer" aria-live="off">{tr("{m} min {s} s left").replace("{m}",Math.max(0,Math.floor((r.pendingUntil-now)/60000))).replace("{s}",Math.max(0,Math.floor((r.pendingUntil-now)/1000)%60))}</span>
        <progress max={HOLD_MINUTES*60000} value={Math.max(0,r.pendingUntil-now)} aria-label={tr("Time left for approval")}/>
        <small>{tr("Awaiting approval until")} {new Date(r.pendingUntil).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST. {tr("No seat is reserved until approval.")}</small>
        <b>{tr(r.mine?"Review the trip below, then accept or decline.":"No action needed. Check My rides for a response.")}</b>
      </section>}
      {live&&(phase||r.status==="Pending")&&!r.finishedAt&&<>
        {phase&&<TripHelp key={r.id} ride={r} language={language}/>}
        <section className="wf-trip-sync" data-stale={!!sync?.failed||offline} aria-label="Booking connection">
          <span role="status">{tr(offline?"Offline · Booking updates paused":sync?.checking?"Checking current booking…":sync?.failed?"Booking may be out of date":"Watching for booking updates")}</span>
          {sync?.at&&<small>{tr("Last checked at")} {new Date(sync.at).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>}
          {sync?.failed&&!sync?.checking&&!offline&&<button className="outline" disabled={busy} onClick={retry}>{tr("Retry update")}</button>}
        </section>
      </>}
      {!r.finishedAt&&<StopNote ride={r}/>}
      {phase&&<section className="wf-progress" lang={language} aria-label="Trip progress">
        <strong lang={language} role="status">{translate(language,phase.label)}</strong>
        {phase.hint&&<p>{tr(phase.hint)}</p>}
        {driver&&!sync?.failed&&(!live||!offline)&&phase.label==="At pickup"&&r.pickupCode&&<p>{tr("Pickup code")} <strong data-testid="pickup-code">{r.pickupCode}</strong> · {tr("valid until")} {new Date(pickupDeadline(r,departure(r))).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}
        {phase.op==="board"&&<label>{tr("Pickup code")}<input inputMode="numeric" autoComplete="off" maxLength={6} value={pickupCode} onChange={e=>setPickupCode(e.target.value.replace(/\D/g,""))}/></label>}
        {phase.op==="board"&&r.codeAttempts>0&&<p role="alert">{tr("Code did not match. {n} attempts left.").replace("{n}",maxAttempts-r.codeAttempts)}</p>}
        {canReportAbsence(r,driver,now,departure(r))&&<button type="button" className="outline" disabled={busy||offline||sync?.failed} onClick={()=>{if(window.confirm(tr("Couldn’t meet? This ends the booking for both of you without boarding or a contribution.")))run("noShow")}}>{tr("Report missed pickup")}</button>}
        {phase.op&&<button type="button" className="primary" disabled={busy||offline||sync?.failed||(phase.op==="board"&&pickupCode.length!==6)} onClick={()=>run(phase.op)}>{tr(phase.button)}</button>}
        {r.finishedAt&&!r.noShowAt&&<p>Completed at {new Date(r.finishedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}
      </section>}
      {live&&phase&&!driver&&!r.finishedAt&&!r.boardedAt&&<label className="wf-consent">
        <input type="checkbox" checked={autoReplace===r.id} onChange={e=>setAutoReplace(e.target.checked?r.id:false)}/>
        {translate(language,"Search for replacements if my ride disappears. Never book automatically.")}
      </label>}
      {live&&<PickupUpdates {...{r,data,act,language}} busy={busy||offline||sync?.failed}/>}
      {live&&r.status==="Confirmed"&&r.parentRide&&!r.finishedAt&&now>=departure(r)-900000&&now<departure(r)+r.durationMinutes*60000&&
        <TripChat key={r.id} {...{request,driver,language,seen}} id={r.id} offline={offline||sync?.failed}/>}
      {r.finishedAt?<TripSummary ride={r} language={language}/>:<>
      <JourneySummary language={language} ride={r} from={r.from||from} to={r.to||to}/>
      {r.via&&<details><summary>Intermediate stops</summary>
        {[r.via,r.via2].filter(Boolean).map(stop=><p key={stop}>{stop} · {stopTime(r,stop)||"Time unconfirmed"}</p>)}
      </details>}
      <StopMap ride={r}/>
      {live&&r.pins?.some(Boolean)&&(r.mine||r.status==="Confirmed")&&<StreetMap key={r.id} points={r.pins} request={request}/>}
      {live&&!r.finishedAt&&r.status==="Confirmed"&&r.parentRide&&(r.mine||r.joined)&&<TripSharing key={"sharing-"+r.id} ride={r} request={request} language={language}/>}
      {live&&!r.finishedAt&&r.status==="Confirmed"&&(r.mine||r.joined)&&r.pins?.some(Boolean)&&
        <div className="wf-share"><small>Open directions while parked. Google Maps receives the selected public pin.</small>
          {r.pins.map((pin,i)=>navigationUrl(pin,r.vehicle)&&<button type="button" key={i}
            onClick={()=>window.open(navigationUrl(pin,r.vehicle),"_blank","noopener,noreferrer")}>
            Directions to {i===0?"pickup":i===r.pins.length-1?"destination":"stop "+i}</button>)}
        </div>}
      {r.kind==="offer" && <RoadEstimate ride={r} live={live}/>}
      <dl className="facts">
        {r.mine&&!r.parentRide&&<div><dt>{tr("Meeting point")}</dt><dd>{r.point}</dd></div>}
        <div><dt>{tr("Visible to")}</dt><dd>{r.p.co} {tr("only")}</dd></div>
      </dl>
      {r.seats&&r.kind==="offer"&&<p>{r.seats} {tr(r.seats>1?"passenger seats":"passenger seat")} · ₹{r.cost*r.seats} {tr("total")}</p>}
      {!r.mine&&!r.joined&&<small>{tr("Wayfolk charges no fees or cancellation penalty. Agree on any shared cost before travelling.")}</small>}
      {r.capacity>1&&<p>{r.capacity} {tr("passenger seats per leg")}</p>}
      {r.boardedAt?null:r.past||elapsed?(phase?null:<p>{tr("Departure time has passed. This record is read-only.")}</p>):<>
      {!r.mine && !r.joined && (
        <>
          <div className="journey-check">
            <b>{tr(r.kind==="offer"?"Your pickup":"Passenger pickup")}</b>
            <div>{from} → {to}</div>
            <small>{from===r.start?r.point||tr("Shared after approval"):tr("Intermediate stop · Confirm the meeting point before travel.")} · {stopTime(r,from)||tr("Time to be confirmed")}</small>
          </div>
          {r.available>1&&<label>{tr("Seats to reserve")}<select value={seats} onChange={e=>setSeats(+e.target.value)}>
            {Array.from({length:r.available},(_,i)=><option key={i}>{i+1}</option>)}</select>
            <small>₹{r.cost} {tr("per seat")} · ₹{r.cost*seats} {tr("total")}. {tr("One pickup code covers your party.")}</small></label>}
          <div className="wf-approval">
            <b>{r.kind==="offer"?seats+" "+tr(seats===1?"seat":"seats")+" · ₹"+(r.cost*seats)+" "+tr("requested"):tr("Passenger budget")+" · ₹"+r.cost}</b>
            <small>{r.kind==="offer"?"₹"+r.cost+" × "+seats+" + ₹0 = ₹"+(r.cost*seats):"₹"+r.cost+" + ₹0 = ₹"+r.cost} · {translate(language,"No platform or cancellation fee. Nothing to pay now.")}</small>
            <span>{translate(language,r.kind==="offer"?"The driver must approve before your trip is confirmed.":"The passenger must approve before your trip is confirmed.")}</span>
            <small>{tr("Pending for up to {n} minutes. Approval shares names and pickup details and closes conflicting trips. Check My rides for updates.").replace("{n}",HOLD_MINUTES)}</small>
          </div>
          {r.vehicle==="Either"&&<label>Reviewed vehicle<select disabled={!!r.query?.vehicle} value={responseVehicle} onChange={e=>setResponseVehicle(e.target.value)}><option>Car</option><option>Bike</option></select></label>}
          {areaExpired&&<p role="status">Location expired. Close this request and go online in Drive for a fresh match.</p>}
          <button className="primary" disabled={busy||areaExpired||offline} onClick={() => run("join")}>
            {translate(language,r.kind === "offer" ? "Request seat" : "Offer a lift")}
          </button>
        </>
      )}
      {r.mine && r.status === "Pending" && <small>{tr("Confirming closes overlapping posts and responses for both people.")}</small>}
      {r.mine && r.status === "Pending" && (
        <button title="Confirm this trip for both people" disabled={busy||sync?.failed||(live&&offline)} className="primary" onClick={() => run("approve")}>
          {tr("Accept response")}
        </button>
      )}
      {(r.joined||r.mine)&&<EndBooking language={language} key={r.status+"-"+r.revision} r={r} run={run} busy={busy||!!sync?.failed}/>}
      </>}
      </>}
      <ReportRide language={language} key={"report-"+r.id} ride={r} {...{data,act,live,busy,request}}/>
      {live&&<SafetyRide {...{data,r,act,busy}}/>}
    </>
  );
}
