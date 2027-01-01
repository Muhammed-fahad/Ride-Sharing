import type {Ride} from "./board.ts"
// Pickup codes are issued to the driver for this segment only. The passenger
// must still confirm boarding. Never use a sign-in challenge for a pickup.
export const progressOps=["arrive","board","finish","renewPickup","noShow"]
export const maxAttempts=5
export function pickupDeadline(r:Ride,start:number){
  if(r.codeIssuedAt===undefined||!Number.isFinite(r.codeIssuedAt))return 0
  // Previously issued codes retain their original deadline.
  const normal=r.codeIssuedAt+600000
  const until=r.pickupGrace?Math.max(normal,start+300000):normal
  return Math.min(start+r.durationMinutes*60000,until)
}
export function canEndBeforeBoarding(r:Ride,now:number,start:number){
  return !!r.parentRide && r.status==="Confirmed" && !r.archived && !r.boardedAt && !r.finishedAt &&
    now < start+r.durationMinutes*60000
}
export function canReportAbsence(r:Ride,driver:boolean,now:number,start:number){
  return r?.parentRide && r.status==="Confirmed" && !r.archived && !r.finishedAt && !r.boardedAt &&
    now>=start+300000 && now<start+r.durationMinutes*60000+900000 &&
    (r.arrivedAt ? now>=r.arrivedAt+300000 : !driver)
}
export function progress(ride:Ride,driver:boolean,now:number,start:number){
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
    if(now>=pickupDeadline(ride,start)||(ride.codeAttempts??0)>=maxAttempts)return driver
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

type Operation="arrive"|"board"|"finish"|"renewPickup"|"noShow"
type Step={op:Operation;revision:number;pickupCode?:string}
function check(ok:unknown,message:string):asserts ok {
  if(!ok)throw Error(message)
}

// Only the owning application service emits a notice. Failed pickup attempts
// consume an attempt and revision without generating a boarding event.
export function advance(r:Ride,a:Step,u:string,now:number,start:number){
  check(r.guest && r.peer?.gid===r.p.gid && (r.owner===u||r.guest===u),'This trip is unavailable.')
  check(a.revision===r.revision,'This trip changed. Refresh My rides.')
  const driver=r.kind==='offer'?r.owner:r.guest
  const step=progress(r,driver===u,now,start)
  check(a.op==="noShow"?canReportAbsence(r,driver===u,now,start):step?.op===a.op,'This step is unavailable. Check the trip time and current status.')
  if(a.op==="arrive"||a.op==="renewPickup"){
   const random=new Uint32Array(1)
   do {crypto.getRandomValues(random)} while(random[0]>=4294000000)
   r.pickupCode=String(random[0]%1000000).padStart(6,"0")
   r.pickupGrace=now<start
   r.codeIssuedAt=now
   r.codeAttempts=0
  }
  if(a.op==="board"){
   check(typeof a.pickupCode==="string"&&/^\d{6}$/.test(a.pickupCode),"Enter the six-digit pickup code.")
   if(a.pickupCode!==r.pickupCode){
    r.codeAttempts=(r.codeAttempts??0)+1
    if(r.codeAttempts>=maxAttempts)delete r.pickupCode
    r.revision=(r.revision??0)+1
    return null
   }
  }
  if(a.op==="board"||a.op==="noShow"){
   delete r.pickupCode
   delete r.pickupGrace
   delete r.codeIssuedAt
   delete r.codeAttempts
  }
  if(a.op==="noShow")r.finishedAt=now
  const [field,message]=({
   noShow:["noShowAt","Pickup missed. Trip closed without boarding."],
   renewPickup:["codeIssuedAt","New pickup code available from the driver"],
   arrive:['arrivedAt','Driver arrived at pickup'],
   board:['boardedAt','Passenger confirmed boarding'],
   finish:['finishedAt','Trip completed']
  } as const)[a.op]
  r[field]=now
  r.revision=(r.revision??0)+1
  return message
}
