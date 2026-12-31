"use client"
import {useState,useEffect} from "react"
export default function QA(){
 const [data,set]=useState(null),[busy,wait]=useState(false),[error,warn]=useState("")
 async function refresh(){
   const r=await fetch("/api/check",{cache:"no-store"})
   if(!r.ok)throw Error("Could not read the test database.")
   const d=await r.json();set(d);return d
 }
 useEffect(()=>{refresh().catch(e=>warn(e.message))},[])
 async function run(){
   wait(true);warn("")
   try{
    let d=await refresh()
    for(let i=d.results.length;i<d.labels.length;i++){
      const r=await fetch("/api/check?step="+i,{method:"POST",headers:{"X-QA":"1"}})
      const v=await r.json()
      if(!r.ok)throw Error("Check "+(i+1)+" stopped ("+(v.reason||"unavailable")+"). Refresh results before retrying.")
      set(v)
    }
   }catch(e){warn(e.message)}finally{wait(false)}
 }
 const n=data?.results.length||0,complete=n===7
 return <main><header><b><span>W</span> Wayfolk</b><small>Private · Dev QA</small></header>
 <h1>Ride reliability</h1><p>Isolated test accounts and simulated alerts. No messages go to real devices.</p>
 <section><div className="bar"><strong aria-live="polite">{n} of 7 passed</strong>
 <button disabled={!data||busy} onClick={complete?()=>refresh().catch(e=>warn(e.message)):run}>{busy?"Checking…":complete?"Refresh results":n?"Continue checks":"Run checks"}</button></div>
 <progress max={7} value={n}/>
 {error&&<p role="alert">{error}</p>}
 {data?.labels.map((label,i)=><div className="line" key={label}><strong><i className={i<n?"ok":""}>{i<n?"✓":i+1}</i>{label}</strong><small>{data.results[i]?.summary||(busy&&i===n?"Running…":"Pending")}</small></div>)}
 </section>
 {complete&&<Load/>}
 <footer><strong>Scheduled cleanup</strong><p>{data?.tick?"Last recorded run · "+new Date(data.tick).toLocaleString():data?"No scheduled run recorded.":"Checking…"}</p></footer></main>
}

function Load(){
 const [running,setRunning]=useState(false),[message,show]=useState("13 rounds · 4 simultaneous searches every 10 seconds")
 async function start(){
   setRunning(true)
   const times=[],start=performance.now()
   try{
     for(let wave=0;wave<13;wave++){
       if(wave)await new Promise(resolve=>setTimeout(resolve,10000))
       const round=await Promise.all([0,1,2,3].map(async slot=>{
         const at=performance.now()
         const res=await fetch("/api/check?slot="+slot,{method:"POST",headers:{"X-QA":"1"},signal:AbortSignal.timeout(9000)})
         if(!res.ok||!(await res.json()).ok)throw Error()
         return Math.round(performance.now()-at)
       }))
       times.push(...round)
       const sorted=[...times].sort((a,b)=>a-b)
       const p95=sorted[Math.ceil(sorted.length*.95)-1]
       show(times.length+" of 52 passed · "+Math.round((performance.now()-start)/1000)+" s elapsed · P95 "+p95+" ms")
     }
   }catch{show("Stopped after "+times.length+" successful searches in complete rounds. Check the connection, fixture date and quota.")}
   finally{setRunning(false)}
 }
 return <section style={{marginTop:18}}><div className="bar"><strong>Hosted search test</strong>
 <button disabled={running} onClick={start}>{running?"Testing…":"Start 2 min test"}</button></div>
 <p role="status">{message}</p></section>
}
