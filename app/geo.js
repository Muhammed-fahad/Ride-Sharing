// Only user-entered public stop pins may be persisted. Device fixes never enter a post.
export function coarsePoint(lat,lng) {
  if (!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)
    throw Error("Enter a valid latitude and longitude.")
  return [Number(lat.toFixed(3))||0,Number(lng.toFixed(3))||0]
}
export function publicPins(pins,count) {
  if (pins===undefined) return {}
  if (!Array.isArray(pins)||pins.length!==count) throw Error("Check the stop pins.")
  const clean=pins.map(pin=>{
    if(pin===null) return null
    if(!Array.isArray(pin)||pin.length!==2) throw Error("Check the stop pins.")
    return coarsePoint(...pin)
  })
  return clean.some(Boolean)?{pins:clean}:{}
}
export function parsePin(raw) {
  if(!raw?.trim()) return null
  if(!/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(raw))
    throw Error("Use latitude, longitude for each pin or leave it empty.")
  const [lat,lng]=raw.split(",").map(Number)
  return coarsePoint(lat,lng)
}
const rad=Math.PI/180
export function metres(a,b) {
  const h=Math.sin((a[0]-b[0])*rad/2)**2+
    Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((a[1]-b[1])*rad/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
// North-up local projection. Unwrap the date line relative to the first pin.
export function plot(pins) {
  const [lat,lng]=pins.find(Boolean)
  const points=pins.map(p=>p&&[((p[1]-lng+540)%360-180)*Math.cos(lat*rad),lat-p[0]])
  const xs=points.filter(Boolean).map(p=>p[0]), ys=points.filter(Boolean).map(p=>p[1])
  const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys)
  const scale=Math.min(254/Math.max(.001,width),110/Math.max(.001,height))
  return points.map(p=>p&&[150+(p[0]-Math.min(...xs)-width/2)*scale,80+(p[1]-Math.min(...ys)-height/2)*scale])
}
