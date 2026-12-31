// Required v1 wire fields. Role, status and time-dependent rules still run
// against the server snapshot. Optional extensions survive receipt hashing.
const text=(x:unknown):x is string=>typeof x==="string"
const count=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0
const flag=(x:unknown):x is boolean=>typeof x==="boolean"
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)
const ride={id:text}
const group={gid:text}
const link={lid:text}
const ref={ref:text}
const versioned={...ride,revision:count}
export const operations={
  read:{},profile:{name:text,adult:flag},clearActivity:{},savePlace:{label:text},removePlace:{label:text},
  post:{kind:text,activeId:text,start:text,end:text,date:text,time:text,vehicle:text,point:text,cost:count,limit:count},
  join:{...versioned,activeId:text,from:text,to:text,query:record},
  approve:ride,leave:ride,cancel:ride,arrive:versioned,renewPickup:versioned,
  board:{...versioned,pickupCode:text},noShow:versioned,finish:versioned,
  reportRide:{...ride,category:text},reviewIncident:{fid:text},
  propose:{co:text,area:text,type:text},publish:group,reject:group,revokeInvite:group,invite:group,
  endorse:{...group,token:text},apply:group,member:{...link,status:text},resign:link,delegate:link,
  flag:{...group,reason:text},resolve:{fid:text,reason:text},pause:group,
  alias:{...group,alias:text},merge:{...group,target:text},
  applyDriver:{vehicle:text,attest:flag},reviewDriver:{...ref,decision:text,revision:count},
  rateTrip:{...ride,score:count},blockMember:ride,unblock:ref,signal:{...ride,message:text},
  contactCode:{},shareTrip:{...ride,code:text},stopShare:ref,deleteAccount:{confirm:text}
} as const

type Fields=typeof operations
type GuardType<T>=T extends (x:unknown)=>x is infer V?V:never
export type Operation=keyof Fields
export type BoardRequest={[K in Operation]:{op:K}&{[F in keyof Fields[K]]:GuardType<Fields[K][F]>}}[Operation]
export function validRequest(input:unknown):input is BoardRequest {
  if(!record(input)||!text(input.op)||!Object.hasOwn(operations,input.op))return false
  if(input.query!=null&&!record(input.query))return false
  if(input.revision!=null&&!count(input.revision))return false
  if(input.op==="clearActivity"&&input.ids!=null&&(!Array.isArray(input.ids)||!input.ids.every(text)))return false
  if(input.op==="read"){
    if([input.activityOnly,input.alternatives].some(v=>v!=null&&!flag(v)))return false
    if([input.activityOnly===true,input.alternatives===true,input.checkBooking!==undefined].filter(Boolean).length>1)return false
  }
  return Object.entries(operations[input.op as Operation]).every(([key,check])=>check(input[key]))
}

type BoardReply={rides:unknown[];recorded?:boolean}
export type Reply<K extends Operation>=K extends "read"?BoardReply|{events:string[]}|{options:unknown[]}:BoardReply
export function validReply(action:Record<string,unknown>,data:unknown):boolean{
  if(!record(data))return false
  if(action.op==="read"){
    if(action.activityOnly===true)return Array.isArray(data.events)&&data.events.every(text)
    if(action.alternatives===true)return Array.isArray(data.options)
    if(action.checkBooking!==undefined&&!flag(data.recorded))return false
  }
  return Array.isArray(data.rides)
}
