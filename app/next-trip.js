import {bookingState} from "./booking-status.js"
import {departure} from "./model.js"

// Only an authenticated participant's current community may supply a shortcut.
// Don't copy contact details, addresses, codes or pins into the summary.
export function nextTrip(rides,gid,now){
  if(!gid||!Number.isFinite(now))return null
  let best=null
  for(const ride of rides){
    if(!ride.id||(!ride.mine&&!ride.joined)||ride.p?.gid!==gid||
      ride.archived||ride.finishedAt||ride.noShowAt)continue
    const start=departure(ride)
    if(!Number.isFinite(start))continue
    let rank,deadline,label
    if(ride.status==="Pending"){
      deadline=Math.min(start,ride.pendingUntil)
      if(!Number.isFinite(deadline)||deadline<=now)continue
      rank=2
      label=ride.mine?"Review request":"Awaiting approval"
    }else if(ride.status==="Confirmed"&&ride.parentRide){
      const state=bookingState(ride,now)
      if(state.bucket==="History"||start>now+86400000)continue
      rank=ride.boardedAt?0:state.bucket==="Active trips"?1:3
      deadline=start
      label=state.status
    }else continue
    if(best&&(best.rank<rank||best.rank===rank&&best.deadline<=deadline))continue
    best={id:ride.id,label,rank,deadline,start,from:ride.from||ride.start,to:ride.to||ride.end}
  }
  return best
}
