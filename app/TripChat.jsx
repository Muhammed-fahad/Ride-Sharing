import {translate} from "./journey.js"
import {TripVoice} from "./TripVoice.jsx"
import {useState,useEffect,useRef} from "react"
import {mapsCall} from "./maps-client.js"
import {chatText} from "./chat-text.js"

export function TripChat({request,id,offline,driver,language,seen}){
  const t=s=>translate(language,s)
  const [open,setOpen]=useState(false)
  const [visible,badge]=useChatBadge(request,id,seen,!offline&&!open)
  return <details lang={language} className="wf-chat" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span>{t("Trip chat")}</span> <strong role="status">{t(badge)}</strong></summary>
    {offline?<p>{t("Reconnect and refresh your booking to chat.")}</p>:
      open&&visible&&<Conversation {...{id,request,driver,seen,t}}/>}
  </details>
}

function Conversation({request,id,driver,seen,t}){
  const [messages,setMessages]=useState([])
  const [draft,setDraft]=useState("")
  const [error,setError]=useState("")
  const [ready,setReady]=useState(null)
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
        for(const m of current)if(!m.mine)seen.current.set(id,Math.max(seen.current.get(id)||0,m.created))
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
    <TripVoice {...{request,id,t}}/>
    <small>{t("Private trip chat. Messages disappear after 15 minutes or at trip end, whichever comes first. Keep codes and contact details private.")}</small>
    <div ref={log} role="log" aria-label="Trip messages">
      {messages.map((m,i)=><p key={i} className={m.mine?"mine":""}><b>{t(m.mine?"You":driver?"Passenger":"Driver")}</b> <bdi>{m.body}</bdi></p>)}
    </div>
    {ready===null&&<small role="status">{t("Connecting…")}</small>}
    {ready===false&&<small role="status">{t("Chat unavailable. Retrying…")} <button type="button" onClick={()=>refresh(n=>n+1)}>{t("Retry now")}</button></small>}
    <form onSubmit={send}>
      <input aria-label={t("Trip message")} autoComplete="off" placeholder={t("Message about pickup")} maxLength={160} value={draft} disabled={busy} onChange={e=>{setDraft(e.target.value);setError("")}}/>
      <button disabled={!ready||busy||!draft.trim()} type="submit">{t(busy?"Sending…":"Send message")}</button>
    </form>
    {error&&<small role="alert">{t(error)}</small>}
  </>
}

function useChatBadge(request,id,seen,enabled){
  const [badge,setBadge]=useState("")
  const [visible,setVisible]=useState(false)
  useEffect(()=>{
    const change=()=>setVisible(!document.hidden)
    change()
    document.addEventListener("visibilitychange",change)
    return ()=>document.removeEventListener("visibilitychange",change)
  },[])
  useEffect(()=>{
    if(!enabled||!visible){setBadge("");return}
    const ctrl=new AbortController()
    let timer
    async function check(){
      try{
        const {latest,ringing}=await mapsCall(request,{op:"chatPeek",id},ctrl.signal)
        if(!ctrl.signal.aborted)setBadge(ringing?"Incoming voice call":latest>(seen.current.get(id)||0)?"New message":"")
      }catch{if(!ctrl.signal.aborted)setBadge("")}
      if(!ctrl.signal.aborted)timer=setTimeout(check,6000)
    }
    check()
    return ()=>{ctrl.abort();clearTimeout(timer)}
  },[enabled,visible,request,id,seen])
  return [visible,badge]
}

export function TripNotice({request,id,seen,language}){
  const [visible,badge]=useChatBadge(request,id,seen,true)
  return visible&&badge?<strong className="wf-trip-notice" lang={language}>{translate(language,badge)}</strong>:null
}
