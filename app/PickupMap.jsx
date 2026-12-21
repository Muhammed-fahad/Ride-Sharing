"use client"
import React,{useId,useRef,useState} from "react"
import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,LocateFixed,MapPin,Minus,Plus} from "lucide-react"
import {mapLandmarks,offset,projection,readMapPin,widths} from "./pickup-map.js"

const directions=[
  ["ArrowLeft","west",-1,0,ArrowLeft],["ArrowUp","north",0,-1,ArrowUp],
  ["ArrowDown","south",0,1,ArrowDown],["ArrowRight","east",1,0,ArrowRight]
]
const coords=point=>point.map(v=>v.toFixed(3)).join(", ")
const markerStyle=([x,y])=>({left:x*100+"%",top:y*100+"%"})

function Picker({places,initial,onConfirm,live}){
  const help=useId()
  const [centre,setCentre]=useState(initial||places[0].point)
  const [zoom,setZoom]=useState(3)
  const [draft,setDraft]=useState(initial?{point:initial}:null)
  const view=projection(centre,zoom)
  const [x,y]=draft?view.screen(draft.point):[-1,-1]
  const visible=x>=0&&x<=1&&y>=0&&y<=1
  function select(place){
    setDraft(place)
    setCentre(place.point)
  }
  function click(e){
    const b=e.currentTarget.getBoundingClientRect()
    const point=view.position((e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height)
    if(point){
      const [x,y]=view.screen(point)
      if(x<.08||x>.92||y<.24||y>.95)select({point})
      else setDraft({point})
    }
  }
  function key(e){
    const direction=directions.find(([code])=>code===e.key)
    if(!direction||e.altKey||e.ctrlKey||e.metaKey)return
    e.preventDefault()
    const [,,dx,dy]=direction
    if(e.shiftKey)setCentre(view.pan(dx,dy))
    else select({point:offset(draft?.point||centre,-dy*.001,dx*.001)})
  }
  return <div className="pm-picker">
    <p id={help}>{live?"Local landmarks":"Demo landmarks"} · North up. Tap the map or choose a landmark. Arrow keys adjust the pin. Shift + arrows pan.</p>
    <div className="pm-view" aria-label="Pickup map" aria-describedby={help} tabIndex={0} role="group"
      onClick={click} onKeyDown={key}>
      <span className="pm-north" aria-hidden="true">↑ N</span>
      <span className="pm-scale" aria-hidden="true">≈ {view.scale>=1000?view.scale/1000+" km":view.scale+" m"}</span>
      {places.map((place,i)=>{
        const pos=view.screen(place.point)
        if(pos.some(v=>v<0||v>1))return null
        return <span key={i} className="pm-marker" title={place.name} style={markerStyle(pos)}
          aria-hidden="true" onClick={e=>{e.stopPropagation();select(place)}}>{i+1}</span>
      })}
      {visible&&<span aria-hidden="true" className="pm-pin" style={markerStyle([x,y])}><MapPin size={32}/></span>}
    </div>
    <div className="pm-tools">
      <button type="button" aria-label="Zoom out" disabled={!zoom} onClick={()=>setZoom(zoom-1)}><Minus size={18}/></button>
      <button type="button" aria-label="Zoom in" disabled={zoom===widths.length-1} onClick={()=>setZoom(zoom+1)}><Plus size={18}/></button>
      <button type="button" aria-label="Centre pin" disabled={!draft} onClick={()=>setCentre(draft.point)}><LocateFixed size={18}/></button>
      {directions.map(([code,label,dx,dy,Icon])=><button type="button" key={code} aria-label={"Pan "+label}
        onClick={()=>setCentre(view.pan(dx,dy))}><Icon size={18}/></button>)}
    </div>
    {places.length>0&&<div className="pm-list" role="group" aria-label="Public landmarks">
      {places.map((place,i)=><button type="button" key={i} aria-pressed={draft===place}
        aria-label={"Select "+place.name} aria-describedby={help+"-coord-"+i} onClick={()=>select(place)}>
        <span>{i+1}</span><div>{place.name}<small id={help+"-coord-"+i}>{coords(place.point)}</small></div>
      </button>)}
    </div>}
    <div role="status" className="pm-status">{draft?
      <>{draft.name||"Custom pin"} · {coords(draft.point)}{!visible&&" · Outside view. Centre the pin to confirm."}</>:
      "Choose a public meeting point."}</div>
    <p>Only use a public landmark. Check the rounded pin before sharing with your ride’s audience.</p>
    <button type="button" className="primary" disabled={!visible} onClick={()=>onConfirm(draft.point,draft.name||null)}>Use pickup pin</button>
  </div>
}

export default function PickupMap({landmarks,value,onPick,live}){
  const [open,setOpen]=useState(false)
  const panel=useRef(null)
  const trigger=useRef(null)
  const places=mapLandmarks(landmarks)
  const initial=readMapPin(value)
  function confirm(point,name){
    panel.current.open=false
    trigger.current.focus({preventScroll:true})
    onPick(point,name)
  }
  return <details className="pickup-map" ref={panel} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary ref={trigger}>Choose on map</summary>
    {open&&(initial||places.length?<Picker key={JSON.stringify([live,value,places])}
      places={places} initial={initial} onConfirm={confirm} live={live}/>:
      <p role="status">No public landmarks available. Enter a valid pickup pin first to adjust it on the map.</p>)}
  </details>
}
