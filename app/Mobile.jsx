"use client"
import React,{useEffect,useRef,useState} from "react"
import {indiaMobile,translate} from "./journey.js"
import {ShieldCheck} from "lucide-react"

export default function Mobile({language,enter,busy}) {
  const [stage,setStage]=useState("status")
  const [phone,setPhone]=useState("")
  const [code,setCode]=useState("")
  const [problem,setProblem]=useState("")
  const [pending,setPending]=useState("")
  const [seconds,setSeconds]=useState(0)
  const resendAt=useRef(0)
  const request=useRef(null), field=useRef(null)
  useEffect(()=>{
    run("status")
    return ()=>{request.current?.abort();request.current=null}
  },[])
  useEffect(()=>{if(!pending)field.current?.focus()},[stage,pending])
  useEffect(()=>{
    if(seconds<=0)return
    const tick=()=>setSeconds(Math.max(0,Math.ceil((resendAt.current-Date.now())/1000)))
    const timer=setTimeout(tick,1000)
    document.addEventListener("visibilitychange",tick)
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",tick)}
  },[seconds])
  async function run(op){
    if(request.current || busy)return
    const number=indiaMobile(phone)
    if(op!=="status"&&!number)return setProblem("Enter a 10-digit Indian mobile number starting with 6 to 9.")
    if(op==="verify"&&!/^\d{6}$/.test(code))return setProblem("Enter all six digits from your message.")
    const controller=new AbortController()
    request.current=controller
    setProblem("");setPending(op)
    const timer=setTimeout(()=>controller.abort(),12000)
    try{
      const res=await fetch("/api/mobile",{
        method:"POST",headers:{"Content-Type":"application/json","x-wayfolk":"1"},
        body:JSON.stringify({op,phone:op==="status"?undefined:number,code:op==="verify"?code:undefined}),
        signal:controller.signal
      })
      const data=await res.json()
      if(request.current!==controller)return
      if(!res.ok){if(op==="verify")setCode("");setProblem(data.error||"Try again in a moment.");return}
      if(op==="send"&&data.sent===true){
        resendAt.current=Date.now()+60000
        setSeconds(60);setCode("");setStage("verify")
      }else if(op!=="send"&&data.verified===true){
        setCode("");setPhone("");setStage("board");enter()
      }else if(op==="status"&&data.available===true)setStage("send")
      else setProblem("Phone verification is temporarily unavailable. Please try again later.")
    }catch{
      if(request.current===controller)setProblem("Couldn’t confirm verification. Check your connection and try again.")
    }finally{
      clearTimeout(timer)
      if(request.current===controller){request.current=null;setPending("")}
    }
  }
  const tr=label=>translate(language,label)
  const verify=stage==="verify"
  return <div className="mobile-check" lang={language} aria-busy={!!pending||busy}>
    <ShieldCheck aria-hidden="true" size={28}/>
    <h2>{tr(stage==="board"?"Mobile verified":verify?"Check your messages":"Verify your mobile")}</h2>
    {stage==="send"&&<details><summary>Lost your phone?</summary><p>Recover your linked number through your carrier. Use the same hosting account and number here, then open Your profile → Signed-in browsers → Sign out everywhere. Verify again on your replacement phone.</p></details>}
    {stage==="status"&&!pending&&<button className="outline" onClick={()=>run("status")}>{tr("Try again")}</button>}
    {stage==="board"&&!busy&&<button className="primary" onClick={enter}>{tr("Retry board")}</button>}
    {(stage==="send"||verify)&&<form onSubmit={e=>{e.preventDefault();run(stage)}}>
      {verify?<><p>{tr("Sent to {number}. Your code expires in five minutes. Never share it.").replace("{number}","+91 •••••• "+indiaMobile(phone).slice(-4))}</p>
        <label>{tr("Verification code")}<input readOnly={!!pending} aria-invalid={!!problem} aria-describedby={problem?"mobile-error":undefined} ref={field} autoComplete="one-time-code" inputMode="numeric" maxLength={6} value={code} onPaste={e=>{
          const digits=e.clipboardData.getData("text").trim().replace(/[ -]/g,"")
          e.preventDefault()
          if(/^\d{6}$/.test(digits)){setCode(digits);setProblem("")}
          else {setCode("");setProblem("Enter all six digits from your message.")}
        }} onChange={e=>{setCode(e.target.value.replace(/\D/g,""));setProblem("")}} /></label></>:
        <><p>{tr("We’ll send a one-time code by SMS. Your number stays private from other members.")}</p>
        <label>{tr("Mobile number")} <span>· India (+91)</span><input readOnly={!!pending} ref={field} autoComplete="tel-national" type="tel" maxLength={20} placeholder="10-digit number" value={phone} onChange={e=>setPhone(e.target.value)}/></label></>}
      <button className="primary" lang={language} disabled={!!pending}>{translate(language,verify?"Verify code":"Send code")}</button>
      {verify&&<div className="row">
        <button type="button" disabled={!!pending||seconds>0} onClick={()=>run("send")}>{seconds?tr("Resend in {seconds}s").replace("{seconds}",seconds):tr("Resend code")}</button>
        <button type="button" disabled={!!pending} onClick={()=>{setCode("");setProblem("");setStage("send")}}>{tr("Change number")}</button>
      </div>}
    </form>}
    {pending&&<p role="status">{tr({status:"Checking your account…",send:"Sending code…",verify:"Checking code…"}[pending])}</p>}
    {problem&&<p id="mobile-error" role="alert">{tr(problem)}</p>}
  </div>
}

export function BrowserAccess(){
  const [devices,setDevices]=useState([])
  const [pending,setPending]=useState(false)
  const [notice,setNotice]=useState("")
  async function run(op){
    if(pending)return
    if(op==="revokeAll"&&!window.confirm("Sign out of Wayfolk everywhere, including here? This stops device alerts and live location sharing. You’ll need a new SMS code."))return
    setPending(true)
    setNotice("")
    try{
      const res=await fetch("/api/mobile",{method:"POST",headers:{"Content-Type":"application/json","x-wayfolk":"1"},
        body:JSON.stringify({op}),signal:AbortSignal.timeout(12000)})
      const data=await res.json()
      if(!res.ok)throw Error()
      if(op==="revokeAll"&&data.verified===false)return window.location.reload()
      if(!Array.isArray(data.devices))throw Error()
      setDevices(data.devices)
    }catch{setNotice("Couldn’t confirm browser access. Refresh and check again.")}
    finally{setPending(false)}
  }
  return <details className="wf-extra" onToggle={e=>{if(e.currentTarget.open)run("devices")}}>
    <summary>Signed-in browsers</summary>
    <p>Each verification lasts 24 hours. Only your five most recent sessions stay active.</p>
    {devices.map(({current,expires},i)=><p key={i}>{current?"This browser":"Another session"} · Expires {new Date(expires).toLocaleString()}</p>)}
    <p>Lost a phone? Block its SIM with your carrier and secure your hosting account. Sign out here to end Wayfolk access on all browsers.</p>
    <button type="button" className="outline" disabled={pending} onClick={()=>run("revokeAll")}>Sign out everywhere</button>
    {pending&&<p role="status">Checking access…</p>}
    {notice&&<p role="alert">{notice}</p>}
  </details>
}
