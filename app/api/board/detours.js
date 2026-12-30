import {departure} from "../../model.js"
import {metres} from "../../geo.js"
import {plan} from "../maps/provider.js"
import {roadMatches} from "../../private-board.js"

// Compare progress along actual road geometry, including long intercity legs.
// An ambiguous loop is unsuitable for automatic pickup ordering.
function nearest(pin,path){
  let distance=Infinity,at=0,travelled=0,ambiguous=false
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],length=metres(a,b)
    if(!length)continue
    const scale=Math.cos(pin[0]*Math.PI/180)
    const x=(b[1]-a[1])*scale,y=b[0]-a[0]
    const f=Math.max(0,Math.min(1,((pin[1]-a[1])*scale*x+(pin[0]-a[0])*y)/(x*x+y*y)))
    const d=metres(pin,[a[0]+f*y,a[1]+f*(b[1]-a[1])])
    const pos=travelled+f*length
    if(d<distance-1){distance=d;at=pos;ambiguous=false}
    else if(Math.abs(d-distance)<=1&&Math.abs(at-pos)>200)ambiguous=true
    travelled+=length
  }
  return ambiguous||distance>5000?null:at
}

export async function detours(board,q,route,id){
  const fits=new Map()
  // This symbol is server-only and cannot be supplied through request JSON.
  q[roadMatches]=fits
  if(q.kind!=="request"||q.vehicle!=="Car"||![5,10,15].includes(q.cap)||
    !Array.isArray(q.pins)||q.pins.length!==2||typeof q.date!=="string"||typeof q.time!=="string"||
    !board.memberships.some(l=>l.mine&&l.gid===q.gid&&l.status==="Confirmed")||
    !board.directory.some(g=>g.id===q.gid&&g.status==="Approved"))return
  const candidates=board.rides.filter(r=>(!id||id===r.id)&&r.allowRouting===true&&r.p.gid===q.gid&&
    !r.mine&&!r.joined&&!r.status&&!r.parentRide&&!r.occupied?.length&&r.kind==="request"&&
    r.vehicle!=="Bike"&&r.pins?.[0]&&r.pins[1]&&departure(r)>Date.now()&&
    Math.abs(departure(r)-departure(q))<=1800000)
  if(!candidates.length)return
  const base=plan({op:"route",points:q.pins})
  const direct=await route(base)
  const ordered=candidates.sort((a,b)=>departure(a)-departure(b)).filter(r=>{
    const from=nearest(r.pins[0],direct.legs[0]),to=nearest(r.pins[1],direct.legs[0])
    return from!==null&&to!==null&&to>from
  })
  await Promise.all(ordered.slice(0,3).map(async r=>{
    const full=[base.points[0],...r.pins,base.points[1]]
    const points=full.filter((p,i)=>!i||metres(full[i-1],p)>=1)
    const via=points.length===2?direct:await route(plan({op:"route",points}))
    const extra=Math.ceil((via.seconds-direct.seconds)/60)
    if(extra<0||extra>q.cap||!Number.isInteger(extra))return
    // Never use the whole route as an estimate for reaching the passenger.
    const leg=via.firstLeg
    const approach=metres(full[0],full[1])<1?{pickupKm:0,pickupMinutes:0}:
      leg?{pickupKm:Math.ceil(leg.metres/1000),pickupMinutes:Math.ceil(leg.seconds/60)}:undefined
    fits.set(r.id,{extra,revision:r.revision,approach})
  }))
}
