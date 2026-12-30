import {comparePickup} from "./match-order.js"
import {safetyAction,safetyOps,blocked,enforceReview} from "./trust.js"
import {seatsLeft,allowedSeats,reserved} from "./capacity.js"
import {datesFor} from "./schedule.js"
import {nearby,areaBand} from "./nearby.js"
// The only ride projection for the HTTP API and the demo. Never spread a
// stored ride into a search result, even if the UI doesn't display its fields.
import {departure, groups, key, overlaps, stops, update, view} from './model.js'

function requireThat(ok, message='Refresh your search. This match is unavailable.') {
  if (!ok) throw Error(message)
}

export const roadMatches=Symbol("roadMatches")
export function segment(r,q) {
  if (!q || q.gid!==r.p.gid || q.kind!==r.kind || !q.gid)return
  if(r.kind==="request"&&["Car","Bike"].includes(q.vehicle)&&r.vehicle!=="Either"&&r.vehicle!==q.vehicle)return
  if(q.mode==="road"){
    const fit=q[roadMatches]?.get(r.id)
    if(!fit||!r.allowRouting||fit.revision!==(r.revision??0)||r.occupied?.length||departure(r)<=Date.now())return
    return {i:0,j:1,start:r.start,end:r.end,date:r.date,time:r.time,durationMinutes:r.durationMinutes??60,roadExtra:fit.extra}
  }
  if(q.mode==="nearby")return nearby(r,q,Date.now(),departure(r))
  if(q.via&&r.kind==="request"){
    if(![q.from,q.via,q.to].every(x=>typeof x==="string"&&key(x)&&x.length<=50))return
    const route=[q.from,q.via,q.to].map(key)
    if(new Set(route).size!==3||route.indexOf(key(r.start))<0||route.indexOf(key(r.end))<=route.indexOf(key(r.start)))return
    q={...q,from:r.start,to:r.end}
  }
  if(
      ![q.from,q.to,q.date,q.time].every(x=>typeof x==='string'&&key(x)&&x.length<=50) ||
      !/^\d{4}-\d\d-\d\d$/.test(q.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(q.time)) return
  const path=stops(r), names=path.map(key)
  const i=names.indexOf(key(q.from)), j=names.indexOf(key(q.to))
  if (i<0 || j<=i || !seatsLeft(r,i,j)) return
  const times=[0,...(r.via?[r.viaMinutes]:[]),...(r.via2?[r.via2Minutes]:[]),r.durationMinutes??60]
  if (!Number.isInteger(times[i]) || !Number.isInteger(times[j])) return
  const pickup=departure(r)+times[i]*60000
  const local=new Date(pickup+19800000).toISOString()
  if (local.slice(0,10)!==q.date || !(Math.abs(pickup-departure(q))<=30*60000)) return
  return {i,j,start:path[i],end:path[j],date:q.date,time:local.slice(11,16),
    durationMinutes:times[j]-times[i]}
}

const alias=({gid,co,type})=>({gid,co,type,name:'Community member'})
export function privateBoard(board,q,hosted=false) {
  const rides=[]
  const responding=new Set(board.rides.filter(r=>r.joined&&r.parentRide&&!r.past).map(r=>r.parentRide))
  const member=groups(board.me).some(g=>g.gid===q?.gid)&&
    board.memberships.find(l=>l.mine&&l.gid===q?.gid)?.status==='Confirmed'&&
    board.directory.some(g=>g.id===q?.gid&&g.status==='Approved')
  const ranked=q?.mode==="nearby"||typeof q?.date==="string"&&typeof q.time==="string"&&!q.mode
  const candidates=[]
  const compare=q?.mode==="nearby"?(a,b)=>a.areaKm-b.areaKm||departure(a)-departure(b)||String(a.id).localeCompare(String(b.id)):ranked?comparePickup(q):null
  for (const r of board.rides) {
    if (r.mine||r.joined) {
      const own={...r}
      if (own.occupied) {
        own.fullyBooked=own.occupied.reduce((sum,[i,j])=>sum+j-i,0)===(stops(r).length-1)*(r.capacity??1)
        own.partlyBooked=!own.fullyBooked&&own.occupied.length>0
        delete own.occupied
      }
      if (r.mine&&r.peer&&r.status!=='Confirmed') own.peer=alias(r.peer)
      if (!r.mine&&r.status!=='Confirmed') {
        const {id,kind,vehicle,cost,revision,status,pendingUntil,past,date,time,durationMinutes}=r
        rides.push({id,kind,vehicle,cost,revision,...(r.seats?{seats:r.seats}:{}),status,pendingUntil,past,date,time,durationMinutes,
          p:alias(r.p),joined:true,mine:false,limit:0,start:r.from||'Pickup',end:r.to||'Destination'})
      } else rides.push(own)
      continue
    }
    if(hosted&&r.kind==="offer"&&!r.reviewed)continue
    if (!member||r.status||r.parentRide||responding.has(r.id)||(!ranked&&candidates.length>=20)) continue
    const match=segment(r,q)
    if (!match) continue
    const {id,kind,vehicle,cost,revision}=r
    const {start,end,date,time,durationMinutes}=match
    const candidate={id,kind,vehicle,cost,revision,start,end,date,time,durationMinutes,
      p:alias(r.p),limit:0,mine:false,joined:false,past:false,
      ...(r.reviewed?{reviewed:true}:{}),
      ...(match.roadExtra!=null?{roadExtra:match.roadExtra,...q[roadMatches].get(id).approach}:{}),
      ...(r.instant?{instant:true}:{}),
      ...(r.kind==="offer"?{available:seatsLeft(r,match.i,match.j)}:{}),
      ...(q.mode==="nearby"?{nearby:true,fixAt:q.fixAt,areaKm:areaBand(r,q)}:{}),
      ...(r.foldingSpace?{foldingSpace:true}:{}),
      partial:start!==r.start||end!==r.end,detourMinutes:r.detourMinutes}
    // Retain only the best 20 eligible legs even on a large board.
    if(!ranked){candidates.push(candidate);continue}
    let at=candidates.length
    while(at&&compare(candidate,candidates[at-1])<0)at--
    if(at<20)candidates.splice(at,0,candidate)
    if(candidates.length>20)candidates.pop()
  }
  return {...board,rides:[...rides,...candidates]}
}

export function privateView(s,u,admin,safety,q) {
  return privateBoard(view(s,u,admin,safety),q)
}

// Keep the listing open. Each response has a separate revision and deadline.
// All changes to a family of rides are committed under one database head.
export function privateUpdate(s,u,a,admin=false,safety=admin,identity) {
  const run=action=>{
    update(s,u,action,admin,safety)
    if(identity&&action.op==="apply"&&action.work==="yes")s.links.find(l=>l.gid===a.gid&&l.user===u).workMatch=true
    if(identity&&action.op==="member"&&action.status==="Confirmed")s.links.find(l=>l.id===a.lid).checkedAt=Date.now()
  }
  const r=s.rides.find(x=>x.id===a.id)
  if(identity)enforceReview(s,u,a,r,identity)
  if(a.op==="join"||a.op==="approve")requireThat(r&&!blocked(s,r.owner,a.op==="join"?u:r.guest))
  if(safetyOps.includes(a.op)){
    const visible=a.op==="blockMember"&&privateBoard(view(s,u,admin,safety),a.query,!!identity).rides.some(x=>x.id===a.id)
    return safetyAction(s,u,a,r,safety,visible)
  }
  if (a.op==='post') {
    requireThat(a.limit===0,'Choose one community only.')
    if(a.capacity!==undefined)allowedSeats(a.capacity,a.kind==="offer"&&a.vehicle==="Car"?4:1)
    if(a.instant)requireThat(a.instant===true&&a.kind==="request"&&a.allowNearby===true&&
      (a.weeks??1)===1&&departure(a)>Date.now()&&departure(a)<=Date.now()+600000,
      "Use a public pickup pin and a pickup window of up to ten minutes.")
    const dates=datesFor(a.date,a.weeks)
    if(dates.length>1){
      // Validate every occurrence before committing any. A failed date leaves
      // both demo state and the D1 transaction unchanged.
      const draft=structuredClone(s)
      for(const date of dates)privateUpdate(draft,u,{...a,date,weeks:1},admin,safety,identity)
      Object.assign(s,draft)
      return
    }
    if(a.foldingSpace)requireThat(a.foldingSpace===true&&a.kind==="offer"&&a.vehicle==="Car","Only car offers can declare folded wheelchair space.")
    if(a.allowRouting)requireThat(a.allowRouting===true&&a.kind==="request"&&a.vehicle!=="Bike"&&a.pins?.[0]&&a.pins[1],"Choose two public pins for road matching.")
    if(a.allowNearby)requireThat(a.allowNearby===true&&a.kind==='request'&&a.pins?.[0],'Choose a public pickup pin for nearby requests.')
    requireThat(!s.rides.some(x=>!x.archived&&x.owner===u&&x.date===a.date&&x.time===a.time&&
      key(x.start)===key(a.start)&&key(x.end)===key(a.end)),'You already posted this trip. Check My rides.')
  }
  if (a.op==='reportRide') {
    requireThat(privateBoard(view(s,u,admin,safety),a.query,!!identity).rides.some(x=>x.id===a.id))
  }
  if (a.op==='join') {
    const match=r&&segment(r,a.query)
    requireThat(match&&!r.parentRide&&!r.guest&&!r.archived&&r.p.gid===a.activeId&&
      match.start===a.from&&match.end===a.to&&departure(r)>Date.now()&&
      (r.revision||0)===a.revision)
    requireThat(s.rides.filter(x=>x.guest===u&&!x.archived&&x.status==='Pending'&&x.pendingUntil>Date.now()).length<5,
      'You have five open responses. Withdraw one before responding again.')
    requireThat(!s.rides.some(x=>x.parentRide===r.id&&!x.archived&&x.guest===u&&
      (x.status==='Confirmed'||x.pendingUntil>Date.now())),'You already responded to this trip.')
    const {i,j,...trip}=match
    const seats=allowedSeats(a.seats===undefined?1:a.seats,seatsLeft(r,i,j))
    const child={id:crypto.randomUUID(),parentRide:r.id,seats,legs:[i,j],owner:r.owner,p:r.p,
      vehicle:r.vehicle==="Either"&&["Bike","Car"].includes(a.query.vehicle||a.vehicle)?(a.query.vehicle||a.vehicle):r.vehicle,
      cost:r.cost,kind:r.kind,limit:0,...trip,
      ...(r.foldingSpace?{foldingSpace:true}:{}),
      point:i===0?r.point:trip.start,...(r.pins?{pins:[r.pins[i],r.pins[j]]}:{})}
    s.rides.unshift(child)
    run({...a,id:child.id,revision:0})
    child.pendingUntil=Math.min(child.pendingUntil,departure(r))
    for (const f of s.flags) {
      if (f.rideId===r.id&&f.kind==='ride'&&f.status!=='Resolved'&&f.user!==u)
        f.excluded=[...new Set([...(f.excluded||[]),u])]
    }
    return child
  }
  if (a.op==='approve' && r) {
    requireThat(r.peer?.gid===r.p.gid,'This response is outside your community.')
    if (r.parentRide) {
      const parent=s.rides.find(x=>x.id===r.parentRide)
      requireThat(parent&&!parent.archived&&parent.owner===u&&departure(parent)>Date.now()&&
        segment(parent,{gid:r.p.gid,kind:r.kind,from:r.start,to:r.end,date:r.date,time:r.time}))
      requireThat(!s.rides.some(x=>!x.archived&&x.status==='Confirmed'&&x.parentRide!==parent.id&&
        [x.owner,x.guest].includes(u)&&overlaps(x,parent)),'A confirmed ride conflicts with this trip.')
      // Passengers who have blocked each other cannot share an overlapping leg.
      requireThat(!s.rides.some(x=>x.parentRide===parent.id&&!x.archived&&x.status==="Confirmed"&&
        x.legs[0]<r.legs[1]&&r.legs[0]<x.legs[1]&&blocked(s,x.guest,r.guest)))
      allowedSeats(r.seats??1,seatsLeft(parent,...r.legs))
      run(a)
      parent.occupied=[...(parent.occupied||[]),...reserved(r)]
      parent.revision=(parent.revision||0)+1
      return
    }
  }
  if (a.op==='cancel'&&r?.parentRide) requireThat(r.status==='Confirmed','Decline this response instead.')
  const release=r?.parentRide&&r.status==='Confirmed'&&['leave','cancel'].includes(a.op)
  run(a)
  if(a.op==="post"&&a.allowRouting===true)s.rides[0].allowRouting=true
  if(a.op==="post"&&a.capacity>1)s.rides[0].capacity=a.capacity
  if(a.op==="post"&&a.instant===true)s.rides[0].instant=true
  if (a.op==="post"&&a.foldingSpace===true)s.rides[0].foldingSpace=true
  if (a.op==="post"&&a.allowNearby===true)s.rides[0].allowNearby=true
  if (release) {
    const parent=s.rides.find(x=>x.id===r.parentRide)
    if (parent) {
      parent.occupied=s.rides.filter(x=>x.parentRide===parent.id&&!x.archived&&x.status==="Confirmed").flatMap(reserved)
      parent.revision++
    }
  }
  if (!['post','leave','cancel'].includes(a.op)) {
    // Membership changes may withdraw a passenger via reconcile().
    const booked=new Map()
    for(const x of s.rides)if(x.parentRide&&!x.archived&&x.status==='Confirmed'){
      if(!booked.has(x.parentRide))booked.set(x.parentRide,[])
      booked.get(x.parentRide).push(...reserved(x))
    }
    for(const x of s.rides)if(x.occupied&&x.occupied.length!==(booked.get(x.id)?.length||0)){
      x.occupied=booked.get(x.id)||[]
      x.revision++
    }
  }
  if (a.op==='cancel'&&r&&!r.parentRide) {
    for (const child of s.rides.filter(x=>x.parentRide===r.id&&!x.archived&&x.status==='Pending')) {
      run({op:'cancel',id:child.id,revision:child.revision})
    }
  }
}
