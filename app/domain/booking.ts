export const HOLD_MINUTES=15
export type BookingStatus="Pending"|"Confirmed"
export interface Booking {
  revision?:number
  status?:BookingStatus
  guest?:string
  parentRide?:string
  archived?:boolean
  pendingUntil?:number
  peer?:{gid?:string}
  from?:string
  to?:string
  pickupCode?:string
  pickupGrace?:boolean
  codeIssuedAt?:number
  codeAttempts?:number
  arrivedAt?:number
}

export function hold(ride:Booking,guest:string,peer:{gid?:string},from:string,to:string,start:number,now:number){
  if(ride.status||ride.guest||ride.archived||!(start>now))throw Error("Ride no longer available.")
  Object.assign(ride,{guest,peer,from,to,status:"Pending",
    pendingUntil:Math.min(start,now+HOLD_MINUTES*60000),revision:(ride.revision??0)+1})
}

export function confirm(ride:Booking,now:number){
  if(ride.archived||ride.status!=="Pending"||!ride.guest||(ride.pendingUntil??Infinity)<=now)
    throw Error("This response is no longer pending.")
  delete ride.pendingUntil
  ride.status="Confirmed"
  ride.revision=(ride.revision??0)+1
}

// A segment is a private booking. A legacy single-seat posting reopens.
export function release(ride:Booking){
  if(ride.parentRide)ride.archived=true
  for(const k of ["guest","peer","from","to","status","pendingUntil","pickupCode",
    "pickupGrace","codeIssuedAt","codeAttempts","arrivedAt"] as const)delete ride[k]
  ride.revision=(ride.revision??0)+1
}
