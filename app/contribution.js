// The posted amount is a reference, never a payment authorization.
export function contribution({kind,cost,seats=1,noShowAt}) {
  if(!["offer","request"].includes(kind)||!Number.isInteger(cost)||cost<0||cost>999||
     !Number.isInteger(seats)||seats<1||seats>4) return null
  const budget=kind==="request"
  return {budget,seats,unit:cost,total:cost*(budget?1:seats),missed:Boolean(noShowAt)}
}

export function referenceText(q) {
  if(!q)return "Amount unavailable"
  if(q.missed)return "Pickup missed · No charge through Wayfolk"
  return q.budget ? "Passenger budget · ₹"+q.total :
    "Listed share · ₹"+q.unit+" × "+q.seats+(q.seats===1?" seat":" seats")+" = ₹"+q.total
}

// A planning suggestion only. Scope to ordered, rounded public stops.
// Avoid silently clipping long journeys to the editor's monetary limit.
export function driveQuote(points,result){
  const km=Number(result?.km),minutes=result?.minutes
  if(!Array.isArray(points)||points.length<2||points.length>4||
    !points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
    !Number.isFinite(km)||km<=0||!Number.isInteger(minutes)||minutes<1||minutes>1440)return null
  const amount=Math.max(5,Math.round(km*3/5)*5)
  return {key:JSON.stringify(points),km,minutes,amount:amount<=999?amount:null}
}
