import {key} from "./model.js"
import {compileTrips} from "./roads.js"

const pin=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])
  && Math.abs(p[0])<=90&&Math.abs(p[1])<=180
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const longitude=d=>((d+540)%360)-180

// Project onto the closest planned leg in a local north-up plane. Positions
// are stop index + fraction of that leg. Reject ambiguous out-and-back trips
// and points behind the origin or beyond the destination.
function progress(point,plan){
  const at=plan.findIndex(p=>same(p,point))
  if(at>=0)return at
  let shortest=Infinity,result=null
  for(let i=0;i<plan.length-1;i++){
    const a=plan[i],b=plan[i+1]
    const scale=Math.cos((a[0]+b[0])*Math.PI/360)
    const x=longitude(b[1]-a[1])*scale,y=b[0]-a[0]
    const dx=longitude(point[1]-a[1])*scale,dy=point[0]-a[0]
    const length=x*x+y*y
    if(length<1e-15)return null
    const f=Math.min(1,Math.max(0,(x*dx+y*dy)/length))
    const distance=(dx-f*x)**2+(dy-f*y)**2
    if(distance<shortest-1e-14){
      shortest=distance
      result=f>0&&f<1?i+f:null
    }else if(Math.abs(distance-shortest)<=1e-14)result=null
  }
  return result
}

export function routeFit(ride,{route,routePins,maxDetourMinutes,vehicle,graph,trips}={}){
  if(!Array.isArray(route)||route.length<2||
     ![...route,ride?.start,ride?.end].every(s=>typeof s==="string"&&key(s)))return null
  const labels=route.map(key)
  if(new Set(labels).size!==labels.length||key(ride.start)===key(ride.end))return null
  const indices=[labels.indexOf(key(ride.start)),labels.indexOf(key(ride.end))]
  if(indices.every(i=>i>=0)){
    if(indices[0]>=indices[1])return null
    // In pin-assisted mode, names alone cannot override conflicting coordinates.
    if(maxDetourMinutes>0&&routePins&&indices.some((known,end)=>{
      const point=ride.pins?.[end]
      return point!=null&&(!pin(point)||!pin(routePins[known])||!same(point,routePins[known]))
    }))return null
    return {exact:true,detourMinutes:0}
  }

  if(!Number.isInteger(maxDetourMinutes)||maxDetourMinutes<=0||
     !Array.isArray(routePins)||routePins.length!==route.length||![...routePins].every(pin)||
     !Array.isArray(ride.pins)||ride.pins.length!==2)return null

  const ordered=routePins.map((point,index)=>({point,index}))
  const positions=[]
  for(const [end,known] of indices.entries()){
    const point=ride.pins[end]
    if(known>=0){
      if(point!=null&&(!pin(point)||!same(point,routePins[known])))return null
      positions.push(known)
    }else{
      if(!pin(point))return null
      const index=progress(point,routePins)
      if(index===null)return null
      positions.push(index)
      if(!Number.isInteger(index))ordered.push({point,index})
    }
  }
  if(positions[0]>=positions[1]-1e-10)return null

  // Preserve the driver's via stop in both paths. Round only the difference
  // so even one second above the selected cap cannot slip through.
  const seconds=trips??compileTrips(graph,vehicle)
  const base=seconds(routePins)
  if(base===null||base<=0)return null
  const total=seconds(ordered.sort((a,b)=>a.index-b.index).map(p=>p.point))
  if(total===null||total<base)return null
  const detourMinutes=Math.ceil((total-base)/60)
  return detourMinutes<=maxDetourMinutes?{exact:false,detourMinutes}:null
}
