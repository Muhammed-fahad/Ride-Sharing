"use client"
import React,{useState,useEffect,useRef} from "react"

const money=n=>"₹"+(n/100).toLocaleString("en-IN")
const labels={proposed:"Confirm the shared amount",checking:"Checking checkout status",
  ready:"Awaiting test payment",paid:"Test receipt",refunding:"Refund under review",
  refunded:"Test refund receipt",expired:"Checkout expired",cancelled:"Checkout cancelled"}

const stamp=ts=>new Date(ts).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST"
const guidance={
  checking:"Checking the existing checkout. Refresh its status before taking another action.",
  ready:"Refresh after checkout to confirm the result.",
  refunding:"The full amount is held while the test refund is checked.",
  refunded:"The full test contribution has been reversed.",
  expired:"This link has expired. Use contribution support for a review.",
  cancelled:"Checkout was cancelled. No test debit was recorded."
}
function download(row){
  const text=["Wayfolk · Sandbox only",labels[row.state],"No money moved. This is not a tax invoice.",
    "Test reference "+row.ref,"Updated "+stamp(row.updated),"Contribution "+money(row.amount),
    "Passenger debit "+money(row.debit),"Driver earnings "+money(row.earnings),"Held "+money(row.held),
    "Reversed "+money(row.state==="refunded"?row.amount:0),"",
    ...row.history.map(e=>stamp(e.updated)+" · "+labels[e.state])].join("\n")
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}))
  a.download="Wayfolk-test-"+row.ref.slice(0,8)+".txt"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}

export function Settlement({id,request}){
  const returning=useRef(false)
  const inFlight=useRef(null)
  const [row,setRow]=useState(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  async function run(op,signal){
    if(inFlight.current&&!signal)return
    const attempt=Symbol()
    inFlight.current=attempt
    setBusy(true)
    setError(false)
    try{
      const response=await request("/api/board",{method:"POST",signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000),
        headers:{"content-type":"application/json","x-wayfolk":"1","x-wayfolk-test-settlement":"1"},
        body:JSON.stringify({id,op,amount:row?.amount})})
      if(!response.ok)throw Error()
      const result=await response.json()
      if(!signal?.aborted&&inFlight.current===attempt)setRow(result)
    }catch{
      if(!signal?.aborted&&inFlight.current===attempt){
        if(["create","refund"].includes(op)){
          inFlight.current=null
          return run("recover")
        }
        setRow(null);setError(true)
      }
    }finally{
      if(inFlight.current===attempt){
        inFlight.current=null
        if(!signal?.aborted)setBusy(false)
      }
    }
  }
  useEffect(()=>{
    const control=new AbortController()
    run("recover",control.signal)
    return ()=>control.abort()
  },[id,request])
  useEffect(()=>{
    function resume(){
      if(!returning.current||document.hidden||busy||!row?.checkout)return
      returning.current=false
      run("refresh")
    }
    document.addEventListener("visibilitychange",resume)
    window.addEventListener("focus",resume)
    return ()=>{
      document.removeEventListener("visibilitychange",resume)
      window.removeEventListener("focus",resume)
    }
  },[busy,row,request,id])
  if(error)return <p role="alert">Test status unknown. Do not pay or request a refund again. Check the existing transaction or use contribution support.
    <button type="button" disabled={busy} onClick={()=>run("recover")}>Check status</button></p>
  if(!row)return <p role="status">Checking test settlement…</p>
  if(row.disabled)return <p>In-app payments are off for this account. Use contribution support if you need to check a past transaction.</p>
  if(row.state==="free")return null
  const button=(op,text)=><button type="button" className="outline" disabled={busy}
    onClick={()=>run(op)}>{text}</button>
  return <section className="wf-test-ledger" aria-label="Test settlement" aria-busy={busy}>
    <b>Sandbox only · No money moves</b>
    <p role="status">{labels[row.state]} · {money(row.amount)}</p>
    {guidance[row.state]&&<small>{guidance[row.state]}</small>}
    {row.history?.length>0&&<details><summary>Test payment history</summary>
      <ol>{row.history.map((event,i)=><li key={i}>{labels[event.state]}<small>{stamp(event.updated)}</small></li>)}</ol>
    </details>}
    {row.state==="proposed"&&(!row.agreed?button("agree","Agree to "+money(row.amount)+" in sandbox"):
      !row.both?<small>Waiting for the other member to agree.</small>:
      row.driver?<small>Waiting for passenger checkout.</small>:button("create","Create test checkout"))}
    {row.checkout&&!busy&&<a onClick={()=>{returning.current=true}} href={row.checkout} target="_blank" rel="noopener noreferrer">Open Razorpay test checkout</a>}
    {["paid","refunding","refunded"].includes(row.state)&&<>
      <p>Passenger debit {money(row.debit)} · Driver earnings {money(row.earnings)} · Held {money(row.held)}</p>
      <small style={{overflowWrap:"anywhere"}}>Test reference {row.ref} · {new Date(row.updated).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small>
      <button type="button" className="outline" disabled={busy} onClick={()=>download(row)}>Download test receipt</button>
      {row.driver&&row.state==="paid"&&<button type="button" className="outline" disabled={busy}
        onClick={()=>{if(window.confirm("Reverse the entire test contribution?"))run("refund")}}>Refund test payment</button>}
    </>}
    {["checking","refunding"].includes(row.state)&&<small>Keep this test reference for support · {row.ref}. Refreshing only checks the existing transaction.</small>}
    {button(row.state==="proposed"?"status":"refresh","Refresh test status")}
  </section>
}
