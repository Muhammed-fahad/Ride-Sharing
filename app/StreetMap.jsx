"use client"
import React,{useEffect,useRef,useState} from "react"
import {PickupAccess} from "./PickupAccess.jsx"
import {translate} from "./journey.js"
import {coarsePoint} from "./geo.js"
import {mapsCall} from "./maps-client.js"

const bengaluru=[12.9716,77.5946]
const labels={start:"Pickup",via:"Stop 1",via2:"Stop 2",end:"Destination"}
const legal=<small>OpenStreetMap receives your IP and map area when opened. Use public stops only.</small>

function Canvas({initial,points,legs,select,focus,driver}){
  const el=useRef(null),[map,setMap]=useState(null),[error,warn]=useState("")
  const onSelect=useRef(select)
  useEffect(()=>{onSelect.current=select},[select])
  const origin=useRef(initial)
  useEffect(()=>{
    let disposed=false,instance,observer
    import("leaflet").then(mod=>{
      if(disposed)return
      const L=mod.default||mod
      // A pending Leaflet zoom transition can fire after the map pane is removed.
      instance=L.map(el.current,{zoomAnimation:false,scrollWheelZoom:false,attributionControl:true}).setView(origin.current||bengaluru,origin.current?15:12)
      instance.attributionControl.setPrefix(false)
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
        maxZoom:19,referrerPolicy:"strict-origin-when-cross-origin",
        attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
      }).on("tileerror",()=>warn("Street tiles unavailable. Check your connection or enter the stops manually.")).addTo(instance)
      instance.on("click",e=>{
        if(!el.current.querySelector(".leaflet-tile-loaded"))return
        const p=e.latlng.wrap()
        onSelect.current?.(coarsePoint(p.lat,p.lng))
      })
      observer=new ResizeObserver(()=>instance.invalidateSize())
      observer.observe(el.current)
      setMap({L,instance})
    }).catch(()=>{if(!disposed)warn("Map unavailable. You can still enter stops manually.")})
    return ()=>{disposed=true;observer?.disconnect();instance?.remove()}
  },[])
  const key=JSON.stringify(points)
  useEffect(()=>{
    if(!map)return
    const {L,instance}=map,layer=L.layerGroup().addTo(instance)
    const pins=JSON.parse(key)
    pins.forEach((p,i)=>{
      if(!p)return
      const icon=L.divIcon({className:"wf-dot",html:String(i+1),iconSize:[28,28]})
      L.marker(p,{icon,title:"Stop "+(i+1)}).addTo(layer)
    })
    if(legs)L.polyline(legs,{color:"#154bc2",weight:5}).addTo(layer)
    if(legs||(!onSelect.current&&pins.some(Boolean)))instance.fitBounds(legs?legs.flat():pins.filter(Boolean),{padding:[32,32],maxZoom:16})
    return ()=>layer.remove()
  },[map,key,legs])
  useEffect(()=>{
    if(!map||!focus)return
    const {L,instance}=map
    instance.setView(focus.point,Math.max(15,instance.getZoom()))
    if(focus.centreOnly)return
    const marker=L.marker(focus.point,{draggable:true,title:"Drag public pin",
      icon:L.divIcon({className:"wf-dot draft",html:"+",iconSize:[32,32]})}).addTo(instance)
    marker.on("dragend",()=>{if(!el.current.querySelector(".leaflet-tile-loaded")){marker.setLatLng(focus.point);return}const p=marker.getLatLng().wrap();onSelect.current?.(coarsePoint(p.lat,p.lng))})
    return ()=>marker.remove()
  },[map,focus])
  useEffect(()=>{
    if(!map||!driver)return
    const {L,instance}=map
    const dot=L.circleMarker(driver,{radius:10,color:"white",fillColor:"#0b51ca",fillOpacity:1}).addTo(instance)
    dot.bindTooltip("Driver",{permanent:true,direction:"top"})
    instance.setView(driver,Math.max(14,instance.getZoom()))
    return ()=>dot.remove()
  },[map,driver])
  return <>
    {error&&<p className="wf-tile-error" role="status">{error}</p>}
    <div className="wf-map" ref={el} aria-label="Street map" role="region" onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/>
  </>
}

