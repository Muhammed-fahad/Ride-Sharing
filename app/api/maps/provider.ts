type Point=[number,number]
type Lookup={op:string;text?:string;points?:unknown[]}
type Job={points?:Point[];path:string;params:Record<string,string|number>}
type Metric={distance:number;time:number}
type Feature={geometry:{type:string;coordinates:Point[][]};properties:Metric & {legs?:Metric[]}}
type Place={lat:number;lon:number;name?:string;address_line1?:string;city?:string;formatted:string;country_code:string}
import {coarsePoint,metres} from "../../geo.js"

function stop(p:unknown):Point{
  if(!Array.isArray(p)||p.length!==2)throw Error()
  return coarsePoint(p[0],p[1]) as Point
}
export function plan(input:Lookup):Job{
  if(input.op==="suggest" && typeof input.text==="string"){
    const text=input.text.trim()
    if(text.length>=3&&text.length<=80&&!/[\x00-\x1f]/.test(text))
      return {path:"geocode/autocomplete",params:{text,format:"json",limit:5,filter:"countrycode:in"}}
  }
  if(input.op==="landmarks"&&input.points?.length===1&&Array.isArray(input.points)){
    const [lat,lon]=stop(input.points[0])
    return {path:"places",params:{categories:"public_transport,catering.cafe",filter:`circle:${lon},${lat},600`,bias:`proximity:${lon},${lat}`,limit:5}}
  }
  if(input.op==="walk"&&Array.isArray(input.points)&&input.points.length===2){
    const points=input.points.map(stop)
    const gap=metres(points[0],points[1])
    if(gap<1||gap>10000)throw Error()
    return {path:"routing",points,params:{waypoints:points.map(p=>p.join(",")).join("|"),mode:"walk",format:"geojson"}}
  }
  if(input.op==="route"&&Array.isArray(input.points)&&input.points.length>=2&&input.points.length<=4){
    const points=input.points.map(stop)
    if(points.some((p,i)=>i&&metres(points[i-1],p)<1))throw Error()
    return {path:"routing",points,params:{waypoints:points.map(p=>p.join(",")).join("|"),mode:"drive",traffic:"approximated",format:"geojson"}}
  }
  throw Error()
}
export function normalize(job:Job,body:{results:Place[];features:Feature[]}){
  const stops=job.points
  if(!stops){
    const places=[]
    const rows=job.path==="places"?body.features.map(f=>f.properties as unknown as Place):body.results
    for(const row of rows.slice(0,5)){
      if (!row || !Number.isFinite(row.lat) || !Number.isFinite(row.lon) ||
          Math.abs(row.lat)>90 || Math.abs(row.lon)>180) continue
      const name=[row.name||row.address_line1,row.city].filter(Boolean).join(", ").slice(0,50)
      if(name&&typeof row.formatted==="string"&&row.country_code==="in")
        places.push({name,label:row.formatted.slice(0,160),point:stop([row.lat,row.lon])})
    }
    return {places}
  }
  const {geometry,properties:{distance,time}}=body.features[0]
  if(!Number.isFinite(distance)||!Number.isFinite(time)||distance<=0||time<=0||geometry.type!=="MultiLineString"||
     geometry.coordinates.length!==stops.length-1)throw Error()
  const legs=geometry.coordinates.map((leg,i)=>{
    if(leg.length<2||leg.length>15000)throw Error()
    const points=leg.map(([lon,lat])=>{coarsePoint(lat,lon);return [lat,lon]})
    const tolerance=job.params.mode==="walk"?80:500
    if(metres(points[0],stops[i])>tolerance||metres(points.at(-1),stops[i+1])>tolerance)throw Error()
    return points
  })
  if(job.params.mode==="walk")return {minutes:Math.ceil(time/60),distance:Math.ceil(distance)}
  const metrics=body.features[0].properties.legs
  const first=Array.isArray(metrics)&&metrics.length===legs.length&&metrics[0]
  const valid=first&&Number.isFinite(first.distance)&&first.distance>0&&first.distance<=distance&&
    Number.isFinite(first.time)&&first.time>0&&first.time<=time
  return {legs,...(valid?{firstLeg:{metres:first.distance,seconds:first.time}}:{}),seconds:time,km:(distance/1000).toFixed(1),minutes:Math.ceil(time/60)}
}
export async function provider(job:Job,key:string,request=fetch){
  const operation=job.path==="places"?"landmarks":job.params.mode==="walk"?"walk":job.points?"route":"suggest"
  let outcome="network"
  const started=Date.now()
  try {
  const params=new URLSearchParams({...Object.fromEntries(Object.entries(job.params).map(([k,v])=>[k,String(v)])),apiKey:key.trim()})
  const res=await request("https://api.geoapify.com/"+(job.path==="places"?"v2/":"v1/")+job.path+"?"+params,{
    redirect:"error",signal:AbortSignal.timeout(6000),cache:"no-store"})
  if(!res.ok){
    outcome=[401,403].includes(res.status)?"access_denied":res.status===429?"rate_limit":"upstream"
    throw Error()
  }
  outcome="invalid_response"
  if(Number(res.headers.get("content-length"))>1500000)throw Error()
  const body=await res.json<Parameters<typeof normalize>[1]>()
  const data=normalize(job,body)
  outcome=data.places?.length===0?"empty":"ok"
  return data
  } finally {
    try {console.info(JSON.stringify({event:"wayfolk.maps",operation,outcome,durationMs:Math.max(0,Date.now()-started)}))} catch {}
  }
}
