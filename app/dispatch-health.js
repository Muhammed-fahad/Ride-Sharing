// Strictly local, coarse outcomes. Never attach a ride, account, route or exception.
export const outcomes=Object.freeze(["retry","recovered","stopped","access_lost","new","reopened","browser","in_app","offline","empty_search","matched_search"])
const signals=new Set(outcomes)
export function dispatchSignal(signal){
  if(!signals.has(signal))return
  try{ console.info(JSON.stringify({event:"wayfolk.dispatch",signal})) }catch{ /* optional diagnostics */ }
}

export function retryDelay(attempt,status){
  if(!Number.isInteger(attempt)||attempt<1||attempt>3)return null
  if(status!==0&&status!==408&&!(status>=500&&status<=599))return null
  return 2000*2**(attempt-1)
}

export async function allowAlerts(api){
  try{
    if(api?.permission==="default")return await api.requestPermission()==="granted"
    return api?.permission==="granted"
  }catch{return false}
}

export function showAlert(api){
  try{
    if(api?.permission!=="granted")return null
    return new api("Wayfolk",{
      body:"Matching requests available. Check Drive when parked.",
      tag:"wayfolk-drive",silent:true
    })
  }catch{return null}
}

// Operator-enabled diagnostics in this tab only. Never include a query or count.
export function searchOutcome(rides) {
  try {
    if (sessionStorage.getItem("wayfolk-search-diagnostics") !== "on") return
    dispatchSignal(rides.some(r=>!r.mine&&!r.joined) ? "matched_search" : "empty_search")
  } catch { /* Storage or console access must never interrupt a search. */ }
}
