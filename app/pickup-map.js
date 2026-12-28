import {coarsePoint,parsePin} from "./geo.js"

// Local north-up equirectangular view. The displayed scale is approximate
// and measured at the centre. The coordinate grid uses rounded public pins.
export const widths=[32000,16000,8000,4000,2000,1000]
const metresPerDegree=6371000*Math.PI/180
const longitudeScale=lat=>metresPerDegree*Math.max(0.00001,Math.cos(lat*Math.PI/180))
function wrap(lng){return ((lng+180)%360+360)%360-180}
export function offset(point,lat,lng){
  return coarsePoint(Math.max(-90,Math.min(90,point[0]+lat)),wrap(point[1]+lng))
}

export function projection(centre,zoom){
  const [lat,lng]=coarsePoint(...centre)
  const width=widths[zoom]
  if(!width)throw Error("Unknown map zoom")
  // Near a pole shrink the map width to avoid repeating the globe.
  const xSpan=Math.min(120,width/longitudeScale(lat))
  const distance=xSpan*longitudeScale(lat)
  const ySpan=distance/metresPerDegree*2/3
  function screen(point){
    return [.5+wrap(point[1]-lng)/xSpan,.5+(lat-point[0])/ySpan]
  }
  function position(x,y){
    if(![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))return null
    const latitude=lat+(.5-y)*ySpan
    if(Math.abs(latitude)>90)return null
    return coarsePoint(latitude,wrap(lng+(x-.5)*xSpan))
  }
  function pan(x,y){
    return offset(centre,-y*ySpan*.3,x*xSpan*.3)
  }
  return {screen,position,pan,scale:Math.round(distance/4)}
}

export function readMapPin(raw){
  try{return parsePin(raw)}catch{return null}
}

export function mapLandmarks(rows){
  const valid=[],seen=new Set()
  for(const row of rows||[]){
    if(typeof row?.name!=="string"||!row.name.trim()||!Array.isArray(row.point)||row.point.length!==2)continue
    let point
    try{point=coarsePoint(...row.point)}catch{continue}
    const name=row.name.trim(),id=JSON.stringify([name,point])
    if(!seen.has(id)){valid.push({name,point});seen.add(id)}
  }
  return valid
}
