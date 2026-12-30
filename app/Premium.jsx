"use client"
import React,{useEffect,useState} from "react"
import {Star,ArrowLeftRight,Download,Sun,Moon,SunMoon,ChevronDown} from "lucide-react"
import {mapsCall} from "./maps-client.js"
import {routine,statements,downloadStatement,routeLabel} from "./commute.js"
import {translate} from "./journey.js"

const defaults={theme:"System",save:false,suggest:true,touch:false}
export function usePreferences(){
  const [prefs,set]=useState(defaults)
  useEffect(()=>{
    try{
      const p=JSON.parse(localStorage.getItem("wf-display"))
      if(p&&["System","Light","Dark"].includes(p.theme))set({theme:p.theme,save:p.save===true,suggest:p.suggest!==false,touch:p.touch===true})
    }catch{}
  },[])
  useEffect(()=>{
    const media=window.matchMedia("(prefers-color-scheme: dark)")
    function apply(){
      document.documentElement.dataset.theme=prefs.theme==="Dark"||prefs.theme==="System"&&media.matches?"dark":"light"
      document.documentElement.dataset.saver=String(prefs.save)
    }
    apply()
    media.addEventListener("change",apply)
    return ()=>media.removeEventListener("change",apply)
  },[prefs])
  function update(patch){
    const next={...prefs,...patch}
    set(next)
    try{localStorage.setItem("wf-display",JSON.stringify(next))}catch{}
  }
  return [prefs,update]
}
export function pulse(enabled){
  if(enabled)try{navigator.vibrate?.(12)}catch{}
}

export function ThemePicker({prefs,update,language,compact=false}){
  const t=x=>translate(language,x)
  const Icon=prefs.theme==="Dark"?Moon:prefs.theme==="Light"?Sun:SunMoon
  return <label className={compact?"wf-theme-quick":"wf-theme-choice"}>
    {compact&&<Icon size={18} aria-hidden="true"/>}
    <span>{t("Theme")}</span>
    {compact&&<ChevronDown size={14} aria-hidden="true"/>}
    <select aria-label={t("Theme")} value={prefs.theme} onChange={e=>update({theme:e.target.value})}>
      {["System","Light","Dark"].map(x=><option key={x} value={x}>{t(x)}</option>)}
    </select>
  </label>
}

export function Preferences({prefs,update,language,request}){
  const t=x=>translate(language,x)
  const [feedback,show]=useState(false)
  return <>
    <details className="wf-extra">
      <summary>{t("Travel preferences")}</summary>
      {Object.entries({suggest:"Suggest repeat journeys",save:"Data saver · Fewer refreshes and optional maps",...("vibrate" in navigator?{touch:"Tap vibration"}:{})}).map(([k,v])=>
        <label key={k}><input type="checkbox" checked={prefs[k]} onChange={e=>{update({[k]:e.target.checked});pulse(k==="touch"&&e.target.checked)}}/>{t(v)}</label>)}
      <small>{t("On this device only")}</small>
    </details>
    {request&&<details className="wf-extra" onToggle={e=>show(e.currentTarget.open)}>
      <summary>{t("Rate Wayfolk")}</summary>
      {feedback&&<Feedback {...{request,t}}/>}
    </details>}
  </>
}

function Feedback({request,t}){
  const [score,rate]=useState(0),[topic,choose]=useState("search"),[notice,say]=useState(""),[pending,wait]=useState(true)
  useEffect(()=>{
    const ctrl=new AbortController()
    mapsCall(request,{op:"feedbackRead"},ctrl.signal).then(r=>{
      if(r.score){rate(r.score);choose(r.topic)}
    }).catch(()=>say("Could not load. Try again.")).finally(()=>wait(false))
    return ()=>ctrl.abort()
  },[request])
  async function change(clear){
    wait(true);say("")
    try{
      await mapsCall(request,clear?{op:"feedbackClear"}:{op:"feedbackSave",score,topic})
      if(clear){rate(0);choose("search")}
      say(clear?"Removed":"Feedback saved")
    }catch{say("Could not save. Try again.")}
    finally{wait(false)}
  }
  const topics={search:"Finding rides",booking:"Booking",pickup:"Pickup",reliability:"Reliability",other:"Other"}
  return <>
    <p>{t("Your latest score and topic stay linked to your account until removed.")}</p>
    <select aria-label={t("Topic")} disabled={pending} value={topic} onChange={e=>choose(e.target.value)}>
      {Object.entries(topics).map(([k,v])=><option value={k} key={k}>{t(v)}</option>)}
    </select>
    <div className="wf-actions">{[1,2,3,4,5].map(n=><button type="button" key={n} aria-label={n+" / 5"} disabled={pending} aria-pressed={score===n} onClick={()=>rate(n)}>{n}</button>)}</div>
    <div className="wf-actions">
      <button type="button" disabled={!score||pending} onClick={()=>change(false)}>{t("Save feedback")}</button>
      <button type="button" disabled={pending} onClick={()=>change(true)}>{t("Remove feedback")}</button>
    </div>
    <small role="status">{t(notice)}</small>
  </>
}

