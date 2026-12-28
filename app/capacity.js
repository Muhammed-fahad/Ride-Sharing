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
