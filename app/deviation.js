import {metres} from "./geo.js"

// Project locally onto each short road segment, including its endpoints.
export function routeDistance(point,legs){
  let best=Infinity
  const scale=Math.cos(point[0]*Math.PI/180)
  for(const leg of legs){
    for(let i=1;i<leg.length;i++){
      const a=leg[i-1],b=leg[i]
      const x=(b[1]-a[1])*scale,y=b[0]-a[0]
      const t=Math.max(0,Math.min(1,((point[1]-a[1])*scale*x+(point[0]-a[0])*y)/(x*x+y*y||1)))
      best=Math.min(best,metres(point,[a[0]+t*y,a[1]+t*(b[1]-a[1])]))
    }
  }
  return best
}

export function checkRoute(previous,point,legs){
  if(previous?.point===point)return previous
  const distance=routeDistance(point,legs)
  if(!Number.isFinite(distance))return {point,unavailable:true}
  const far=distance>750
  return {point,far,alert:Boolean((previous?.far&&far)||(previous?.alert&&distance>300))}
}
