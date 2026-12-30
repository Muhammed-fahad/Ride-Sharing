import {departure} from "./model.js"
import {soon} from "./schedule.js"

export const pickupDelta=(ride,query)=>Math.round((departure(ride)-departure(query))/60000)

// Apply only to already eligible, projected legs. Never infer a pickup from
// the private origin or introduce cost or identity into default ranking.
export function comparePickup(query){
  // Exact searches already require a single IST pickup date.
  const clock=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
  const target=clock(query.time)
  const gap=r=>Math.abs(clock(r.time)-target)
  return (a,b)=>gap(a)-gap(b)||
    Number(!!a.partial)-Number(!!b.partial)||
    (a.detourMinutes??(a.partial?Infinity:0))-(b.detourMinutes??(b.partial?Infinity:0))||
    a.durationMinutes-b.durationMinutes||a.time.localeCompare(b.time)||
    String(a.id).localeCompare(String(b.id))
}

export function adjacentWindows(query,now=Date.now()){
  const target=departure(query)
  if(!Number.isFinite(target))return []
  return [-60,60].map(minutes=>soon(target,minutes)).filter(slot=>departure(slot)>now)
}
