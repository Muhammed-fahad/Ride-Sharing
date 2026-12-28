import {metres} from "./geo.js"
import {level,key,stops,departure} from './model.js'
import {tokens,relevance,placeChoices} from './places.js'
import {scopeResolver} from './scope.js'
export {relevance} from './places.js'

// Keep each cache local to a single search and side. Only eligible labels
// reach this function, and empty queries depend on position, not the label.
function scorer(query,exact) {
  const normalized=key(query)
  if(!exact&&!normalized)return (_,endpoint)=>Number(endpoint)
  const scores=new Map()
  return label=>{
    if(!scores.has(label)){
      scores.set(label,exact?Number(key(label)===normalized)*110:relevance(query,label))
    }
    return scores.get(label)
  }
}

function segments(r,scoreStart,scoreEnd,directOnly,near) {
  const points=stops(r),last=points.length-1
  const result=[]
  // Restrict the candidate pairs before ranking or collecting choices.
  for(let i=0;i<(directOnly?1:last);i++){
    const distance=near && r.pins?.[i] ? metres(near.point,r.pins[i]) : Infinity
    if(near && !(distance<=near.radius)) continue
    const start=near?1:scoreStart(points[i],i===0)
    if(!start)continue
    const pickupOffset=i===0?0:(points[i]===r.via?r.viaMinutes:r.via2Minutes)??null
    for(let j=directOnly?last:i+1;j<=last;j++){
      const end=scoreEnd(points[j],j===last)
      if(end)result.push({pickup:points[i],drop:points[j],score:start+end,
        intermediateCount:j-i-1,pickupOffset,...(near?{pickupMetres:Math.round(distance)}:{})})
    }
  }
  return result
}

export function discover(rides,member,options,now=Date.now()) {
  const {tab,vehicle,search,to,when,exactFrom,exactTo}=options
  const near=search && tab==="offer" && options.near
  const from=near?"":options.from
  const result=[],seen=new Set(),pickups=new Set(),drops=new Set()
  if(!member || (search&&key(from)&&key(to)&&tokens(from).join('')===tokens(to).join('')))return {rides:[],choices:[]}
  const cap=options.maxDetourMinutes
  const capped=Number.isInteger(cap)&&cap>=0
  const resolve=scopeResolver(member,options)
  const scoreStart=search&&scorer(from,exactFrom),scoreEnd=search&&scorer(to,exactTo)
  for(const r of rides){
    if(r.kind!==tab||r.status||r.joined||seen.has(r.id))continue
    if(vehicle!=='Any vehicle'&&r.vehicle!=='Either'&&r.vehicle!==vehicle)continue
    if(!(departure(r)>now)||search&&r.date!==when)continue
    const viaGroup=resolve(r)
    if(!viaGroup)continue
    if(capped&&r.kind==='offer'&&(r.via||r.via2)){
      if(!Number.isInteger(r.detourMinutes)||r.detourMinutes<0||r.detourMinutes>cap)continue
    }
    const routes=search?segments(r,scoreStart,scoreEnd,options.directOnly===true,near):
      [{pickup:r.start,drop:r.end,score:0,intermediateCount:Number(!!r.via)+Number(!!r.via2),pickupOffset:0}]
    if(!routes.length)continue
    let best=routes[0]
    for(const route of routes){
      if(route.score>best.score || (near && route.score===best.score && route.pickupMetres<best.pickupMetres))best=route
      pickups.add(route.pickup);drops.add(route.drop)
    }
    seen.add(r.id)
    result.push({...r,...best,viaGroup})
  }
  result.sort((a,b)=>b.score-a.score||(near && a.pickupMetres-b.pickupMetres)||Number(b.mine)-Number(a.mine)||level(a.p,member)-level(b.p,member)||a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||String(a.id).localeCompare(String(b.id)))
  // Only use eligible, date-matching pairs. A possible stop on a hidden ride
  // must never appear in the choice list.
  if(search){
    for(const [side,query,labels] of [['pickup',from,pickups],['drop',to,drops]]){
      if(!key(query)||labels.size<2)continue
      const choices=placeChoices(query,[...labels])
      if(choices.length>1)return {rides:result,side,choices}
    }
  }
  return {rides:result,choices:[]}
}

export function communityFeed(...args){return discover(...args).rides}
