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