function Lookup({request,choose}){
  const [text,type]=useState(""),[rows,list]=useState([]),[status,say]=useState("")
  const [attempt,retry]=useState(0),[failed,fail]=useState(false)
  useEffect(()=>{
    if(text.trim().length<3)return
    const controller=new AbortController()
    const timer=setTimeout(async()=>{
      try{
        const {places}=await mapsCall(request,{op:"suggest",text},controller.signal)
        if(!controller.signal.aborted){list(places);say(places.length?"":"No matches. Try a landmark or move the pin.")}
      }catch(e){if(!controller.signal.aborted){fail(true);say(e.name==="TimeoutError"?"Search timed out. Check your connection.":e.message)}}
    },450)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[text,request,attempt])
  return <div><label>Find a public place in India
    <input value={text} maxLength={80} autoComplete="off" placeholder="Landmark and city"
      onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}
      onChange={e=>{type(e.target.value);list([]);fail(false);say(e.target.value.trim().length<3?"":"Finding places…")}}/></label>
    <small>After three characters, your search goes to Geoapify.</small>
    {rows.map((r,i)=><button className="wf-place" type="button" key={i}
      onClick={()=>{choose(r);type("");list([]);say("")}}>{r.label}</button>)}<p role="status">{status}</p>
    {failed&&<button type="button" className="wf-open" onClick={()=>{fail(false);say("Finding places…");retry(n=>n+1)}}>Retry place search</button>}</div>
}

export function StreetMap(props){
  const [open,toggle]=useState(!!props.initiallyOpen)
  return <div className="wf-street">
    <button type="button" className="wf-open" aria-expanded={open} onClick={()=>toggle(!open)}>{open?"Close street map":"Open street map"}</button>
    {!open?<>{legal}{props.watch&&<small>The view follows the driver. The tile provider can infer their approximate area.</small>}</>:<Planner {...props}/>}
  </div>
}

function Planner({points,fields=[],apply,request,centre,driver,watch,onPreview,inlineLookup=true}){
  const [field,pick]=useState(()=>fields.find((_,i)=>!points[i])||fields[0]),[focus,move]=useState(null),[route,show]=useState(null)
  const [places,enable]=useState(false),[notice,say]=useState(""),[waiting,wait]=useState(false)
  const generations=useRef({route:0,gps:0})
  const signature=JSON.stringify(points)
  const [displayed,remember]=useState(signature)
  if(displayed!==signature){remember(signature);show(null);wait(false);say("")}
  const active=fields.includes(field)?field:fields[0]
  const editable=!!apply
  useEffect(()=>{
    let mounted=true
    const tokens=generations.current
    if(request)mapsCall(request,{op:"capabilities"}).then(c=>{if(mounted)enable(c.places)}).catch(()=>{})
    return ()=>{mounted=false;tokens.gps++;tokens.route++}
  },[request])
  useEffect(()=>{generations.current.route++},[signature])
  function choose(place){generations.current.gps++;move(place);say("")}
  function locate(){
    const id=++generations.current.gps
    const fail=()=>{if(id===generations.current.gps)say("Location unavailable. Choose a public stop on the map.")}
    if(!navigator.geolocation)return fail()
    say("Locating…")
    navigator.geolocation.getCurrentPosition(({coords,timestamp})=>{
      if(id!==generations.current.gps)return
      const age=Date.now()-timestamp
      if(!coords||!Number.isFinite(coords.accuracy)||coords.accuracy<0||coords.accuracy>100||
        !Number.isFinite(timestamp)||age<0||age>15000)return fail()
      let point
      try{point=coarsePoint(coords.latitude,coords.longitude)}catch{return fail()}
      choose({point,centreOnly:true})
      say("Centred nearby. Tap a public landmark to select a pin.")
    },fail,{timeout:10000,maximumAge:0,enableHighAccuracy:true})
  }
  async function preview(){
    const id=++generations.current.route
    wait(true);say("")
    try{
      const result=await mapsCall(request,{op:"route",points})
      if(id===generations.current.route){show(result);onPreview?.(points,result)}
    }catch{if(id===generations.current.route)say("No road estimate available. Keep your manual schedule.")}
    finally{if(id===generations.current.route)wait(false)}
  }
  const pin=focus&&!focus.centreOnly?focus:null
  return <>
    {editable&&<><div className="wf-options">
      {fields.map(k=><button type="button" key={k} aria-pressed={active===k}
        onClick={()=>{pick(k);choose(points[fields.indexOf(k)]?{point:points[fields.indexOf(k)],centreOnly:true}:null)}}>{labels[k]}</button>)}
      <button type="button" onClick={locate}>Centre near me</button></div>
      {places&&inlineLookup&&<Lookup request={request} key={active} choose={choose}/>}
      <small>Tap a public stop, then drag the orange pin to adjust. GPS only centres the view. Pins are rounded to three decimals.</small></>}
    <Canvas points={points} initial={points.find(Boolean)||centre} legs={route?.legs} driver={driver} focus={focus}
      select={editable?p=>choose({point:p}):null}/>
    {editable&&pin&&<button className="wf-open" type="button" onClick={()=>{
      apply(active,pin);choose(null)
      pick(fields[Math.min(fields.length-1,fields.indexOf(active)+1)])
    }}>Use {labels[active].toLowerCase()} · {pin.name||pin.point.join(", ")}</button>}
    {places&&points[0]&&!watch&&<PickupAccess key={JSON.stringify(points[0])} pickup={points[0]} request={request}
      choose={editable?place=>{pick(fields[0]);choose(place)}:null}/>}
    {places&&points.length>=2&&points.every(Boolean)&&!watch&&<>
      <button type="button" className="wf-open" disabled={waiting} onClick={preview}>{waiting?"Calculating…":"Preview driving route"}</button>
      <small>Preview sends confirmed public pins to Geoapify. Car estimates exclude live traffic.</small>
      {route&&<p role="status"><b>{route.km} km · about {route.minutes} min by car</b></p>}</>}
    {places&&<small><a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Powered by Geoapify</a></small>}
    {notice&&<p role="status">{notice}</p>}
    {request&&!places&&!watch&&<small>Address lookup and road estimates are unavailable. You can still use the map.</small>}
  </>
}

