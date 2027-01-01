// Validate the wire projection before serialization. No passthrough keys,
// including in nested objects. Optional undefined fields are omitted by JSON.
type Check=(x:unknown)=>boolean
type Fields=Record<string,Check>
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)
const text:Check=x=>typeof x==="string"
const bool:Check=x=>typeof x==="boolean"
const num:Check=Number.isFinite
const int:Check=x=>Number.isSafeInteger(x)&&Number(x)>=0
const bit:Check=x=>x===0||x===1
const one=(...values:string[]):Check=>x=>typeof x==="string"&&values.includes(x)
const nullable=(check:Check):Check=>x=>x===null||check(x)
const list=(check:Check,max=Infinity,min=0):Check=>x=>Array.isArray(x)&&x.length>=min&&x.length<=max&&x.every(check)
function shape(required:Fields,optional:Fields={}):Check {
  const keys=Object.keys(required),all={...required,...optional}
  return x=>obj(x)&&keys.every(k=>Object.hasOwn(x,k)&&x[k]!==undefined)&&
    Object.keys(x).every(k=>Object.hasOwn(all,k)&&(x[k]===undefined||all[k](x[k])))
}
const point:Check=x=>Array.isArray(x)&&x.length===2&&x.every(num)&&Math.abs(x[0])<=90&&Math.abs(x[1])<=180
const pins=list(nullable(point),4,2)
const date:Check=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\d$/.test(x)
const time:Check=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x)
const kind=one("offer","request")
const route={start:text,end:text,date,time}
const place={co:text,type:text,area:text}
const geo={lat:num,lng:num,parent:text}
const group=shape({gid:text,co:text},{type:text,area:text,name:text,demo:bool,hub:int,...geo})
const activity=shape({id:text,message:text,route:text,date,time,at:int},{bookingId:text})
const profile=shape({name:text},{suspended:bool,groups:list(group),closedBookings:list(shape({id:text,date,time,outcome:text}),30),activity:list(activity,30),savedPlaces:list(text,12),co:text,hub:int,area:text})
const directory=shape({id:text,...place,status:text,own:bool},{aliases:list(text),reason:text,target:text,place:text,...geo})
const membership=shape({id:text,gid:text,status:text,mine:bool,endorsements:list(text)},
  {name:text,code:text,manager:bool,workMatch:bool,checkedAt:int,near:bool,invited:bool,note:text,reason:text})
const quote=shape({budget:bool,missed:bool,seats:int,unit:int,total:int})
const incident=shape({id:text,rideId:text,category:text,status:text,createdAt:int,updatedAt:int,mine:bool},
  {hold:bool,appealed:bool,reason:text,outcome:text,revision:int,assigned:bool,assignedToMe:bool,quote})
const trust=shape({
  reviews:list(shape({id:text,mine:bool,vehicle:text,status:text},{expires:int,revision:int,name:text})),
  blocks:list(shape({id:text},{created:int})),
  sharing:list(shape({id:text,rideId:text,expires:int})),
  following:list(shape({id:text,...route,expires:int,stage:text}))
},{signalUntil:int,contactCode:shape({code:text,expires:int})})
const listing=shape({id:text,kind,...route,vehicle:one("Car","Bike","Either"),cost:int,revision:int,p:group,
  durationMinutes:int,mine:bool,joined:bool,past:bool,limit:int},
  {via:text,via2:text,viaMinutes:int,via2Minutes:int,detourMinutes:nullable(int),point:text,pins,from:text,to:text,
   status:one("Pending","Confirmed","Expired"),peer:group,parentRide:text,legs:list(int,2,2),seats:int,capacity:int,
   pendingUntil:int,allowRouting:bool,allowNearby:bool,instant:bool,foldingSpace:bool,plateEnd:x=>typeof x==="string"&&/^\d{4}$/.test(x),reviewed:bool,rated:bool,rating:text,
   fullyBooked:bool,partlyBooked:bool,partial:bool,available:int,roadExtra:int,pickupKm:int,pickupMinutes:int,
   nearby:bool,fixAt:int,areaKm:num,pickupCode:text,codeAttempts:int,codeIssuedAt:int,pickupGrace:bool,
   arrivedAt:int,boardedAt:int,finishedAt:int,noShowAt:int})
