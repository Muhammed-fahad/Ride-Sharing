import {metres} from "./geo.js"
export const radii=[1,2,5]
export function areaPoint(point){
  return point.map(n=>Number(n.toFixed(2)))
}
// No device coordinates are written into a ride. A submitted location is
// a search preference, never evidence of membership or physical presence.
export function areaBand(r,q){
  const distance=metres(areaPoint(q.area),r.pins[0])
  return radii.find(km=>distance<=km*1000)
}
export function nearby(r,q,now,start){
  const p=q.area
  if(r.kind!=="request"||!r.allowNearby||!r.pins?.[0]||r.occupied?.length||
    !Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>90||Math.abs(p[1])>180||
    !Number.isSafeInteger(q.fixAt)||q.fixAt>now+1000||q.fixAt<=now-45000||
    !radii.includes(q.radius)||!["Bike","Car"].includes(q.vehicle)||
    (r.vehicle!=="Either"&&r.vehicle!==q.vehicle)||start<=now||start>now+3600000)return
  if(!(areaBand(r,q)<=q.radius))return
  return {i:0,j:1,start:r.start,end:r.end,date:r.date,time:r.time,durationMinutes:r.durationMinutes??60}
}
