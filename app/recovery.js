// Short-lived opaque references only. Checking status never resends a command.
const slot="wayfolk-unconfirmed"
const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
let fallback=[], memoryOnly=false
function list(){
  let rows=fallback
  if(!memoryOnly)try{rows=JSON.parse(sessionStorage.getItem(slot)||"[]")}catch{}
  const now=Date.now()
  return Array.isArray(rows)?rows.filter(r=>typeof r?.key==="string"&&valid.test(r.key)
    && Number.isFinite(r.until)&&r.until>now&&r.until<=now+86400000).slice(-8):[]
}
function replace(rows){
  fallback=rows.slice(-8)
  if(!memoryOnly)try{if(fallback.length)sessionStorage.setItem(slot,JSON.stringify(fallback))
    else sessionStorage.removeItem(slot)}catch{memoryOnly=true}
}
export function pendingBookings(){return list().map(r=>r.key)}
export function dismissBooking(key){replace(list().filter(r=>r.key!==key))}
export function markBooking(key,until){
  if(typeof key!=="string"||!valid.test(key)||!Number.isFinite(until)||until<=Date.now())return
  const rows=list()
  if(!rows.some(r=>r.key===key))replace([...rows,{key,until}])
}