const ride:Check=x=>{
  if(!obj(x)||!listing(x))return false
  if(x.mine&&x.joined)return false
  if(x.plateEnd!==undefined&&(!(x.mine||x.joined)||x.status!=="Confirmed"||!x.parentRide))return false
  if(!x.mine&&!x.joined&&(x.pins!==undefined||x.peer!==undefined||x.point!==undefined||x.parentRide!==undefined))return false
  if(x.pickupCode!==undefined&&(!(x.kind==="offer"?x.mine:x.joined)||x.status!=="Confirmed"||
    x.boardedAt||x.finishedAt||typeof x.pickupCode!=="string"||!/^\d{6}$/.test(x.pickupCode)))return false
  return true
}
const board=shape({rides:list(ride)},{
  me:nullable(profile),directory:list(directory),memberships:list(membership),reviewer:bool,admin:bool,
  flags:list(shape({id:text,gid:text,mine:bool,reason:text},{closed:text})),
  invites:list(shape({gid:text,code:text,expires:int},{ref:text})),incidents:list(incident),trust,recorded:bool
})
const activityReply=shape({events:list(text)})
const alternatives=shape({options:list(shape({type:one("pickup","time","weekly"),from:text,date,time}),8)})
export function validReply(action:Record<string,unknown>,data:unknown){
  if(action.op==="read"&&action.activityOnly===true)return activityReply(data)
  if(action.op==="read"&&action.alternatives===true)return alternatives(data)
  return obj(data)&&board(data)&&(action.checkBooking===undefined?data.recorded===undefined:bool(data.recorded))
}

const settlement=shape({history:list(shape({state:text,updated:int}),12),state:text,ref:text,amount:int,updated:int,
  driver:bool,agreed:bool,both:bool,debit:int,earnings:int,held:int},{checkout:text})
export const validSettlement:Check=x=>settlement(x)||shape({disabled:bool})(x)||shape({state:one("free")})(x)||
  shape({state:one("proposed"),amount:int,driver:bool})(x)

const routes=shape({routes:list(shape({slot:int,label:text,start:text,end:text},{pins}),3)})
const feedback=shape({score:int,topic:text})
const alerts=shape({active:bool},{until:int,gone:bool,match:shape({gid:text,...route},{kind})})
const matches=shape({matches:list(shape({id:text,post:text,gid:text,kind,...route}),20)})
const device=shape({connected:bool},{pairing:bool,fresh:bool,remaining:int,paused:bool})
const subscription=shape({enabled:bool},{expires:int,categories:int,quietStart:int,quietEnd:int,
  test:shape({started:int,state:one("queued","accepted","failed","unknown","expired")})})
const draft=shape({saved:bool},{draft:shape({from:text,to:text,date,time,kind},{pins})})
const empty=shape({})
const outputs:Record<string,Check>={
  capabilities:shape({places:bool,tracking:bool},{voice:bool,phone:bool,passive:bool,pushKey:text}),
  favourites:routes,favouriteSave:routes,favouriteRemove:routes,
  feedbackRead:x=>feedback(x)||empty(x),feedbackClear:empty,feedbackSave:feedback,
  draftRead:draft,draftSave:draft,draftClear:draft,
  voiceRelay:shape({urls:text,username:text,credential:text}),voiceOffer:shape({token:text}),voiceAnswer:shape({token:text}),
  voiceEnd:shape({ended:bit}),voicePoll:x=>shape({idle:bool})(x)||shape({token:text,mine:bit,sdp:nullable(text),connected:bit,ttl:int})(x),
  chatPeek:shape({latest:nullable(int),ringing:bit}),chatSend:shape({sent:bool}),
  chatRead:shape({messages:list(shape({body:text,created:int,mine:bit,remaining:int}),30)}),
  routeOn:alerts,routeOff:alerts,routeStatus:alerts,
  pushTest:shape({state:one("failed","wait","accepted","expired","scheduled")}),
  pushPreferences:subscription,pushOn:subscription,pushOff:subscription,pushStatus:subscription,
  pair:shape({code:text}),deviceStatus:device,disconnect:device,begin:shape({session:text}),
  stop:shape({stopped:bool}),fix:shape({expires:int}),watch:shape({point:nullable(point)},{ttl:int,routeConsent:bool}),
  walk:shape({minutes:int,distance:int}),
  landmarks:shape({places:list(shape({name:text,label:text,point}),5)}),
  nearbyPair:shape({code:text}),nearbyOff:shape({stopped:bool}),
  suggest:shape({places:list(shape({name:text,label:text,point}),5)}),
  route:shape({legs:list(list(point,15000,2),3,1),seconds:num,minutes:int,km:text},{firstLeg:shape({metres:num,seconds:num})})
}
export function validMapReply(input:{op:string;posts?:boolean},data:unknown){
  if(input.op==="routeStatus"&&input.posts===true)return matches(data)
  return Object.hasOwn(outputs,input.op)&&outputs[input.op](data)
}

export const validMobile:Check=x=>shape({devices:list(shape({current:bool,expires:int}),5)})(x)||shape({available:bool,verified:bool})(x)||shape({verified:bool})(x)||shape({sent:bool})(x)
export function validTracker(op:string,x:unknown){
  if(op==="nearbyClaim")return shape({token:text})(x)
  if(op==="nearbyStop")return shape({stopped:bool})(x)
  if(op==="nearbyFix")return shape({expires:int,alert:bool})(x)
  if(op==="claim")return shape({token:text})(x)
  if(op==="stop")return shape({stopped:bool})(x)
  return op==="fix"&&shape({expires:int})(x)
}
