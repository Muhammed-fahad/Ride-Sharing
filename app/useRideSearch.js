"use client"
import {soon} from "./schedule.js"
import {useState} from "react"
import {start, end} from "./demo-board.js"
export function useRideSearch(tab){
  const [initialTime]=useState(()=>soon())
  const [from, setFrom] = useState(start),
    [to, setTo] = useState(end),
    [when, W] = useState(initialTime.date),
    [pickupTime,setPickupTime]=useState(initialTime.time),
    [vehicle, V] = useState("Any vehicle"),
    [kind, K] = useState("offer");
  const [fullRoute,setFullRoute]=useState(false)
  const [price,setPrice]=useState("")
  const [space,setSpace]=useState(false)
  const [extra,setExtra]=useState("")
  const directOnly=tab==="offer" && fullRoute
  const maxDetourMinutes=tab==="offer" && extra!=="" ? Number(extra) : undefined
  const [order,setOrder]=useState("pickup")
  function clearFilters(){setFullRoute(false);setExtra("");setSpace(false);setPrice("");V("Any vehicle")}
  const [filterOpen,setFilterOpen]=useState(false)
  const [pins,setPins]=useState({})
  const [onlinePlaces,setOnlinePlaces]=useState(false)
  const [estimate,setEstimate]=useState(null)
  const points=[pins.start,pins.end]
  const quote=estimate?.key===JSON.stringify(points)?estimate:null
  const F=(name,point)=>{setEstimate(null);setFrom(name);setPins(old=>({...old,start:point}))}
  const O=(name,point)=>{setEstimate(null);setTo(name);setPins(old=>({...old,end:point}))}
  return {
    from,setFrom,to,setTo,when,W,pickupTime,setPickupTime,
    vehicle,V,kind,K,fullRoute,setFullRoute,price,setPrice,
    space,setSpace,extra,setExtra,directOnly,maxDetourMinutes,order,setOrder,
    clearFilters,filterOpen,setFilterOpen,pins,setPins,onlinePlaces,setOnlinePlaces,estimate,
    setEstimate,points,quote,F,O
  }
}
