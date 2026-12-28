"use client"
import React,{useState,useEffect} from "react"

const money=n=>"₹"+(n/100).toLocaleString("en-IN")
const labels={proposed:"Confirm the shared amount",checking:"Checking checkout status",
  ready:"Awaiting test payment",paid:"Test receipt",refunding:"Refund under review",
  refunded:"Test refund receipt",expired:"Checkout expired",cancelled:"Checkout cancelled"}

export function Settlement({id,request}){
  const [row,setRow]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  async function run(op,signal){
    setBusy(true)
    setError(false)
    try{
      const response=await request("/api/board",{method:"POST",signal,
        headers:{"content-type":"application/json","x-wayfolk":"1","x-wayfolk-test-settlement":"1"},
        body:JSON.stringify({id,op,amount:row?.amount})})
      if(!response.ok)throw Error()
      const result=await response.json()
      if(!signal?.aborted)setRow(result)
    }catch{
      if(!signal?.aborted){setRow(null);setError(true)}
    }finally{if(!signal?.aborted)setBusy(false)}
  }
  useEffect(()=>{
    const control=new AbortController()
    run("status",control.signal)
    return ()=>control.abort()
  },[id,request])
  if(error)return <p role="alert">Could not confirm test status. Check before retrying.
    <button type="button" onClick={()=>run("status")}>Check status</button></p>
  if(!row||row.disabled||row.state==="free")return null
  const button=(op,text)=><button type="button" className="outline" disabled={busy}
    onClick={()=>run(op)}>{text}</button>
  return <section aria-label="Test settlement" aria-busy={busy}>
    <b>Sandbox only · No money moves</b>
    <p role="status">{labels[row.state]} · {money(row.amount)}</p>
    {row.state==="proposed"&&(!row.agreed?button("agree","Agree to "+money(row.amount)+" in sandbox"):
      !row.both?<small>Waiting for the other member to agree.</small>:
      row.driver?<small>Waiting for passenger checkout.</small>:button("create","Create test checkout"))}
    {row.checkout&&!busy&&<a href={row.checkout} target="_blank" rel="noopener noreferrer">Open Razorpay test checkout</a>}
    {["paid","refunding","refunded"].includes(row.state)&&<>
      <p>Passenger debit {money(row.debit)} · Driver earnings {money(row.earnings)} · Held {money(row.held)}</p>
      <small style={{overflowWrap:"anywhere"}}>Test reference {row.ref} · {new Date(row.updated).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>
      {row.driver&&row.state==="paid"&&<button type="button" className="outline" disabled={busy}
        onClick={()=>{if(window.confirm("Reverse the entire test contribution?"))run("refund")}}>Refund test payment</button>}
    </>}
    {button(row.state==="proposed"?"status":"refresh","Refresh test status")}
  </section>
}
