import {useEffect,useRef,useState} from "react"
import {mapsCall} from "./maps-client.js"

async function description(pc,local){
  await pc.setLocalDescription(local)
  if(pc.iceGatheringState!=="complete")await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Relay unavailable")),8000)
    pc.onicegatheringstatechange=()=>{
      if(pc.iceGatheringState==="complete"){clearTimeout(timer);resolve()}
    }
  })
  const sdp=pc.localDescription.sdp
  if(!sdp.includes(" typ relay"))throw Error("Missing relay")
  return sdp
}

export function TripVoice({id,request,t}){
  const [available,setAvailable]=useState(null)
  const [incoming,ring]=useState(null)
  const [muted,setMuted]=useState(false)
  const [hasMic,setMic]=useState(false)
  function toggleMute(){
    const tracks=session.current?.stream?.getAudioTracks()
    if(!tracks?.length)return
    for(const track of tracks)track.enabled=muted
    setMuted(!muted)
  }
  const [active,setActive]=useState(false)
  const [status,say]=useState("")
  const audio=useRef(null),session=useRef(null),version=useRef(0)
  const call=(op,args)=>mapsCall(request,{op,id,...args})
  function end(message,notify=true){
    version.current++
    const old=session.current
    session.current=null
    clearTimeout(old?.deadline)
    old?.stream?.getTracks().forEach(t=>t.stop())
    old?.pc?.close()
    if(audio.current)audio.current.srcObject=null
    if(notify&&old?.published)call("voiceEnd",{token:old.token}).catch(()=>{})
    setActive(false);setMic(false);setMuted(false)
    say(message)
    ring(null)
  }
  useEffect(()=>{
    if(!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia)return
    let disposed=false,timer
    const stop=()=>end("Call ended.")
    async function poll(){
      const epoch=version.current
      const started=Date.now()
      try{
        const current=session.current
        if(current&&!current.published)return
        const row=await call("voicePoll")
        if(disposed||version.current!==epoch)return
        if(!current){
          ring(!row.idle&&!row.mine&&!row.connected?row:null)
          return
        }
        if(row.token!==current.token||row.ttl<=Date.now()-started){end("Call ended.",false);return}
        clearTimeout(current.deadline)
        current.deadline=setTimeout(stop,Math.min(12000,row.ttl-(Date.now()-started)))
        if(row.mine&&row.sdp&&!current.pc.remoteDescription){
          await current.pc.setRemoteDescription({type:"answer",sdp:row.sdp})
        }
      }catch{
        if(!disposed&&epoch===version.current)end("Call unavailable. Use a message instead.")
      }finally{if(!disposed)timer=setTimeout(poll,2500)}
    }
    call("capabilities").then(c=>{
      if(disposed)return
      setAvailable(!!c.voice)
      if(c.voice)poll()
    }).catch(()=>{if(!disposed)setAvailable(false)})
    window.addEventListener("pagehide",stop)
    window.addEventListener("offline",stop)
    return ()=>{
      disposed=true
      clearTimeout(timer)
      window.removeEventListener("pagehide",stop)
      window.removeEventListener("offline",stop)
      stop()
    }
  },[id,request])

  async function start(invite){
    if(session.current)return
    const token=invite?.token??crypto.randomUUID()
    const current={token}
    version.current++
    session.current=current
    ring(null)
    setActive(true)
    say("Connecting to the voice relay…")
    current.deadline=setTimeout(()=>end("Could not connect. Try a message."),30000)
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
      if(session.current!==current){stream.getTracks().forEach(t=>t.stop());return}
      current.stream=stream
      setMic(true)
      for(const track of stream.getAudioTracks())track.onended=()=>{
        if(session.current===current)end("Call disconnected.")
      }
      const server=await call("voiceRelay")
      if(session.current!==current)return
      const pc=current.pc=new RTCPeerConnection({iceServers:[server],iceTransportPolicy:"relay"})
      pc.ontrack=e=>{
        if(session.current!==current)return
        audio.current.srcObject=new MediaStream([e.track])
        audio.current.play().catch(()=>{if(session.current===current)say("Tap play to hear the call.")})
      }
      pc.onconnectionstatechange=()=>{
        if(session.current!==current)return
        if(pc.connectionState==="connected")say("Voice call connected.")
        if(["failed","disconnected"].includes(pc.connectionState))end("Call disconnected.")
      }
      stream.getAudioTracks().forEach(t=>pc.addTrack(t,stream))
      if(invite)await pc.setRemoteDescription({type:"offer",sdp:invite.sdp})
      const sdp=await description(pc,invite?await pc.createAnswer():await pc.createOffer())
      if(session.current!==current)return
      await call(invite?"voiceAnswer":"voiceOffer",{token,sdp})
      if(session.current!==current){await call("voiceEnd",{token});return}
      current.published=true
      if(!invite)say("Waiting for the other person to answer…")
    }catch{
      if(session.current===current)end("Call unavailable. Check microphone permission or send a message.")
    }
  }
  if(available===false)return <small>{t("Calling unavailable. Send a trip message instead.")}</small>
  if(!available)return null
  return <div>
    <small>{t("Voice only, up to two minutes. Keep Trip chat open on both phones. Closing chat or switching apps ends the call. Use only while stopped.")}</small>
    {active?<button type="button" onClick={()=>end("Call ended.")}>{t("End call")}</button>:
      incoming?<><strong role="status">{t("Incoming voice call")}</strong>
        <button type="button" onClick={()=>start(incoming)}>{t("Answer call")}</button>
        <button type="button" onClick={()=>{version.current++;call("voiceEnd",{token:incoming.token}).catch(()=>{});ring(null)}}>{t("Decline call")}</button></>:
      <button type="button" onClick={()=>start()}>{t("Call without sharing numbers")}</button>}
    {active&&hasMic&&<button type="button" aria-pressed={muted} onClick={toggleMute}>{t(muted?"Unmute microphone":"Mute microphone")}</button>}
    <audio ref={audio} autoPlay controls={active} style={{maxWidth:"100%"}}/>
    <small role="status">{t(status)}</small>
  </div>
}
