import {metres} from "./geo.js"
import {departure, key, overlaps} from "./model.js"
import {scopeResolver} from "./scope.js"
import {pickupIndex} from "./spatial.js"
import {routeFit} from "./compatibility.js"
import {compileTrips} from "./roads.js"

export const radii=[500,1000,2000,5000]
export function nextRadius(current){
  return radii.includes(current)?radii.find(n=>n>current)??null:null
}

// Build only from the current account's board projection. Changing permissions,
// vehicle or community creates a new snapshot. Fixes are query inputs only.
export function createDriverMatcher(rides,member,{vehicle,memberships,groupId,limit,graph}){
  if(!member||!["Car","Bike"].includes(vehicle))return ()=>[]
  const resolve=scopeResolver(member,{memberships,groupId,limit,search:false})
  const confirmed=[],requests=[]
  for(const r of rides){
    if(r.archived)continue
    if((r.mine||r.joined)&&r.status==="Confirmed")confirmed.push(r)
    if(r.kind!=="request"||r.mine||r.joined||r.past||r.guest||r.status||
      (r.vehicle!=="Either"&&r.vehicle!==vehicle))continue
    const viaGroup=resolve(r)
    if(viaGroup)requests.push({...r,pickup:r.start,drop:r.end,score:0,intermediateCount:0,pickupOffset:0,viaGroup})
  }
  let nearby
  const trips=compileTrips(graph,vehicle)
  return function match(options,now=Date.now()){
    const {mode,point,radius,route,ignored,horizon=60,earliest=0,routePins,maxDetourMinutes=0,sortBy}=options
    if(!Number.isFinite(now)||!Number.isFinite(horizon)||!Number.isFinite(earliest)||
      earliest<0||horizon<=earliest)return []
    const planned=mode==="route"
    const area=mode==="nearby"
    const road=mode==="road"
    if(!road&&!planned&&!area&&mode!=="open")return []
    if(planned&&(!Array.isArray(route)||route.length<2||!route.every(s=>typeof s==="string"&&key(s))||
      new Set(route.map(key)).size!==route.length))return []
    const target=(planned||road)&&options.pickupWindow?departure(options.pickupWindow):null
    const rows=road||planned||area?requests:(nearby??=pickupIndex(requests))(point,radius)
    const results=[],seen=new Set(),arrivalTimes=new Map(),untilDeparture=new Map()
    for(const row of rows){
      const ms=departure(row)-now
      if(!(ms>0)||ignored?.has(row.id)||seen.has(row.id))continue
      if(target!==null?!(Math.abs(departure(row)-target)<=1800000):ms<earliest*60000||ms>horizon*60000)continue
      if(confirmed.some(other=>overlaps(other,row)))continue
      const ride={...row}
      if(road){
        if(!Number.isInteger(ride.roadExtra)||ride.roadExtra<0||ride.roadExtra>15)continue
        ride.routeFit={exact:false,detourMinutes:ride.roadExtra}
      }else if(area){
        if(!ride.nearby||ride.fixAt!==options.fixAt||!(now-ride.fixAt<45000))continue
      }else if(planned){
        if(ride.nearby||ride.roadExtra!=null)continue
        const fit=routeFit(ride,{route,routePins,maxDetourMinutes,vehicle,graph,trips})
        if(!fit)continue
        if(maxDetourMinutes>0)ride.routeFit=fit
      }else{
        ride.pickupMetres=Math.round(metres(point,ride.pins[0]))
        if(sortBy==="eta"||sortBy==="distance"){
          const seconds=trips([point,ride.pins[0]])
          if(seconds!=null)arrivalTimes.set(ride,seconds)
          ride.pickupMinutes=seconds==null?null:Math.ceil(seconds/60)
          ride.arrivalBand=seconds==null?1:seconds*1000<=ms?0:2
        }
      }
      untilDeparture.set(ride,ms)
      seen.add(row.id)
      results.push(ride)
    }
    return results.sort((a,b)=>{
      if(area&&a.areaKm!==b.areaKm)return a.areaKm-b.areaKm
      if(planned||area||road){
        const extra=(a.routeFit?.detourMinutes??0)-(b.routeFit?.detourMinutes??0)
        if(extra)return extra
      }else{
        if(sortBy==="eta"){
          const rank=a.arrivalBand-b.arrivalBand||(arrivalTimes.get(a)??0)-(arrivalTimes.get(b)??0)
          if(rank)return rank
        }
        if(a.pickupMetres!==b.pickupMetres)return a.pickupMetres-b.pickupMetres
      }
      return untilDeparture.get(a)-untilDeparture.get(b)||String(a.id).localeCompare(String(b.id))
    })
  }
}
export function driverMatches(rides,member,options,now=Date.now()){
  return createDriverMatcher(rides,member,options)(options,now)
}
