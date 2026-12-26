// Confirmation is the seat reservation. Progress is separate so an occupied
// segment never becomes available when the driver arrives or finishes early.
export const progressOps=["arrive","board","finish"]
export function progress(ride,driver,now,start){
  if(!ride?.parentRide||ride.status!=="Confirmed"||ride.archived)return null
  if(ride.finishedAt)return {label:"Completed"}
  if(ride.boardedAt)return driver
    ? {label:"In progress",op:"finish",button:"Complete trip"}
    : {label:"In progress",hint:"Your driver will mark the trip complete."}
  const end=start+ride.durationMinutes*60000
  if(!Number.isFinite(end)||now>=end)return {label:"Pickup window ended"}
  if(now<start-900000)return {label:"Confirmed",hint:"Arrival opens 15 minutes before pickup."}
  if(ride.arrivedAt)return driver
    ? {label:"At pickup",hint:"Waiting for the passenger to confirm boarding."}
    : {label:"At pickup",op:"board",button:"I’m on board",hint:"Confirm only after meeting your driver and boarding."}
  return driver
    ? {label:"Confirmed",op:"arrive",button:"I’m at pickup"}
    : {label:"Confirmed",hint:"Waiting for your driver to mark arrival."}
}
