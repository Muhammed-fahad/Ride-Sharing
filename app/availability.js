import {key} from "./model.js"
import {metres} from "./geo.js"
import {pickupLandmarks} from "./landmarks.js"

// Only compare the rider's chosen pin to public stops already available to them.
// The alternatives request contains stop names, never coordinates or GPS fixes.
export function nearbyPickups(query,origin,member,rides){
  if(!origin||member?.gid!==query.gid)return []
  const places=pickupLandmarks(member,true)
  for(const ride of rides){
    if(ride.p?.gid!==query.gid||!ride.finishedAt||!ride.boardedAt||ride.noShowAt||
      !ride.parentRide||ride.archived||!(ride.mine||ride.joined)||!ride.pins?.[0])continue
    places.push({name:ride.start,point:ride.pins[0]})
  }
  const selected=new Map()
  for(const {name,point} of places){
    if(!key(name)||name.length>50||[key(query.from),key(query.to)].includes(key(name)))continue
    const distance=metres(origin,point)
    if(!(distance<=1500)||distance>=(selected.get(key(name))?.distance??Infinity))continue
    selected.set(key(name),{name,point,distance})
  }
  return [...selected.values()].sort((a,b)=>a.distance-b.distance).slice(0,3)
}

export function matchesPreferences(r,{vehicle,price,space,directOnly,maxDetourMinutes}){
  return (!vehicle||vehicle==="Any vehicle"||r.vehicle==="Either"||r.vehicle===vehicle)&&
    (!space||r.foldingSpace)&&(price==null||price===""||r.cost<=Number(price))&&
    (!directOnly||!r.partial)&&(maxDetourMinutes==null||(r.detourMinutes??(r.partial?Infinity:0))<=maxDetourMinutes)
}
