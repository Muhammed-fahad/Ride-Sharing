// Pickup codes are issued to the driver for this segment only. The passenger
// must still confirm boarding. Never use a sign-in challenge for a pickup.
export const progressOps=["arrive","board","finish","renewPickup","noShow"]
export const maxAttempts=5
export function pickupDeadline(r,start){
  if(!Number.isFinite(r.codeIssuedAt))return 0
  // Previously issued codes retain their original deadline.
  const normal=r.codeIssuedAt+600000
  const until=r.pickupGrace?Math.max(normal,start+300000):normal
  return Math.min(start+r.durationMinutes*60000,until)
}
export function canReportAbsence(r,driver,now,start){
  return r?.parentRide && r.status==="Confirmed" && !r.archived && !r.finishedAt && !r.boardedAt &&
    now>=start+300000 && now<start+r.durationMinutes*60000+900000 &&
    (r.arrivedAt ? now>=r.arrivedAt+300000 : !driver)
}
export function progress(ride,driver,now,start){
  if(!ride?.parentRide||ride.status!=="Confirmed"||ride.archived)return null
  if(ride.noShowAt)return {label:"Pickup missed",hint:"This trip ended without boarding."}
  if(ride.finishedAt)return {label:"Completed"}
  if(ride.boardedAt)return driver
    ? {label:"In progress",op:"finish",button:"Complete trip"}
    : {label:"In progress",hint:"Your driver will mark the trip complete."}
  const end=start+ride.durationMinutes*60000
  if(!Number.isFinite(end)||now>=end)return {label:"Pickup window ended"}
  if(now<start-900000)return {label:"Confirmed",hint:"Arrival opens 15 minutes before pickup."}
  if(ride.arrivedAt){
    if(now>=pickupDeadline(ride,start)||ride.codeAttempts>=maxAttempts)return driver
      ? {label:"Pickup code expired",op:"renewPickup",button:"Get new pickup code"}
      : {label:"Pickup code expired",hint:"Ask the driver for a new pickup code at the meeting point."}
    return driver
      ? {label:"At pickup",hint:"Show this pickup code to the passenger in person. Never share a sign-in code."}
      : {label:"At pickup",op:"board",button:"I’m on board",hint:"Enter the driver’s pickup code only after boarding. Never enter your SMS sign-in code here."}
  }
  return driver
    ? {label:"Confirmed",op:"arrive",button:"I’m at pickup"}
    : {label:"Confirmed",hint:"Waiting for your driver to mark arrival."}
}
