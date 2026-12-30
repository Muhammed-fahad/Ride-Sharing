import {departure} from "./model.js"
import {progress} from "./trip-progress.js"

export const isDriver=r=>r.kind==="offer"?!!r.mine:!!r.joined
export function otherMember(r){
  if(r.status!=="Confirmed"||!r.parentRide||(!r.mine&&!r.joined))return null
  const member=r.mine?r.peer:r.p
  return member?{name:member.name,co:member.co,role:isDriver(r)?"Passenger":"Driver"}:null
}
export function bookingState(r,now){
  const start=departure(r)
  const phase=progress(r,isDriver(r),now,start)
  if(phase){
    const ended=!!r.finishedAt||!!r.noShowAt||phase.label==="Pickup window ended"
    return {status:phase.label,bucket:ended?"History":r.boardedAt||now>=start-900000?"Active trips":"Upcoming",
      step:ended&&!r.boardedAt?null:r.finishedAt?4:r.boardedAt?3:r.arrivedAt?2:1}
  }
  if(r.past||now>=start||r.status==="Expired"||r.status==="Pending"&&r.pendingUntil<=now)
    return {bucket:"History",status:r.status==="Pending"||r.status==="Expired"?"Expired":"Departed"}
  if(r.status==="Pending")return {bucket:"Pending",status:r.mine?"Pending · Review":"Pending · Awaiting approval",step:0}
  return {bucket:"Listings",status:r.fullyBooked?"Booked":r.partlyBooked?"Partly booked":"Open"}
}
export function dashboard(rides,now){
  const groups=["Active trips","Pending","Upcoming","Listings","History"].map(title=>({title,rows:[]}))
  for(const ride of rides){
    if(!ride.mine&&!ride.joined)continue
    const state=bookingState(ride,now)
    groups.find(g=>g.title===state.bucket).rows.push({ride,...state})
  }
  for(const {title,rows} of groups){
    const at=r=>title==="Pending"?r.pendingUntil:departure(r)
    rows.sort((a,b)=>(title==="History"?-1:1)*(at(a.ride)-at(b.ride)))
  }
  return groups.filter(g=>g.rows.length)
}
