import type {Ride} from "./board.ts"
type Listing=Ride & {vehicle:string;allowRouting?:boolean;via?:string;via2?:string;viaMinutes?:number;via2Minutes?:number}
interface Search {
  gid:string
  kind:Ride["kind"]
  from:string
  to:string
  date:string
  time:string
  mode?:string
  vehicle?:string
  via?:string
  [roadMatches]?:Map<string,{revision:number;extra:number}>
}
import {departure,key,stops} from "../model.js"
import {seatsLeft} from "../capacity.js"
import {nearby} from "../nearby.js"

export const roadMatches=Symbol("roadMatches")
// Compile once per projection. No account, route, or results survive the request.
function normalizeSearch(q:Search){
  if(![q.from,q.to,q.date,q.time].every(x=>typeof x==="string"&&key(x)&&x.length<=50)||
    !/^\d{4}-\d\d-\d\d$/.test(q.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(q.time))return
  const target=departure(q)
  if(!Number.isFinite(target)||new Date(target+19800000).toISOString().slice(0,10)!==q.date)return
  return {from:key(q.from),to:key(q.to),target,minute:minutes(q.time)}
}
const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3))
type Prepared=ReturnType<typeof normalizeSearch>
export function matcher(q:Search){
  const prepared=q&&!q.mode&&!(q.via&&q.kind==="request")?normalizeSearch(q):undefined
  return (r:Listing)=>match(r,q,prepared)
}
export function segment(r:Listing,q:Search){
  return match(r,q,undefined)
}
function match(r:Listing,q:Search,prepared:Prepared) {
  if (!q || q.gid!==r.p.gid || q.kind!==r.kind || !q.gid)return
  if(["Car","Bike"].includes(q.vehicle??"")&&r.vehicle!=="Either"&&r.vehicle!==q.vehicle)return
  if(q.mode==="road")return road(r,q)
  if(q.mode==="nearby")return nearby(r,q,Date.now(),departure(r))
  return scheduled(r,q,prepared)
}

function road(r:Listing,q:Search){
    const fit=q[roadMatches]?.get(r.id)
    if(!fit||!r.allowRouting||fit.revision!==(r.revision??0)||r.occupied?.length||departure(r)<=Date.now())return
    return {i:0,j:1,start:r.start,end:r.end,date:r.date,time:r.time,durationMinutes:r.durationMinutes??60,roadExtra:fit.extra}
}

function scheduled(r:Listing,q:Search,prepared:Prepared){
  if(q.via&&r.kind==="request"){
    if(![q.from,q.via,q.to].every(x=>typeof x==="string"&&key(x)&&x.length<=50))return
    const route=[q.from,q.via,q.to].map(key)
    if(new Set(route).size!==3||route.indexOf(key(r.start))<0||route.indexOf(key(r.end))<=route.indexOf(key(r.start)))return
    q={...q,from:r.start,to:r.end}
  }
  const search=prepared??normalizeSearch(q)
  if(!search)return
  // For canonical direct trips the pickup is the published departure.
  // Noncanonical and multi-stop records retain timestamp normalization below.
  if(!r.via&&!r.via2&&r.start&&r.end&&r.date===q.date&&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)&&Number.isInteger(r.durationMinutes??60)){
    const a=key(r.start),b=key(r.end)
    if(a===b||a!==search.from||b!==search.to||!seatsLeft(r,0,1))return
    if(Math.abs(minutes(r.time)-search.minute)>30)return
    return {i:0,j:1,start:r.start,end:r.end,date:q.date,time:r.time,durationMinutes:r.durationMinutes??60}
  }
  const path=stops(r), names=path.map(key)
  const i=names.indexOf(search.from), j=names.indexOf(search.to)
  if (i<0 || j<=i || !seatsLeft(r,i,j)) return
  const times=[0,...(r.via?[r.viaMinutes]:[]),...(r.via2?[r.via2Minutes]:[]),r.durationMinutes??60]
  if (!Number.isInteger(times[i]) || !Number.isInteger(times[j])) return
  const pickup=departure(r)+times[i]!*60000
  const local=new Date(pickup+19800000).toISOString()
  if (local.slice(0,10)!==q.date || !(Math.abs(pickup-search.target)<=30*60000)) return
  return {i,j,start:path[i],end:path[j],date:q.date,time:local.slice(11,16),
    durationMinutes:times[j]!-times[i]!}
}