export function Favourites({query,points,request,rides,go,language,disabled,suggest}){
  const t=x=>translate(language,x),gid=query.gid
  const [routes,set]=useState([]),[label,name]=useState(""),[notice,say]=useState(""),[pending,wait]=useState(true)
  const [retry,again]=useState(0),[ready,loaded]=useState(false)
  useEffect(()=>{
    const ctrl=new AbortController()
    wait(true);loaded(false);say("");set([])
    mapsCall(request,{op:"favourites",gid},ctrl.signal).then(r=>{
      if(!Array.isArray(r.routes))throw Error()
      if(!ctrl.signal.aborted){set(r.routes);loaded(true)}
    }).catch(()=>{if(!ctrl.signal.aborted)say("Could not load. Try again.")})
      .finally(()=>{if(!ctrl.signal.aborted)wait(false)})
    return ()=>ctrl.abort()
  },[request,gid,retry])
  async function change(slot,remove){
    wait(true);say("")
    try{
      const r=await mapsCall(request,remove?{op:"favouriteRemove",slot,gid}:
        {op:"favouriteSave",slot,gid,label:label.trim()||suggested,from:query.from,to:query.to,pins:points})
      set(r.routes);name("");say(remove?"Removed":"Route saved")
    }catch{say("Could not save. Try again.")}
    finally{wait(false)}
  }
  const next=suggest&&routine(rides,gid)
  const suggested=routeLabel(query.from,query.to)
  const free=[0,1,2].find(i=>!routes.some(r=>r.slot===i))
  return <section className="wf-commutes">
    {next&&<button type="button" disabled={disabled} onClick={()=>go(next,false,next)}>
      <small>{t("From past trips")} · {next.date} · {next.time} IST</small>
      {next.start} → {next.end}
    </button>}
    {routes.map(r=><div className="wf-actions" key={r.slot}>
      <button type="button" disabled={disabled} onClick={()=>go(r)}><Star size={15}/> {r.label}<small>{r.start} → {r.end}</small></button>
      <button type="button" disabled={disabled} onClick={()=>go(r,true)}><ArrowLeftRight size={16}/> {t("Return")}<small>{r.end} → {r.start}</small></button>
    </div>)}
    <details className="wf-extra">
      <summary>{t("Favourite routes")} · {routes.length}/3</summary>
      <p>{t("Private to you in this community. Tap a route to search without booking.")}</p>
      {routes.map(r=><button type="button" key={r.slot} disabled={disabled||pending} onClick={()=>change(r.slot,true)}>{t("Remove")} · {r.label} · {r.start} → {r.end}</button>)}
      {ready&&free!==undefined&&<>
        <label>{t("Route name")}<input aria-label={t("Route name")} maxLength={24} value={label} placeholder={suggested||t("Choose both stops")} onChange={e=>name(e.target.value)}/></label>
        <p>{query.from||"…"} → {query.to||"…"}</p>
        <button type="button" disabled={disabled||pending||!query.from.trim()||!query.to.trim()||query.from.trim().toLowerCase()===query.to.trim().toLowerCase()} onClick={()=>change(free,false)}>{t("Save route")}</button>
      </>}
      {!ready&&!pending&&<button type="button" onClick={()=>again(retry+1)}>{t("Retry")}</button>}
      <small role="status">{t(pending?"Loading…":notice)}</small>
    </details>
  </section>
}

export function History({rides,language}){
  const t=x=>translate(language,x),rows=statements(rides)
  if(!rows.length)return null
  return <details className="wf-extra">
    <summary>{t("Monthly trip costs")}</summary>
    <p>{t("Available completed trips across your communities. Estimates only, no proof of payment.")}</p>
    {rows.map(row=><button key={row.month+row.role} type="button" onClick={()=>downloadStatement(row)}>
      <Download size={16}/> {row.month} · {t(row.role)} · {row.lines.length} {t("trips")}
      <small>{t("Listed shares")} ₹{row.shares} · {t("Budgets")} ₹{row.budgets}</small>
    </button>)}
  </details>
}
