import {coarsePoint,metres} from "./geo.js"

// A browser cannot cancel getCurrentPosition. Ignore callbacks once the
// session closes. Keep only a rounded fix and never serialize it.
export function trackPickup(geo,onPoint,onStop,clock=Date.now,permissions=globalThis.navigator?.permissions) {
  let closed=false, previous, timer, deadline
  let permission
  function changed(){if(permission?.state==="denied")fail({code:1})}
  permissions?.query?.({name:"geolocation"}).then(status=>{
    if(closed)return
    permission=status
    permission.addEventListener("change",changed)
    changed()
  }).catch(()=>{}) // Older browsers report denial through the position callback.
  function close(){
    permission?.removeEventListener("change",changed)
    closed=true
    clearTimeout(timer)
    clearTimeout(deadline)
    previous=null
  }
  function fail(error){
    if(closed)return
    close()
    onStop(error?.code===1
      ? "Location permission denied. Allow location in your browser or choose Route Ride."
      : "No reliable location. Try again outdoors or choose Route Ride.")
  }
  function accept({coords,timestamp}){
    if(closed)return
    const age=clock()-timestamp
    if(!Number.isFinite(age)||age>15000||age< -1000||!Number.isFinite(coords?.accuracy)
      ||coords.accuracy<0||coords.accuracy>250)return fail()
    let point
    try{point=coarsePoint(coords.latitude,coords.longitude)}catch{return fail()}
    const movingFromFix=!!previous&&metres(previous,point)>180
    const moving=!previous || metres(previous,point)>80 || coords.speed>1
    previous=point
    clearTimeout(deadline)
    deadline=setTimeout(fail,50000-Math.max(age,0))
    // Budget ten seconds for acquisition plus ten for delivery before the 45s expiry.
    const refresh=Math.min(moving?12000:25000,25000-Math.max(age,0))
    timer=setTimeout(locate,refresh)
    onPoint(point,timestamp,coords.speed>1.5 || movingFromFix)
  }
  function locate(){
    if(closed)return
    try{geo.getCurrentPosition(accept,fail,{maximumAge:0,timeout:10000,enableHighAccuracy:false})}
    catch{fail()}
  }
  deadline=setTimeout(fail,12000)
  locate()
  return close
}
