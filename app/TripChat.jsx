import {TripVoice} from "./TripVoice.jsx"
import {useState,useEffect,useRef} from "react"
import {mapsCall} from "./maps-client.js"
import {chatText} from "./chat-text.js"

export function TripChat({request,id,offline,driver}){
  const [open,setOpen]=useState(false)
  const [visible,setVisible]=useState(true)
  useEffect(()=>{
    const change=()=>setVisible(!document.hidden)
    change()
    document.addEventListener("visibilitychange",change)
    return ()=>document.removeEventListener("visibilitychange",change)
  },[])
  return <details className="wf-chat" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Trip chat</summary>
    {offline?<p>Reconnect and refresh your booking to chat.</p>:
      open&&visible&&<Conversation {...{id,request,driver}}/>}
  </details>
}

function Conversation({request,id,driver}){
  const [messages,setMessages]=useState([])
  const [draft,setDraft]=useState("")
  const [error,setError]=useState("")
  const [ready,setReady]=useState(false)
  const [busy,setBusy]=useState(false)
  const [revision,refresh]=useState(0)
  const retry=useRef(null),log=useRef(null)
  useEffect(()=>{
    const controller=new AbortController()
    let timer,expiry
    async function poll(){
      const start=Date.now()
      try{
        const data=await mapsCall(request,{op:"chatRead",id},controller.signal)
        if(controller.signal.aborted)return
        const current=data.messages.map(m=>({...m,until:start+m.remaining})).filter(m=>m.until>Date.now())
        clearTimeout(expiry)
        function prune(){
          const next=current.filter(m=>m.until>Date.now())
          setMessages(next)
          if(next.length)expiry=setTimeout(prune,Math.max(1,next[0].until-Date.now()))
        }
        prune()
        setReady(true)
      }catch{
        if(controller.signal.aborted)return
        setMessages([])
        setReady(false)
      }
      timer=setTimeout(poll,4000)
    }
    poll()
    return ()=>{controller.abort();clearTimeout(timer);clearTimeout(expiry)}
  },[request,id,revision])
  const last=messages.at(-1)
  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight
  },[last?.body,last?.mine,messages.length])
  async function send(e){
    e.preventDefault()
    if(busy||!ready)return
    const body=chatText(draft)
    if(!body)return setError("Use plain text without links, contact details or codes.")
    if(retry.current?.body!==body)retry.current={body,token:crypto.randomUUID()}
    setBusy(true)
    setError("")
    try{
      const result=await mapsCall(request,{op:"chatSend",id,...retry.current})
      if(result.sent){
        retry.current=null
        setDraft("")
        refresh(n=>n+1)
      }else setError("Wait three seconds and send again.")
    }catch{setError("Send unconfirmed. Retry here to avoid a duplicate.")}
    finally{setBusy(false)}
  }
  return <>
    <TripVoice {...{request,id}}/>
    <small>Only you and your {driver?"passenger":"driver"} can read this chat. Messages disappear from chat after 15 minutes or when the trip ends, whichever comes first. Keep codes and contact details private.</small>
    <div ref={log} role="log" aria-label="Trip messages">
      {messages.map((m,i)=><p key={i} className={m.mine?"mine":""}><b>{m.mine?"You":driver?"Passenger":"Driver"}</b> <bdi>{m.body}</bdi></p>)}
    </div>
    {!ready&&<small role="status">Waiting for a chat connection…</small>}
    <form onSubmit={send}>
      <input aria-label="Trip message" autoComplete="off" placeholder="Message about pickup" maxLength={160} value={draft} disabled={busy} onChange={e=>{setDraft(e.target.value);setError("")}}/>
      <button disabled={!ready||busy||!draft.trim()} type="submit">{busy?"Sending…":"Send message"}</button>
    </form>
    {error&&<small role="alert">{error}</small>}
  </>
}
