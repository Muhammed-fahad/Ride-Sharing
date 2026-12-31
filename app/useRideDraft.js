"use client"
import {useState} from "react"
import {readMapPin} from "./pickup-map.js"
import {DEFAULT_DURATION} from "./model.js"

export function useRideDraft({offer,initialPins,initialQuote,from,to,when,pickupTime,initialGroup,list,live}){
  const [openPickup,setOpenPickup]=useState(false)
  const [step, go] = useState(0);
  const [problem, warn] = useState("");
  const [autoPoint,setAutoPoint]=useState("")
  const [coords,setCoords] = useState(()=>({
    start:initialPins.start?.join(", ")||"",end:initialPins.end?.join(", ")||""
  }));
  const [count, setCount] = useState(0);
  const [online,setOnline]=useState(false)
  const [estimate,setEstimate]=useState(initialQuote)
  const [draft, set] = useState({
    start: from,
    end: to,
    via: "",
    via2: "",
    viaMinutes: "", via2Minutes: "", detourMinutes: "",
    point: "",
    date: when,
    time: pickupTime || "18:00",
    durationMinutes: null,
    vehicle: offer ? "Car" : "Either",
    cost: null,
    activeId: initialGroup || (list.length === 1 ? list[0].gid : ""),
    capacity:1,allowRouting:false,instant:false,weeks:1,allowNearby:false,foldingSpace:false,
    limit: 0,
  });
  const labels=["start",...["via","via2"].slice(0,count),"end"]
  const points=labels.map(k=>readMapPin(coords[k]))
  const routeKey=JSON.stringify(points)
  const quote=live&&draft.vehicle!=="Bike"&&estimate?.key===routeKey?estimate:null
  const [accepted,setAccepted]=useState(null)
  const suggested=quote?.amount&&accepted===quote
  const trip={...draft,durationMinutes:draft.durationMinutes??String(quote?.minutes??DEFAULT_DURATION),
    cost:draft.cost??(suggested?String(quote.amount):"0")}
  function applyPin(field,pin){
    change({allowRouting:false,...(field==="start"?{allowNearby:false}:{})})
    if(pin.name){
      change({[field]:pin.name,...(field==="start"?{point:pin.name}:{})})
      if(field==="start")setAutoPoint(pin.name)
    }
    setCoords(old=>({...old,[field]:pin.point.join(", ")}))
  }
  function change(fields) {
    if(!fields.instant&&["activeId","start","date","time","weeks","allowNearby"].some(k=>k in fields))fields={...fields,instant:false}
    if(["activeId","start","end","vehicle"].some(k=>k in fields))fields={...fields,allowRouting:false}
    if("activeId" in fields){setCoords({});setOnline(false)}
    if(["activeId","start","via","via2","end"].some(k=>k in fields))setEstimate(null)
    if("vehicle" in fields)setAccepted(null)
    if("activeId" in fields||"start" in fields)fields={...fields,allowNearby:false}
    if("activeId" in fields || "start" in fields){
      const previous=autoPoint
      if(previous && previous===trip.point && !("point" in fields)) fields={...fields,point:""}
      if("activeId" in fields && previous && previous===trip.start) fields={...fields,start:""}
      setAutoPoint("")
    }
    if (["start","via","via2","end"].some(k=>k in fields))
      setCoords(old=>({...old,...Object.fromEntries(Object.keys(fields).map(k=>[k,""]))}));
    set((old) => ({ ...old, ...fields }));
    warn("");
  }
  function field(name) {
    return {
      name,
      value: trip[name],
      onChange: (e) => change({ [name]: e.target.value }),
    };
  }
  return {openPickup,setOpenPickup,step,go,problem,warn,coords,setCoords,
    count,setCount,online,setOnline,estimate,setEstimate,draft,set,
    labels,points,routeKey,quote,accepted,setAccepted,suggested,trip,
    applyPin,change,field,autoPoint,setAutoPoint}
}
