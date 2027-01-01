import type {Leg,Ride} from "./board.ts"

type Capacity=Pick<Ride,"occupied"|"capacity"|"revision">
type Reservation={seats?:number;legs:Leg}
// Occupancy is one half-open stop interval per passenger. Existing single-seat
// records retain their original representation.
export function seatsLeft(ride:Capacity,from:number,to:number){
  let free=ride.capacity??1
  for(let leg=from;leg<to;leg++){
    const used=ride.occupied?.filter(([a,b])=>a<=leg&&leg<b).length??0
    free=Math.min(free,(ride.capacity??1)-used)
  }
  return Math.max(0,free)
}

export function allowedSeats(count:number,limit:number){
  if(!Number.isInteger(count)||count<1||count>limit)throw Error("Choose an available number of passenger seats.")
  return count
}

export function reserved(booking:Reservation):Leg[]{
  return Array(booking.seats??1).fill(booking.legs)
}

export function allocate(parent:Capacity,booking:Reservation,confirm:()=>void){
  allowedSeats(booking.seats??1,seatsLeft(parent,...booking.legs))
  const occupied=[...(parent.occupied||[]),...reserved(booking)]
  confirm()
  parent.occupied=occupied
  parent.revision=(parent.revision??0)+1
}

// Repair occupancy after withdrawal, cancellation or membership revocation.
export function reconcileSeats(rides:Ride[],forceParent?:string){
  const booked=new Map<string,Leg[]>()
  for(const x of rides)if(x.parentRide&&!x.archived&&!x.noShowAt&&x.status==="Confirmed"){
    if(!booked.has(x.parentRide))booked.set(x.parentRide,[])
    if(x.legs)booked.get(x.parentRide)!.push(...reserved({legs:x.legs,seats:x.seats}))
  }
  for(const x of rides){
    const legs=booked.get(x.id)||[]
    if((forceParent&&x.id===forceParent)||x.occupied&&x.occupied.length!==legs.length){
      x.occupied=legs
      x.revision=(x.revision??0)+1
    }
  }
}
