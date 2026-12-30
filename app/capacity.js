// Occupancy is one half-open stop interval per passenger. Existing single-seat
// records retain their original representation.
export function seatsLeft(ride,from,to){
  let free=ride.capacity??1
  for(let leg=from;leg<to;leg++){
    const used=ride.occupied?.filter(([a,b])=>a<=leg&&leg<b).length??0
    free=Math.min(free,(ride.capacity??1)-used)
  }
  return Math.max(0,free)
}

export function allowedSeats(count,limit){
  if(!Number.isInteger(count)||count<1||count>limit)throw Error("Choose an available number of passenger seats.")
  return count
}

export function reserved(booking){
  return Array(booking.seats??1).fill(booking.legs)
}

export function allocate(parent,booking,confirm){
  allowedSeats(booking.seats??1,seatsLeft(parent,...booking.legs))
  const occupied=[...(parent.occupied||[]),...reserved(booking)]
  confirm()
  parent.occupied=occupied
  parent.revision=(parent.revision??0)+1
}

// Repair occupancy after withdrawal, cancellation or membership revocation.
export function reconcileSeats(rides,forceParent){
  const booked=new Map()
  for(const x of rides)if(x.parentRide&&!x.archived&&x.status==="Confirmed"){
    if(!booked.has(x.parentRide))booked.set(x.parentRide,[])
    booked.get(x.parentRide).push(...reserved(x))
  }
  for(const x of rides){
    const legs=booked.get(x.id)||[]
    if((forceParent&&x.id===forceParent)||x.occupied&&x.occupied.length!==legs.length){
      x.occupied=legs
      x.revision=(x.revision??0)+1
    }
  }
}
