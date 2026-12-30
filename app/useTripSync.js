"use client"
import {dispatchSignal, retryDelay} from "./dispatch-health.js"
import {translate} from "./journey.js"
import {privateView as view} from "./private-board.js"
import {nextTrip} from "./next-trip.js"
import {watchTrip} from "./trip-watch.js"
import {isDriver} from "./booking-status.js"
import React, {useState, useEffect, useRef} from "react"
import {departure, groups} from "./model.js"
import {demo,demoReviewer} from "./demo-board.js"
export function useTripSync({modal,selected,live,entry,requireMobile,exitDrive,setOnline,busy,me,E,online,setChecking,retrySearch,mine,lock,channel,activeQuery,id,rides,member,setReplacement,autoReplace,drive,directory,M,N,R,B,setNotice,language,G,setSearch,showDir,D,firstRead,prefs}){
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
  return {syncState,setSyncState,refreshTrip,watching}
}
