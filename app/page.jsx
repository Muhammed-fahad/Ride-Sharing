"use client"
import {soon, pickupWindowOpen} from "./schedule.js"
import {coarsePoint} from "./geo.js"
import {SafetyCenter, TripHelp, DeleteAccount} from "./Safety.jsx"
import {routeSuggestion} from "./stop-input.js"
import {pickupLandmarks} from "./landmarks.js"
import {OnlinePlaces, RouteGuide} from "./RouteGuide.jsx"
import {driveQuote} from "./contribution.js"
import StopInput from "./StopInput.jsx"
import {pendingBookings, dismissBooking} from "./recovery.js"
import {searchOutcome} from "./dispatch-health.js"
import Availability from "./Availability.jsx"
import {PushControl} from "./DeviceControls.jsx"
import TripAlerts, {useTabAlerts, usePostMatches, MatchAlerts} from "./TripAlerts.jsx"
import Driver from "./Driver.jsx"
import Mobile from "./Mobile.jsx"
import {translate} from "./journey.js"
import {PlaceSearch} from "./StreetMap.jsx"
import {progressOps} from "./trip-progress.js"
import {privateView as view, privateUpdate as update} from "./private-board.js"
import {Reports} from "./Reports.jsx"
import {ResumeTrip} from "./ResumeTrip.jsx"
import {boardSession} from "./board-session.js"
import {sendBoard} from "./board-client.js"
import {isDriver} from "./booking-status.js"
import {Favourites, History, Preferences, ThemePicker, usePreferences, pulse} from "./Premium.jsx"
import {SearchDraft} from "./SearchDraft.jsx"
import {ReplacementPreview, MyTrips} from "./Bookings.jsx"
import MatchCard from "./MatchCard.jsx"
import {adjacentWindows, comparePickup} from "./match-order.js"
import {discover} from "./feed.js"
import Directory from "./Directory.jsx"
import RideEditor from "./RideEditor.jsx"
import React, {useState, useEffect, useRef} from "react"
import {Bell, SlidersHorizontal, MessageSquarePlus, CarFront, Users, MapPin, Plus, Search, ArrowLeftRight, CalendarDays, X, ChevronDown, Route, MapPinned, RefreshCw} from "lucide-react"
import {departure, day, hubs, places, groups, current, key} from "./model.js"
import Ride from "./RideDetails.jsx"
import {LanguagePicker,MainNav} from "./AppNavigation.jsx"
import {demo,demoReviewer,start,end} from "./demo-board.js"
import {useTripSync} from "./useTripSync.js"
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
  const {syncState,setSyncState,refreshTrip,watching}=useTripSync({modal,selected,live,entry,requireMobile,exitDrive,setOnline,busy,me,E,online,setChecking,retrySearch,mine,lock,channel,activeQuery,id,rides,member,setReplacement,autoReplace,drive,directory,M,N,R,B,setNotice,language,G,setSearch,showDir,D,firstRead,prefs})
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