export function PlaceSearch({request,apply,from,to,selectedPins,onPreview,language,startOnMap=false}){
  const t=x=>translate(language,x)
  const [pins,setPins]=useState({})
  const [draft,setDraft]=useState(null)
  function applyStop(side,place){
    if(!place.name?.trim())return setDraft({side,point:place.point})
    setDraft(null)
    const name=place.name.trim()
    setPins(old=>({...old,[side]:{name,point:place.point}}))
    apply(side,name,place.point)
    choose("")
  }
  const [side,choose]=useState(""),[enabled,enable]=useState(false)
  const [showMap,setShowMap]=useState(startOnMap)
  function changeTool(next){
    setDraft(null)
    setShowMap(next==="map"&&!showMap)
    choose(next==="map"||side===next?"":next)
  }
  useEffect(()=>{
    let alive=true
    mapsCall(request,{op:"capabilities"}).then(c=>{if(alive)enable(c.places)}).catch(()=>{})
    return ()=>{alive=false}
  },[request])
  const points=selectedPins?[selectedPins.start??null,selectedPins.end??null]:[pins.start?.name===from?pins.start.point:null,pins.end?.name===to?pins.end.point:null]
  return <>
    <div className="wf-tools">
      <div className="wf-tool-row">
        <button type="button" aria-expanded={showMap}
          onClick={()=>changeTool("map")}>{t(showMap?"Close map":"Pick stops on map")}</button>
        {enabled&&["start","end"].map(k=><button type="button" key={k} aria-label={t(labels[k]+" lookup")}
          aria-expanded={side===k} onClick={()=>changeTool(k)}>{t(labels[k]+" lookup")}</button>)}
      </div>
      {showMap?<div className="wf-street">
        <Planner inlineLookup={false} fields={["start","end"]} request={request} points={points} apply={applyStop} onPreview={onPreview}/>
        <small>Search uses stop names. Public pins follow your route into the ride editor. Review before posting.</small>
      </div>:side?<div className="wf-street">
        <Lookup key={side} request={request} choose={place=>applyStop(side,place)}/>
        <small>Powered by Geoapify. Matching uses public stop names.</small>
      </div>:null}
      {!showMap&&<small>{t("OpenStreetMap receives the map area and IP")}</small>}
    </div>
    {draft&&<form className="wf-pin-name" onSubmit={e=>{
      e.preventDefault()
      applyStop(draft.side,{...draft,name:new FormData(e.currentTarget).get("name")})
    }} key={draft.point.join()+draft.side}>
      <label>Public {labels[draft.side].toLowerCase()} name
        <input autoFocus name="name" required pattern=".*\S.*" maxLength={50} placeholder="Landmark or meeting point"/>
      </label>
      <button className="primary">Use stop</button>
      <button type="button" onClick={()=>setDraft(null)}>Cancel</button>
    </form>}
  </>
}
