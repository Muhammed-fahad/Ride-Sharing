"use client";
import {restoreDemoPins} from "./demo-pins.js"
import StopInput from "./StopInput.jsx"
import JourneySummary from "./JourneySummary.jsx"
import {pendingBookings,dismissBooking} from "./recovery.js"
import {dispatchSignal,retryDelay} from "./dispatch-health.js"
import Driver from "./Driver.jsx"
import Mobile from "./Mobile.jsx"
import {translate} from "./journey.js"
import RoadEstimate from "./RoadEstimate.jsx"
import StopMap from "./StopMap.jsx"
import {usePickup} from "./usePickup.js"
import { ReportRide, Reports } from "./Reports.jsx"
import { stopTime } from "./timetable.js"
import {boardSession} from "./board-session.js"
import { sendBoard } from "./board-client.js"
import {searchScope} from './scope.js'
import {discover} from "./feed.js"
import Directory from "./Directory.jsx";
import { init } from "./directory.js";

import RideEditor from "./RideEditor.jsx"
import React, { useState, useEffect, useRef } from "react";
import {
  CirclePlus,Compass,SlidersHorizontal,MessageSquarePlus,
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
  view,
  update,
  level,
  distance,
  day,
  hubs,
  scope,
  places,
  groups,
  current,
  area,
  examples,

  stops,
  key,
} from "./model.js";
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
        limit: 4,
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
    if(value)E("")
  }
  function exitDrive(){setOnline(false);setDrive(false)}
  const [language,setLanguage]=useState("en")
  const tr=label=>translate(language,label)
  const pickupRef=useRef(null)
  const [live, L] = useState(false),
    [id, I] = useState("0"),
    [data, D] = useState(() => view(seed(), "0", true)),
    [tab, T] = useState("offer"),
    [mine, M] = useState(false),
    [modal, B] = useState(""),
    [selected, R] = useState(null),
    [error, E] = useState(""),
    [busy, Y] = useState(false),
    [msg, N] = useState("");
  const [from, F] = useState(start),
    [to, O] = useState(end),
    [when, W] = useState(day(1)),
    [limit, A] = useState(3),
    [vehicle, V] = useState("Any vehicle"),
    [kind, K] = useState("offer");
  const [fullRoute,setFullRoute]=useState(false)
  const [extra,setExtra]=useState("")
  const directOnly=tab==="offer" && fullRoute
  const maxDetourMinutes=tab==="offer" && extra!=="" ? Number(extra) : undefined
  const [filterOpen,setFilterOpen]=useState(false)
  const resultsRef=useRef(null)
  const dialogRef=useRef(null)
  const opener=useRef(null)
  const [recheck,setRecheck]=useState(false)
  useEffect(()=>{
    if(!modal||modal==='post')return
    const prior=opener.current, box=dialogRef.current
    box?.focus()
    const scroll=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{document.body.style.overflow=scroll;(prior?.isConnected?prior:document.getElementById("drive-availability"))?.focus?.({preventScroll:true})}
  },[modal])
  const lock=useRef(false);
  const [groupId,setGroupId]=useState('discover')
  const [exactFrom,setExactFrom]=useState(false),[exactTo,setExactTo]=useState(false)
  const dateRef=useRef(null)
  const [search, setSearch] = useState(false);
  const [idx, G] = useState(0),
    [directory, showDir] = useState(false);
  const { me, rides } = data,
    member = React.useMemo(()=>current(me,idx),[me,idx]),
    list = React.useMemo(()=>groups(me),[me]);
  const gps=usePickup(!drive&&!!member&&!mine&&!directory&&tab==="offer"&&(!modal||modal==="ride"),live,()=>{
    setSearch(true)
    setExactFrom(false)
  })
  const near=gps.near
  const ranges = [
    ...scope.slice(
      0,
      member?.demo && hubs.includes(member?.area) || member?.lat != null ? 5 : 2,
    ),
    ...(member?.parent ? [scope[5]] : []),
  ];
  const nearLimit=member?.lat!=null||member?.demo&&hubs.includes(member?.area)?3:1
  const eligible=React.useMemo(()=>discover(rides,member,{tab,limit,vehicle,maxDetourMinutes,search:false,memberships:list,groupId}).rides,[rides,member,list,tab,limit,vehicle,groupId,maxDetourMinutes])
  const suggestions = [
    ...new Set(
      [...list.map((x) => x.co), ...places, ...eligible.flatMap(stops)].filter(
        Boolean,
      ),
    ),
  ];
  function choose(i, g = list[i]) {
    gps.clear();showDir(false);
    setSearch(false);
    G(i);setGroupId(g.gid);setExactFrom(false);setExactTo(false)
    F(g.type === "Workplace" ? g.area : g.co);
    O(end);
    A(0);
    V("Any vehicle");setExtra("");setFullRoute(false);
    M(false);
    T("offer");
  }
  function profile() {
    open("profile");
  }
  function requireMobile(){
    exitDrive();setPending([]);setNotice("")
    gps.clear();R(null);N("");L(false);I("0");D(view(seed(),"0",true))
    setGroupId("discover");G(0);M(false);showDir(false);setSearch(false)
    F(start);O(end);setExactFrom(false);setExactTo(false)
    setRecheck(true);open("mobile")
  }
  function open(m) {
    if(m)setOnline(false)
    if(m&&!modal)opener.current=document.activeElement
    E("");
    B(m);
  }
  async function act(a, n = "", real = live, user = id, switching = false) {
    if (busy||lock.current) return;
    lock.current=true;
    Y(true);
    E("");
    if (a.op !== "post") a.activeId = a.op==="join" ? selected?.viaGroup?.gid : member?.gid;
    try {
      let d;
      if (real) {
        if(switching||!channel.current)channel.current=boardSession()
        d = await sendBoard(a,channel.current)
      } else {
        let s = demo();
        if (a.op !== "read") update(s, user, a, user === "0",demoReviewer(user));
        if(a.op!=="read")localStorage.setItem("wayfolk-v1", JSON.stringify(s));
        d = view(s, user, user === "0",demoReviewer(user));
      }
      if(switching)try{sessionStorage.setItem('wayfolk-board',real?'live':'demo')}catch{}
      L(real);
      I(user);
      D(d);
      B("");
      const gs = groups(d.me);
      if (!gs.length) {
        setGroupId("discover");setSearch(false)
        G(0);
        A(0);
        showDir(true);
        if (!d.me) profile();
      } else if (switching) {
        choose(
          Math.min(real ? 0 : idx, gs.length - 1),
          gs[Math.min(real ? 0 : idx, gs.length - 1)],
        );
        const anchor=gs[Math.min(real?0:idx,gs.length-1)]
        setGroupId('discover');A(anchor.lat!=null||anchor.demo&&hubs.includes(anchor.area)?3:1)
      } else if (gs[idx]?.gid !== member?.gid) {
        const next=gs.findIndex(g=>g.gid===member?.gid)
        if(next>=0)G(next)
        else{
        setGroupId(gs[0].gid);setSearch(false);setExactFrom(false);setExactTo(false)
        G(0);
        F(gs[0].type === "Workplace" ? gs[0].area : gs[0].co);
        A(0);
      }
      }
      if (a.op === "join") {exitDrive();M(true)}
      if (a.op === "post") {
        const index=gs.findIndex(g=>g.gid===a.activeId);
        if(index>=0){
          choose(index,gs[index]);
          T(a.kind); F(a.start); O(a.end); W(a.date);
          window.scrollTo(0,0);
        } else M(true);
      }
      if(switching)setNotice("")
      if(a.checkBooking){
        exitDrive()
        if(gs.length){showDir(false);M(true)}
        if(d.recorded===true)dismissBooking(a.checkBooking)
        setNotice(d.recorded===true?"Update recorded. Check the current ride status below.":"No receipt found for this account yet. Check My rides before trying again.")
      }
      if (n) N(n);
      return true;
    } catch (e) {
      if(real && (e.code==="VERIFY_MOBILE" || e.code==="SIGNED_OUT"))requireMobile()
      else E(e.message);
    } finally {
      setPending(real?pendingBookings():[])
      lock.current=false; Y(false);
    }
  }
  function switchBoard(real, user = "0") {
    exitDrive();gps.clear()
    M(false);
    T("offer");
    if(real){setRecheck(false);return open("mobile")}
    act({ op: "read" }, "", false, user, true);
  }
  const restoreBoard=React.useEffectEvent(()=>{
    try {
      const saved=localStorage.getItem("wayfolk-language")
      if(["ta","kn"].includes(saved))setLanguage(saved)
      D(view(demo(), "0", true));
      if(sessionStorage.getItem('wayfolk-board')==='live')switchBoard(true);
    }catch{E("Unable to read demo data. Check browser storage. Your saved data has not been replaced.")}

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
  const authLost=React.useEffectEvent(requireMobile)
  const leaveDrive=React.useEffectEvent(exitDrive)
  const endSession=React.useEffectEvent(()=>setOnline(false))
  useEffect(()=>{
    if(modal||busy||!me)return
    let disposed=false,reading=false,retryTimer,attempt=0,offlineTimer
    let networkPaused=false,generation=0,resumeBy=0
    function endOutage(){
      if(disposed||!networkPaused)return
      dispatchSignal("stopped")
      endSession()
      E("Connection lost. Go online again when connected.")
    }
    function disconnect(){
      if(!online||networkPaused)return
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
      if(!networkPaused||document.hidden||!navigator.onLine)return
      clearTimeout(offlineTimer)
      if(Date.now()>=resumeBy)return endOutage()
      networkPaused=false
      setChecking("retry")
      refresh()
    }
    const ctrl=new AbortController()
    async function refresh(){
      if(document.hidden||lock.current||disposed||reading||retryTimer||networkPaused)return
      const session=generation
      let failure=0
      reading=true
      try{
        let d
        if(live){
          const res=await channel.current('/api/board',{method:'POST',headers:{'Content-Type':'application/json','x-wayfolk':'1'},body:'{"op":"read"}',signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(12000)])})
          if(disposed||session!==generation)return
          if(res.status===401||res.status===403){
            if(online)dispatchSignal("access_lost")
            return authLost()
          }
          failure=res.ok?400:res.status
          if(!res.ok)throw Error()
          d=await res.json()
        }else d=view(demo(),id,id==='0',demoReviewer(id))
        if(disposed||lock.current||session!==generation)return
        const next=groups(d.me).findIndex(g=>g.gid===member?.gid)
        if(next<0){leaveDrive();G(0);setGroupId(groups(d.me)[0]?.gid??"discover");N("Membership changed. Check your community.");setSearch(false);A(0);if(!groups(d.me).length)showDir(true)}else G(next)
        D(d)
        if(online){
          if(attempt||generation)dispatchSignal("recovered")
          setChecking(false)
        }
      }catch{
        if(!disposed&&session===generation){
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
    if(online&&firstRead.current){firstRead.current=false;refresh()}
    const interval=setInterval(refresh,online?10000:30000)
    window.addEventListener('focus',refresh)
    window.addEventListener('storage',refresh)
    return ()=>{
      disposed=true
      clearTimeout(offlineTimer)
      clearTimeout(retryTimer)
      clearTimeout(expiry)
      ctrl.abort()
      clearInterval(interval)
      window.removeEventListener("offline",disconnect)
      window.removeEventListener("online",reconnect)
      window.removeEventListener("focus",refresh)
      window.removeEventListener("storage",refresh)
    }
  },[live,id,modal,busy,member?.gid,me,rides,online])
  function post(k){exitDrive();K(k);open('post')}
 function submit(e){
   e.preventDefault()
   act({name:new FormData(e.target).get('name'),op:'profile',adult:true},'Profile saved')
 }
 const outcome=mine?{rides:rides.filter(r=>r.mine||r.joined),choices:[]}:search?
    discover(rides,member,{tab,limit,vehicle,directOnly,maxDetourMinutes,near,search,from,to,when,exactFrom,exactTo,memberships:list,groupId}):{rides:eligible,choices:[]}
 const {choices,side}=outcome
 const active=choices.length?[]:outcome.rides
 const calendarDay=when?new Date(when+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Choose date'
    const rel = (p,member) =>
    level(p, member) === 0
      ? "Same " + (p.type || "workplace").toLowerCase()
      : level(p, member) === 1
        ? "Same location"
        : Number.isFinite(distance(p, member))
          ? distance(p, member) + " km away"
          : "Shared parent";
  function details(r) {
    R(r);
    open("ride");
  }
  const picked=list.find(g=>g.gid===groupId)
  const across=groupId!=='range'&&groupId!=='discover'
  const context=groupId==='discover'&&limit?'My groups + near '+member?.co:groupId==='range'&&limit?'Around '+member?.co:groupId==='range'?member?.co:picked?.co||'My groups only'
  const dirty=directOnly||maxDetourMinutes!=null||vehicle!=='Any vehicle'||(!across&&limit!==0)
  function resetSearch(){gps.clear();setSearch(false);setFilterOpen(false)}
  function selectScope(v){
    if(v==='directory'){showDir(true);return}
    const index=list.findIndex(g=>g.gid===v)
    if(index>=0){G(index);A(0)}
    if((v==='range'||v==='discover')&&!limit)A(nearLimit)
    setGroupId(v)
  }
  const saveActions={
    suggestions,saved:me?.savedPlaces,
    onSave:label=>act({op:"savePlace",label},live?"Place saved to your profile":"Place saved in this demo profile"),
    onRemove:label=>act({op:"removePlace",label},"Saved place removed")
  }
  const recovery=live&&pending.length>0?<section className="booking-check" aria-label="Interrupted booking">
    <b>Booking update interrupted</b>
    <p>Check the latest update before retrying. This reads your current account without resending anything.</p>
    <button type="button" className="outline" disabled={busy} onClick={()=>act({op:"read",checkBooking:pending.at(-1)})}>Check booking status</button>
    <button type="button" disabled={busy} onClick={()=>{dismissBooking(pending.at(-1));setPending(pendingBookings());setNotice("")}}>Dismiss reminder</button>
  </section>:null
  if(modal==='post')return <RideEditor {...{recovery,kind,from,to,when,list,data,live,busy,error,act,suggestions,initialGroup:groupId==='range'?member?.gid:picked?.gid}} close={()=>open('')}/>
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
          <nav>
            {["Explore", "My rides"].map((x, i) => (
              <button
                key={x} aria-current={!drive && !directory && mine===!!i?"page":undefined}
                className={!drive && !directory && mine === !!i ? "on" : ""}
                onClick={() => {
                  exitDrive();window.scrollTo(0,0);if (member) {
                    showDir(false);
                    M(!!i);
                    if(!i){gps.clear();setSearch(false);}
                  } else showDir(true);
                }}
              >
                {i?<CarFront size={19}/>:<Compass size={19}/>}{x}{i===1&&me?.activity?.length>0?" ("+me.activity.length+")":""}
              </button>
            ))}
            {member&&<button aria-current={drive?"page":undefined} className={drive?"on":""} onClick={()=>{
              gps.clear();M(false);showDir(false);setDrive(true);window.scrollTo(0,0)
            }}><Route size={19}/>Drive</button>}
            <button
              aria-current={directory?"page":undefined} className={directory ? "on" : ""}
              onClick={() => {exitDrive();window.scrollTo(0,0);showDir(true)}}
            >
              <Users size={19}/>Directory
            </button>
            {member&&<button className="post-mobile" onClick={()=>open('compose')}><CirclePlus size={20}/>Post ride</button>}
          </nav>
          <button className="demo" onClick={() => open("board")}>
            {live ? "Community board" : "Demo board"} <ChevronDown size={15} />
          </button>
          <button
            className="avatar"
            aria-label="My profile"
            onClick={() => profile(me)}
          >
            {me ? initials(me) : "+"}
          </button>
        </div>
      </header>
      <main className="wrap" inert={!!modal}>
        <datalist id="stops">{opts(suggestions)}</datalist>
        <datalist id="areas">
          {opts([...hubs, "Brookefield, Bengaluru", "Whitefield, Bengaluru"])}
        </datalist>
        {(mine||directory||!member)&&me&&<Reports {...{data,act,busy}}/>}
        {!modal&&notice&&<div role="status" className="booking-check">{notice}<button onClick={()=>setNotice("")}>Dismiss</button></div>}
        {!modal&&recovery}
        {!modal&&busy&&<div className="sync-state" role="status">Updating rides…</div>}
        {!modal && error && <div role="alert" className="retry-box">{error} <button disabled={busy} onClick={()=>act({op:"read"})}>Refresh board</button></div>}
        {drive&&member&&!directory?<Driver key={String(live)+id+member.gid}
          {...{live,member,list,rides,groupId,limit,context,details,online,setOnline,from,to}}
          refreshing={checking} problem={error} leave={exitDrive}/> : directory || !member ? (
          <>
            {me && (
              <Directory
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
                <section className="journey" lang={language}>
                  <h1>{tr("Where to?")}</h1>
                  <p>{tr("Find a ride with your community.")}</p>
                </section>
                <form className="search" role="search" onSubmit={e=>{
                  e.preventDefault()
                  setGroupId(searchScope(groupId,member,limit))
                  setSearch(true);act({op:"read"})
                  if(window.matchMedia('(max-width:760px)').matches){
                    document.activeElement?.blur()
                    requestAnimationFrame(()=>resultsRef.current?.scrollIntoView({block:'start'}))
                  }
                }}>
                  <div className="loc">
                    <i />
                    <label>
                      <span lang={language}>{tr("From")}</span>
                      <StopInput {...saveActions}
                        ref={pickupRef}
                        maxLength={50}
                        placeholder={near?"Near me":"Pickup location"} value={near?"":from}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>{gps.clear();F(e.target.value);setExactFrom(false)}}
                      />
                    </label>
                  </div>
                  <button type="button"
                    disabled={!!near} aria-label="Swap stops"
                    className="swap"
                    onClick={() => {
                      F(to);setExactFrom(exactTo);setExactTo(exactFrom);
                      O(from);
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
                        placeholder="Destination" value={to}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>{O(e.target.value);setExactTo(false)}}
                      />
                    </label>
                  </div>
                  <label className="when">
                    <CalendarDays size={21}/>
                    <span>Departure{(when===day()||when===day(1))?(" · "+calendarDay.slice(0,-5)):""}<b>{date(when)} <ChevronDown size={15}/></b></span>
                    <input required ref={dateRef} aria-label="Departure date" type="date" min={day()} value={when}
                      onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}}
                      onChange={e=>W(e.target.value||day())}/>
                  </label>
                  <button className="primary" lang={language} disabled={busy}><Search size={20}/>{tr(tab==="offer"?"Find rides":"Search")}</button>
                </form>
                {!!me.savedPlaces?.length&&<details className="saved-stops">
                  <summary>Saved places ({me.savedPlaces.length})</summary>
                  <p>{live?"Only your profile sees this list.":"Demo places stay in this browser."} Choosing a place fills a search field. Only post public stops.</p>
                  {me.savedPlaces.map(label=><div key={label}><b>{label}</b>
                    <button onClick={()=>{gps.clear();F(label);setExactFrom(false)}}>From</button>
                    <button onClick={()=>{O(label);setExactTo(false)}}>To</button>
                    <button disabled={busy} aria-label={"Remove "+label} onClick={()=>saveActions.onRemove(label)}>Remove</button>
                  </div>)}
                </details>}
                {tab==="offer"&&<section className="pickup-finder" aria-label="Nearby pickups">
                  <button type="button" onClick={near?gps.clear:gps.locate}>
                    <MapPin size={16}/>{near?"Clear nearby pickup":live?tr("Use my location"):"Try demo location"}
                  </button>
                  {gps.message&&gps.message!=="Checking location…"&&<button type="button" lang={language} onClick={()=>{gps.clear();pickupRef.current?.focus()}}>{tr("Type a pickup")}</button>}
                  <select aria-label="Pickup radius" value={gps.radius} onChange={e=>gps.setRadius(Number(e.target.value))}>
                    <option value="500">500 m</option><option value="1000">1 km</option>
                    <option value="2000">2 km</option><option value="5000">5 km</option>
                  </select>
                  <small role="status">{gps.message || (near?"Approximate straight-line distance to pinned stops only.":live?"One-time lookup on this device. Clears in five minutes.":"Simulated pins. No device location needed.")}</small>
                </section>}
                <div className="ride-tools" ref={resultsRef}>
                  <div lang={language} className="switcher" role="group" aria-label="Ride type">
                    <button aria-pressed={tab==="offer"} onClick={()=>T("offer")}>{tr("Available rides")}</button>
                    <button aria-pressed={tab==="request"} onClick={()=>T("request")}>{tr("Ride requests")}</button>
                  </div>
                  <div lang={language} className="actions">
                    <button className="outline" onClick={()=>post("request")}><MessageSquarePlus size={18}/>{tr("Request a ride")}</button>
                    <button className="primary" onClick={()=>post("offer")}><Plus size={19}/>{tr("Offer a ride")}</button>
                  </div>
                </div>
                <div className="result-tools">
                  <div className="group-picker">
                    <Users size={19}/><b>{context}</b><ChevronDown size={16}/>
                    <select aria-label={search?'Search communities':'Browse community'} value={groupId} onChange={e=>selectScope(e.target.value)}>
                      <option value="discover">My groups + near {member.co}</option>
                      <option value="">My groups only</option>
                      {list.map(g=><option key={g.gid} value={g.gid}>{g.co} · {g.area}</option>)}
                      <option value="range">Around {member.co}</option>
                      <option value="directory">Find a community…</option>
                    </select>
                  </div>
                  <small role="status">{choices.length?"Choose a stop":<>{active.length} {search?(active.length===1?"match":"matches"):"upcoming · All dates"}</>}</small>
                {!filterOpen&&dirty&&<div className="applied">
                  {directOnly&&<button onClick={()=>setFullRoute(false)}>Full route<X size={14}/></button>}
                  {maxDetourMinutes!=null&&<button onClick={()=>setExtra("")}>≤ {extra} extra min<X size={14}/></button>}
                  {!across&&limit!==0&&<button aria-label={"Remove "+scope[limit]+" filter"} onClick={()=>{A(0);setGroupId(groupId==="discover"?"":member.gid)}}>{scope[limit]}<X size={14}/></button>}
                  {vehicle!=='Any vehicle'&&<button aria-label={"Remove "+vehicle+" filter"} onClick={()=>V("Any vehicle")}>{vehicle}<X size={14}/></button>}
                </div>}
                  <div className="refine">
                    {search?<button className="reset" onClick={resetSearch}>Clear search</button>:<button aria-label="Refresh rides" onClick={()=>act({op:'read'},'Rides refreshed')}><RefreshCw size={17}/></button>}
                    <button aria-expanded={filterOpen} aria-controls="options" className="filter-toggle" onClick={()=>setFilterOpen(!filterOpen)}>
                      <SlidersHorizontal size={17}/>Filters
                    </button>
                  </div>
                </div>
                {filterOpen&&<div className="options" id="options">
                  {across?<button onClick={()=>{setGroupId("range");A(member.lat!=null||member.demo&&hubs.includes(member.area)?3:1)}}>Search around {member.co}</button>:
                    <label>Community range<select value={scope[limit]} onChange={e=>{const n=scope.indexOf(e.target.value);A(n);if(!n)setGroupId(groupId==='discover'?'':member.gid)}}>{opts(ranges)}</select></label>}
                  <label>Vehicle<select value={vehicle} onChange={e=>V(e.target.value)}>{opts(["Any vehicle","Car","Bike"])}</select></label>
                  {tab==="offer"&&<>
                    <label>Pickup and drop<select value={fullRoute?"full":"any"} onChange={e=>setFullRoute(e.target.value==="full")}>
                      <option value="any">Include intermediate stops</option><option value="full">Full route only</option>
                    </select></label>
                    <label>Max extra minutes<select value={extra} onChange={e=>setExtra(e.target.value)}>
                      <option value="">Any or unknown</option>
                      {[0,5,10,15,30].map(x=><option value={x} key={x}>{x===0?"No detour":x+" minutes"}</option>)}
                    </select></label>
                  </>}
                  <button onClick={()=>{setFullRoute(false);setExtra("");V("Any vehicle");A(0);if(!across)setGroupId(groupId==="discover"?"":member.gid)}}>Reset</button>
                  <button className="primary" onClick={()=>setFilterOpen(false)}>Done</button>
                </div>}
              </>
            ) : (
              <div className="row title">
                <h1>My rides</h1>
                <button
                  className="outline"
                  onClick={() => act({ op: "read" }, "Up to date")}
                >
                  <RefreshCw size={16} />
                  Refresh
                </button>
              </div>
            )}
            {mine&&me.activity?.length>0&&<section className="activity" aria-label="Ride updates">
              <div className="row"><b>Ride updates</b><button onClick={()=>act({op:"clearActivity",ids:me.activity.map(x=>x.id)})}>Dismiss updates</button></div>
              {me.activity.slice(0,3).map(x=><div key={x.id}><p>{x.message}</p><small>{x.route} · {date(x.date)} · {time(x.time)} IST</small></div>)}
              {me.activity.length>3&&<details><summary>Older updates</summary>{me.activity.slice(3).map(x=><p key={x.id}>{x.message} · {x.route} · {date(x.date)} · {time(x.time)}</p>)}</details>}
            </section>}
            {!mine&&search&&<p className="route-summary">{near?'Nearby pickup':from||'Any pickup'} → {to||'Any drop-off'} · {calendarDay} · {vehicle}</p>}
            {choices.length>0&&<section className="stop-choice" aria-live="polite">
              <h2>Which {side==='pickup'?'pickup':'drop-off'} did you mean?</h2>
              {choices.map(label=>{
                const ride=outcome.rides.find(r=>r[side]===label)
                return <button key={label} onClick={()=>{if(side==='pickup'){F(label);setExactFrom(true)}else{O(label);setExactTo(true)}}}>
                  <b>{label}</b>{ride&&<small>{[ride.p.co,ride.p.area,side==='pickup'&&ride.start===label&&ride.point].filter(Boolean).join(' · ')}</small>}
                </button>
              })}
            </section>}
            <span className="sr-journey" role="status">{busy?"":choices.length?choices.length+" stops to choose from":active.length+" rides shown"}</span>
            <section className="grid rides"  aria-label={mine?"My rides":tab==="offer"?"Available rides":"Ride requests"}>
              {active.map((r,i)=>{
                const status=mine?(r.past?(r.status==="Expired"?"Expired":"Departed"):r.status||"Open"):r.mine?(r.kind==="offer"?"Your offer":"Your request"):rel(r.p,r.viaGroup)
                return <button className="trip" key={r.id} onClick={()=>details(r)}>
                  <div className="trip-time"><b>{time(r.time)}</b><span>{date(r.date)} · {r.durationMinutes} min</span><b>{r.cost?"₹"+r.cost:"Free"}</b></div>
                  {r.pickupMetres!=null&&<small className="stop-note">About {Math.round(r.pickupMetres/100)*100 || "<100"} m to pickup</small>}
                  <StopNote ride={r}/>
                  <div className="path">
                    <div>{r.from||r.pickup||r.start}</div>
                    <div>{r.to||r.drop||r.end}</div>
                  </div>
                  {!mine&&key(r.drop)!==key(r.end)&&<small className="onway">Continues to {r.end}</small>}
                  <div className="person">
                    <span className={"avatar a"+(i%4)}>{initials(r.p)}</span>
                    <div><b>{r.p.name}</b><small>{r.p.co} · {r.vehicle}</small></div>
                    <span className="relation">{mine?(r.mine?(r.kind==="offer"?"Offer":"Request"):"Response")+" · ":""}{status}</span>
                  </div>
                </button>
              })}
            </section>
            {!active.length && !choices.length && (
              <section className="empty">
                <MapPinned />
                <h2>
                  {mine
                    ? "No rides yet"
                    : search && !near && from === to
                      ? "Choose two different stops"
                      : <span lang={language}>{tr("No matches yet")}</span>}
                </h2>
                <p>
                  {mine
                    ? "Your posts and responses will appear here."
                    : near ? "Try a larger radius or clear nearby pickup to include rides without pins." : search ? "Try another date, adjust your filters or post this trip." : "Try another vehicle filter or share a trip with the community."}
                </p>
                <div className="row">
                  {!mine&&search&&<button className="outline" onClick={()=>{dateRef.current?.focus();try{dateRef.current?.showPicker?.()}catch{}}}>Change date</button>}
                  {!mine&&groupId!=='discover'&&<button className="outline" onClick={()=>selectScope('discover')}>Include my groups + nearby</button>}
                  {!mine && !across &&
                    ranges.indexOf(scope[limit]) < ranges.length - 1 && (
                      <button
                        className="outline"
                        onClick={() =>
                          A(
                            scope.indexOf(
                              ranges[ranges.indexOf(scope[limit]) + 1],
                            ),
                          )
                        }
                      >
                        Expand to{" "}
                        {ranges[
                          ranges.indexOf(scope[limit]) + 1
                        ]?.toLowerCase()}
                      </button>
                    )}
                  <button
                    className="primary"
                    onClick={() =>
                      mine
                        ? M(false)
                        : post(tab === "offer" ? "request" : "offer")
                    }
                  >
                    {mine
                      ? "Explore rides"
                      : tab === "offer"
                        ? "Post request"
                        : "Offer ride"}
                  </button>
                </div>
              </section>
            )}
          </>
        )}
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
          <section ref={dialogRef} tabIndex={-1} className="dialog" role="dialog" aria-modal="true" aria-label={({ride:'Ride details',profile:'Your profile',board:'Choose a board',mobile:'Mobile verification',compose:'Post a ride'})[modal]}
          onKeyDown={e=>{
            if(e.key!=='Tab')return
            const els=e.currentTarget.querySelectorAll('input:not(:disabled),select:not(:disabled),button:not(:disabled),summary')
            const first=els[0],last=els[els.length-1]
            if(e.shiftKey&&(document.activeElement===first||document.activeElement===e.currentTarget)){e.preventDefault();last?.focus()}
            else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
          }}>
            <button
              className="close"
              aria-label="Close" disabled={busy}
              onClick={() => (me ? open("") : switchBoard(false))}
            >
              <X />
            </button>
            {modal==='compose'&&<>
              <h2>Post a ride</h2>
              <button className="choice" onClick={()=>post("offer")}><CarFront/><span>{tr("Offer a ride")}<small>Share a spare seat on your route.</small></span></button>
              <button className="choice" onClick={()=>post("request")}><MessageSquarePlus/><span>{tr("Request a ride")}<small>Let your community know where you’re going.</small></span></button>
            </>}
            {modal==="mobile"&&recheck&&<>
              <h2>Sign-in needs attention</h2>
              <p role="alert">Your session changed. Check your account and verify your mobile before continuing. Check My rides before repeating an update.</p>
              <button className="primary" onClick={()=>setRecheck(false)}>Check account</button>
            </>}
            {modal==="mobile"&&!recheck&&<Mobile language={language} busy={busy} enter={()=>act({op:"read"},"",true,"0",true)}/>}
            {modal === "board" && (
              <>
                <h2>Choose a board</h2>
                <label>Language<select value={language} onChange={e=>{
                  setLanguage(e.target.value)
                  try{localStorage.setItem("wayfolk-language",e.target.value)}catch{}
                }}>
                  <option value="en">English</option><option value="ta">தமிழ்</option><option value="kn">ಕನ್ನಡ</option>
                </select></label>
                <small>Search and key actions are translated. Some steps remain in English.</small>
                <p>
                  Demo trips stay in this browser. Switch members to review and
                  accept a response. Demo members 1, 6 and 7 can review reports on rides they are independent of.
                </p>
                <label>Demo member<select value={live?'':id} onChange={e=>switchBoard(false,e.target.value)}>
                 {live&&<option disabled value="">Select a demo profile</option>}
                 {Object.entries(demo().users).map(([uid,p])=><option key={uid} value={uid}>{p.name} · Demo {Number(uid)+1}</option>)}
                </select></label>
                <button className="outline" onClick={() => switchBoard(false)}>
                  Open demo as {demo().users[0].name}
                </button>
                <p>
                  Sign in and verify your mobile number. Then create your profile and join a group to offer a seat or request a ride.
                </p>
                <button className="primary" onClick={() => switchBoard(true)}>
                  Open community board
                </button>
              </>
            )}
            {modal === "profile" && (
              <form onSubmit={submit}>
                <h2>Your profile</h2>
                <p>
                  Choose a name other riders can recognise. Next, find your group in the directory and request membership. You can offer or request rides once approved.
                </p>
                <label>
                  Display name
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
                <button className="primary">Save profile</button>
              </form>
            )}
            {modal === "ride" && selected && (
              <Ride {...{data,live,busy}} r={selected} act={act} from={selected.pickup||selected.start} to={selected.drop||selected.end} />
            )}
            {modal==="ride"&&recovery}
            {error && <p role="alert">{error}</p>}
            {busy && <small role="status">Updating…</small>}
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
  if(!r.via) return null
  const pickup=r.from||r.pickup||r.start
  const estimate=stopTime(r,pickup)
  return <small className="stop-note">
    {pickup!==r.start && (estimate ? "Est. pickup at "+pickup+" · "+estimate+" · " : "Confirm pickup time with the driver · ")}
    {r.detourMinutes==null?"Detour unknown":r.detourMinutes===0?"No detour":r.detourMinutes+" extra min included"}
  </small>
}
function Ride({ r, act, from, to, data, live, busy }) {
  const [cancel, C] = useState(false);
  const [elapsed, setElapsed] = useState(false)
  useEffect(() => {
    if (r.past) return
    const deadline = r.pendingUntil ?? departure(r)
    function checkTime() {
      if (Date.now() >= deadline) setElapsed(true)
    }
    const timer = setInterval(checkTime, 1000)
    checkTime()
    return () => clearInterval(timer)
  }, [r])
  if (!r.past && (elapsed || holdExpired(r))) return <>
    <h2>{r.status==="Pending" ? "Approval window ended" : "Departure time reached"}</h2>
    <p>Refresh to see the latest booking status.</p>
    <button className="primary" onClick={()=>act({op:"read"})}>Refresh board</button>
  </>
  function run(op) {
    act(
      { op, id: r.id, from, to, revision:r.revision },
      op === "join" ? "Response sent for approval" : "Ride updated",
    );
  }
  return (
    <>
      <h2>{r.kind === "offer" ? "Ride offer" : "Ride request"}</h2>
      <div className="person"><span className="avatar">{initials(r.p)}</span><div><b>{r.p.name}</b><small>{r.p.co} · {r.vehicle}</small></div><span className="relation">Approved member</span></div>
      <StopNote ride={r}/>
                  <div className="path">
        <div>{r.start}</div>
        {r.via && <div>{r.via} <small>{stopTime(r,r.via)}</small></div>}
        {r.via2 && <div>{r.via2} <small>{stopTime(r,r.via2)}</small></div>}
        <div>{r.end}</div>
      </div>
      <StopMap ride={r}/>
      <JourneySummary ride={r} from={r.from||from} to={r.to||to}/>
      {r.kind==="offer" && <RoadEstimate ride={r} live={live}/>}
      <dl className="facts">
        <div><dt>Meet at origin</dt><dd>{r.point}</dd></div>
        <div><dt>Visible to</dt><dd>{scope[r.limit]}</dd></div>
      </dl>
      {r.status==="Pending" && <p role="status">Awaiting approval until {new Date(r.pendingUntil).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})} IST. The seat reopens if approval expires before departure.</p>}
      {r.peer && (
        <p>
          <b>
            {r.past && r.status==="Pending"?"Expired":r.status} · {r.peer.name}
          </b>
          <br />
          {r.peer.co} · {area(r.peer)}
          <br />
          {r.from} to {r.to}
        </p>
      )}
      {r.past?<p>Departure time has passed. This record is read-only.</p>:<>
      {!r.mine && !r.joined && (
        <>
          <div className="journey-check">
            <b>{r.kind==="offer"?"Your pickup":"Passenger pickup"}</b>
            <div>{from} → {to}</div>
            <small>{from===r.start?r.point:"Intermediate stop · Confirm the meeting point before travel."} · {stopTime(r,from)||"Time to be confirmed"}</small>
          </div>
          <small>{r.p.name} will see your name and {r.viaGroup?.co} membership. The seat is held for up to {HOLD_MINUTES} minutes or until departure. Approval closes overlapping posts and responses for both people.</small>
          <button className="primary" onClick={() => run("join")}>
            {r.kind === "offer" ? "Request seat" : "Offer a lift"}
          </button>
        </>
      )}
      {r.mine && r.status === "Pending" && <small>Confirming closes overlapping posts and responses for both people.</small>}
      {r.mine && r.status === "Pending" && (
        <button title="Confirm this trip for both people" className="primary" onClick={() => run("approve")}>
          Accept response
        </button>
      )}
      {(r.joined || (r.mine && r.status === "Pending")) && (
        <button className="outline" onClick={() => run("leave")}>
          {r.joined ? "Withdraw from ride" : "Decline response"}
        </button>
      )}
      {r.mine && (
        <button
          className="outline danger"
          onClick={() => (cancel ? run("cancel") : C(true))}
        >
          {cancel ? "Confirm cancellation" : "Cancel post"}
        </button>
      )}
      </>}
      <ReportRide ride={r} {...{data,act,live,busy}}/>
    </>
  );
}
