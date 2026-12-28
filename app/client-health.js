// Local diagnostics only. A noisy failure cannot suppress a different category.
const allowed=new Set(["render_exception","unhandled_error","unhandled_rejection","slow_render"])
const last=new Map()
const measured=new WeakSet()

export function reportClient(signal){
  if(!allowed.has(signal))return
  try{
    const now=Date.now()
    if(!Number.isFinite(now)||now-(last.get(signal)??-Infinity)<10000)return
    last.set(signal,now)
    const line=JSON.stringify({event:"wayfolk.client",signal})
    if(signal==="slow_render")console.info(line)
    else console.error(line)
  }catch{ /* Never let diagnostics interfere with recovery. */ }
}

export function installClientHealth(target){
  // Ignore the entire event, including potentially sensitive rejection reasons.
  const error=()=>reportClient("unhandled_error")
  const rejected=()=>reportClient("unhandled_rejection")
  function load(){
    try{
      // Navigation start to window load, measured once even across remounts.
      // Using the current clock after a delayed mount would overstate latency.
      if(measured.has(target))return
      const elapsed=target.performance.getEntriesByType("navigation")[0]?.loadEventStart
      if(!Number.isFinite(elapsed)||elapsed<=0)return
      measured.add(target)
      if(elapsed>=4000)reportClient("slow_render")
    }catch{ /* Missing navigation timing is an unknown measurement. */ }
  }
  const listeners=[["error",error],["unhandledrejection",rejected],["load",load]]
  function cleanup(){
    for(const [type,handler] of listeners){
      try{target.removeEventListener(type,handler)}catch{ /* best effort */ }
    }
  }
  try{
    for(const [type,handler] of listeners)target.addEventListener(type,handler)
    load()
  }catch{cleanup()}
  return cleanup
}
