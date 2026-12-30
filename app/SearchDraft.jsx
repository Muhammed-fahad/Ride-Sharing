import {useState,useEffect,useRef} from "react"
import {mapsCall} from "./maps-client.js"
import {translate} from "./journey.js"

export function SearchDraft({query,points,request,restore,language,disabled}){
  const t=s=>translate(language,s)
  const [saved,setSaved]=useState(false)
  const [busy,setBusy]=useState(true)
  const [message,say]=useState("")
  const gid=query.gid
  const pending=useRef(null)
  useEffect(()=>{
    const ctrl=new AbortController()
    mapsCall(request,{op:"draftRead",gid},ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted)setSaved(result.saved)
    }).catch(()=>{}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false)})
    return ()=>{ctrl.abort();pending.current?.abort()}
  },[request,gid])
  async function act(op){
    const ctrl=pending.current=new AbortController()
    setBusy(true)
    say("")
    try{
      const result=await mapsCall(request,{op,gid,...(op==="draftSave"?{query,pins:points}:{})},ctrl.signal)
      if(ctrl.signal.aborted)return
      setSaved(result.saved)
      if(op==="draftRead"){
        if(!result.draft)say("Draft expired")
        else say(restore(result.draft)?"Draft restored":"Pickup time changed. Check it before searching.")
      }else say(result.saved?"Draft saved":"Draft deleted")
    }catch{say("Could not update draft. Try again.")}
    finally{setBusy(false)}
  }
  return <details className="saved-stops wf-draft" lang={language}>
    <summary>{t(saved?"Resume saved search":"Save search for later")}</summary>
    <small>{t("One private draft for 30 minutes. Saving replaces your last draft, including stops and pins.")}</small>
    {saved&&<button type="button" disabled={busy||disabled} onClick={()=>act("draftRead")}>{t("Restore search")}</button>}
    <button type="button" disabled={busy||disabled||!(query.from.trim()||query.to.trim())} onClick={()=>act("draftSave")}>{t(saved?"Replace draft":"Save draft")}</button>
    {saved&&<button type="button" disabled={busy||disabled} onClick={()=>act("draftClear")}>{t("Delete draft")}</button>}
    <small role="status">{t(message)}</small>
  </details>
}
