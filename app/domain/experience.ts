export const targets={browser:1500,worker:300,find:30000,request:45000,offer:60000,cancel:10000} as const
export function budget(metric:keyof typeof targets,samples:number[]){
  if(samples.length<100||samples.some(x=>!Number.isFinite(x)||x<0))throw Error("Need 100 complete timings")
  const p95=[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]
  return {p95,pass:p95<targets[metric]}
}

// Keep diagnostics bounded, local to the tab and independent of the request payload.
export function markSearch(start:number,clock:Pick<Performance,"now"|"measure"|"getEntriesByName"|"clearMeasures">=performance){
  try{
    const name="wayfolk.search.rendered"
    if(clock.getEntriesByName(name,"measure").length>=200)clock.clearMeasures(name)
    clock.measure(name,{start,end:clock.now()})
  }catch{/* unsupported timing API */}
}

export function boardError(status:number,write:boolean,message?:string){
  if(status===429)return Object.assign(Error("Too many searches. Try again in a minute."),{code:"RATE_LIMITED"})
  if(status===0||status>=500)return Object.assign(Error(write?
    "Couldn’t confirm the update. Check the board or retry with the same details.":
    "Couldn’t load the board. Check your connection and try again."),{code:write?"UNKNOWN_OUTCOME":"UNAVAILABLE"})
  return Object.assign(Error(message||"Refresh the board and try again."),{code:status===409?"CONFLICT":"REJECTED"})
}
