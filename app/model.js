import {hold,confirm,release} from "./domain/booking.ts"
import {trustIndex,trustView} from "./trust.js"
import {seatsLeft,reserved} from "./capacity.js"
import {advance,canEndBeforeBoarding,progressOps,pickupDeadline,maxAttempts} from "./trip-progress.js"
import { publicPins } from "./geo.js"
import { incidentAction, incidentsView } from "./incidents.js"
import { timetable } from "./timetable.js"
import {init,govern,directoryView,eligible,viewIndex} from './directory.js'
export const hubs=['Sattva, Whitefield','Office Park East','Whitefield Central','Brookefield Park']
export const places=[...hubs,'Kundalahalli Gate','Marathahalli','Kadubeesanahalli','Bellandur','HSR Layout','ITPL','Hoodi','KR Puram']
export const scope=['My community','Same location','Within 1 km','Within 2 km','Within 5 km','Parent community']
const km=[[0,.6,1.8,4],[.6,0,1.4,3.6],[1.8,1.4,0,2.7],[4,3.6,2.7,0]]
export const kinds=['Apartment','Workplace','School','College','Neighbourhood','Club','Other']
export const examples=[['Workplace','BSH',hubs[0]],['Apartment','Lakeview Apartments','Brookefield, Bengaluru'],['School','Greenwood School','Whitefield, Bengaluru'],['College','Summit College','Whitefield, Bengaluru']].map(([type,co,area])=>({type,co,area}))
export const key=x=>String(x||'').trim().replace(/\s+/g,' ').toLowerCase()
export const area=p=>p.area||hubs[p.hub]
export const groups=p=>p?.groups|| (p?[{type:'Workplace',co:p.co||'',area:area(p)}]:[])
export function current(p,i=0){return groups(p).length?{name:p.name,...(groups(p)[i]||groups(p)[0])}:null}
export function distance(a,b){
 if([a.lat,b.lat,a.lng,b.lng].every(Number.isFinite)){
  const rad=Math.PI/180
  const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lng-a.lng)*rad/2)**2
  return Math.ceil(127420*Math.asin(Math.sqrt(Math.min(1,h))))/10
 }
 if(key(area(a))&&key(area(a))===key(area(b)))return 0
 if(!a.demo||!b.demo)return Infinity
 return km[hubs.indexOf(area(a))]?.[hubs.indexOf(area(b))]??Infinity
}
export function level(a,b){
 if(a.gid&&a.gid===b.gid)return 0
 let d=distance(a,b)
 return !d?(!a.gid&&a.co&&key(a.co)===key(b.co)&&(a.type||'Workplace')===(b.type||'Workplace')?0:1):d<=1?2:d<=2?3:d<=5?4:99
}
export function stops(r){return [r.start,r.via,r.via2,r.end].filter(Boolean)}
export function matches(r,f,t){let a=stops(r).map(key),i=a.indexOf(key(f));return i>=0&&a.indexOf(key(t))>i}
export const day=(n=0)=>new Date(Date.now()+19800000+n*86400000).toISOString().slice(0,10)
export function allowed(r,p){if(!p)return false
 if(r.limit===5)return !!r.p.parent&&(p.gid===r.p.parent||p.parent===r.p.parent)
 return level(r.p,p)<=r.limit}
export const departure=r=>Date.parse(r.date+'T'+r.time+':00+05:30')
export const DEFAULT_DURATION=60
export {HOLD_MINUTES} from "./domain/booking.ts"
const duration=r=>r.durationMinutes??DEFAULT_DURATION
// Full ride intervals, including travel across midnight. Adjacent trips are OK.
export function overlaps(a,b){
 const left=departure(a),right=departure(b)
 return left<right+duration(b)*60000&&right<left+duration(a)*60000
}
// Legacy pending responses have no reliable creation time.
const deadline=r=>Math.min(r.pendingUntil??Infinity,departure(r))
export function holdExpired(r,now=Date.now()){
 return r.status==='Pending'&&deadline(r)<=now
}
export function futureDate(date,time){
 return typeof date==='string'&&typeof time==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&
 departure({date,time})>Date.now()&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date
}
function activity(p,r,message,id=crypto.randomUUID(),at=Date.now()){
 return [{id,at,message,...(r.parentRide?{bookingId:r.id}:{}),route:r.start+' → '+r.end,date:r.date,time:r.time},...(p.activity||[])].slice(0,30)
}
// Keep a bounded participant receipt independent of dismissible notifications.
// Only the booking reference, schedule and outcome survive here.
function closed(p,r,outcome){
 if(!p||!r.parentRide)return
 p.closedBookings=[{id:r.id,date:r.date,time:r.time,outcome},...(p.closedBookings||[]).filter(x=>x.id!==r.id)].slice(0,30)
}
function closeForBoth(s,r,outcome){
 for(const id of [r.owner,r.guest])closed(s.users[id],r,outcome)
}
function notify(s,user,r,message){
 if(!user)return
 const p=s.users[user]
 p.activity=activity(p,r,message)
}
// A dismissed read-only expiry must retain its ID when the write materializes it.
function expiryActivity(p,r,owner){
 const message=owner?'Response expired. The seat is open again.':'Your response expired before approval.'
 return activity(p,r,message,'expiry/'+r.id+'/'+(r.revision||0),deadline(r))
}
// Reads project the same revision that the next successful write will persist.
// Keep past responses for participant history. Never reopen a departed ride.
function expireHolds(s,now){
 let index
 for(const r of s.rides){
  if(r.archived||!holdExpired(r,now)||departure(r)<=now)continue
  index??=viewIndex(s)
  for(const id of [r.owner,r.guest]){
   const p=s.users[id]
   if(p&&eligible(s,id,id===r.owner?r.p.gid:r.peer?.gid,index)){
     p.activity=expiryActivity(p,r,id===r.owner)
     closed(p,r,'Expired before approval')
   }
  }
  release(r)
 }
}
export function applyTimedNotice(s,r,now,at){
 const pickup=r.status==="Confirmed",pending=r.status==="Pending"
 const users=[r.owner,r.guest].filter(id=>id&&s.users[id]&&
   eligible(s,id,id===r.owner?r.p.gid:r.peer?.gid)&&
   !s.trust?.some(t=>t.kind==="suspension"&&t.user===id)&&
   !trustIndex(s,id,now).excluded.has(id===r.owner?r.guest:r.owner))
 for(const id of users){
   const p=s.users[id]
   if(pending){
     p.activity=departure(r)>now?expiryActivity(p,r,id===r.owner):
       activity(p,r,"Response expired before approval.",'expiry/'+r.id+'/'+(r.revision||0),at)
     closed(p,r,'Expired before approval')
   }else{
     const message=pickup?"Pickup is due within five minutes. Check My rides.":
       r.kind==="offer"?"Your ride offer expired.":"Your ride request expired."
     p.activity=activity(p,r,message,crypto.randomUUID(),at)
   }
 }
 if(pending&&departure(r)>now)release(r)
 return users
}
function reconcile(s){
 // Membership and listing changes must not leave a seat locked or expose a ride to a new audience.
 for(const r of s.rides){
  if(r.archived||departure(r)<=Date.now())continue
  if(!eligible(s,r.owner,r.p.gid)||r.limit===5&&!s.dir.some(g=>g.id===r.p.parent&&g.status==='Approved')){
   r.archived=true
   notify(s,r.guest,r,'Ride cancelled after a community change')
   notify(s,r.owner,r,'Post closed after a community change')
  }else if(r.guest&&(!eligible(s,r.guest,r.peer?.gid)||!allowed(r,r.peer))){
   notify(s,r.owner,r,'Seat reopened after a membership change')
   notify(s,r.guest,r,'Booking removed after a membership change')
   release(r)
  }
 }
}
export function view(s,u,admin=false,safety=admin){
 init(s)
 const index=viewIndex(s)
 let me=s.users[u]
 if(s.trust?.some(t=>t.kind==="suspension"&&t.user===u)){
   return {me:me?{name:me.name,groups:[],suspended:true}:null,rides:[],directory:[],memberships:[],invites:[],
     admin:false,reviewer:false,flags:[],incidents:incidentsView(s,u,false)}
 }
 const rides=[],now=Date.now()
 const trust=trustIndex(s,u,now)
 // Eligibility and departure timestamps are stable for this snapshot only.
 const visibleGroups=groups(me).filter(g=>eligible(s,u,g.gid,index))
 let lastDate,lastTime,lastDeparture
 for(const stored of s.rides){
  let r=stored
  if(lastDeparture===undefined||lastDate!==r.date||lastTime!==r.time){
   lastDate=r.date
   lastTime=r.time
   lastDeparture=departure(r)
  }
  const starts=lastDeparture,past=starts<=now
  if(r.archived||!eligible(s,r.owner,r.p.gid,index))continue
  if(!past&&holdExpired(r,now)){
   if(me&&(r.owner===u||r.guest===u)&&eligible(s,u,r.owner===u?r.p.gid:r.peer?.gid,index)){
    me={...me,activity:expiryActivity(me,r,r.owner===u)}
    closed(me,r,'Expired before approval')
   }
   r={...stored}
   release(r)
  }
  const mine=r.owner===u,joined=r.guest===u
  if(trust.excluded.has(mine?r.guest:r.owner))continue
  if(r.guest&&!eligible(s,r.guest,r.peer?.gid,index))continue
  if(!mine&&!joined&&(past||r.guest||!visibleGroups.some(g=>allowed(r,g))))continue
  // Omit private identifiers while copying. Avoid degrading every result
  // to dictionary properties and reuse the parsed departure for trust checks.
  const {owner,guest,pickupCode,...post}=r
  trust.decorate(post,r,starts)
  if(pickupCode!==undefined&&(r.kind==="offer"?mine:joined)&&r.status==="Confirmed"&&!r.finishedAt&&!r.boardedAt&&
    r.codeAttempts<maxAttempts&&now<pickupDeadline(r,starts))post.pickupCode=pickupCode
  if(r.status==='Pending'){
   post.pendingUntil=deadline(r)
   if(past){
    post.status='Expired'
    // Retain a history entry without reviving unapproved contact or pickup details.
    delete post.peer
    delete post.from
    delete post.to
   }
  }
  post.durationMinutes=duration(r)
  post.mine=mine
  post.joined=joined
  post.past=past
  post.revision=r.revision||0
  rides.push(post)
 }
 return {...directoryView(s,u,admin,index),...trustView(s,u,safety,now),me,rides,incidents:incidentsView(s,u,safety)}
}
function check(t,msg='Check your details and try again.'){if(!t)throw Error(msg)}
function clean(x){check(typeof x==='string'&&x.length<=50);return x.trim()}
export function update(s,u,a,admin=false,safety=admin,sweepTime){
 init(s)
 const now=Date.now()
 expireHolds(s,sweepTime??now)
 let p=groups(s.users[u]).find(g=>g.gid===a.activeId),r=s.rides.find(x=>x.id===a.id)
 if(p&&!eligible(s,u,p.gid))p=null
 if(p)p={...p,name:s.users[u].name}
 if(a.op==='reportRide'||a.op==='reviewIncident')incidentAction(s,u,a,safety)
 else if(a.op==='clearActivity'){check(s.users[u]);s.users[u].activity=(s.users[u].activity||[]).filter(n=>!a.ids?.includes(n.id))}
 else if(a.op==='savePlace'||a.op==='removePlace'){
   const person=s.users[u]
   check(person,'Complete your profile first.')
   const label=clean(a.label).replace(/\s+/g,' ')
   check(label&&!/[\u0000-\u001f\u007f]/.test(a.label),'Enter a place name.')
   const saved=person.savedPlaces||[]
   const other=saved.filter(name=>key(name)!==key(label))
   if(a.op==='savePlace'){
     check(other.length<12,'Remove a saved place before adding another.')
     person.savedPlaces=other.length===saved.length?[label,...saved]:saved
   }else if(other.length)person.savedPlaces=other
   else delete person.savedPlaces
 }
 else if(a.op==='profile'){
 const name=clean(a.name).normalize("NFKC")
 check(!s.users[u]||s.users[u].name===name||!s.trust?.some(t=>t.user===u&&t.kind==="driver"&&t.status==="Approved"&&t.expires>Date.now()),"Contact a safety reviewer before changing a reviewed name.")
 check(!/[\p{Cc}\p{Cf}]/u.test(name)&&!/^wayfolk[\s._-]*(admin|support|safety|staff|verified)/i.test(name),"Use your regular display name.")
 check(name&&a.adult===true&&!a.groups,'Enter your name and confirm you are an adult.')
 s.users[u]={name,...(s.users[u]?.closedBookings?{closedBookings:s.users[u].closedBookings}:{}),groups:groups(s.users[u]),activity:s.users[u]?.activity||[],...(s.users[u]?.savedPlaces?{savedPlaces:s.users[u].savedPlaces}:{})}
 }else if(!['post','join','cancel','approve','leave',...progressOps].includes(a.op)){
 govern(s,u,a,admin);reconcile(s)
 }else if(a.op==='post'){
 check(a.limit!==5||s.dir.some(g=>g.id===p?.parent&&g.status==='Approved'))
  check(p&&['offer','request'].includes(a.kind))
 a.via=clean(a.via??'');a.via2=clean(a.via2??'')
 a.start=clean(a.start);a.end=clean(a.end)
 check(a.start&&a.end&&new Set(stops(a).map(key)).size===stops(a).length,'Choose different stops.')
 check(!a.via2||a.via);check(a.kind==='offer'||!(a.via||a.via2))
 check(Number.isInteger(a.limit)&&scope[a.limit]&&(a.limit||p.co))
 if(a.limit>=2&&a.limit<=4)check(p.demo&&hubs.includes(p.area)||Number.isFinite(p.lat)&&Number.isFinite(p.lng),'This community needs coordinates for distance sharing.')
 check(['Car','Bike','Either'].includes(a.vehicle)&&!(a.kind==='offer'&&a.vehicle==='Either'))
 check(futureDate(a.date,a.time),'Pick a valid future departure in India time.')
 const durationMinutes=a.durationMinutes===undefined?DEFAULT_DURATION:a.durationMinutes
 check(Number.isInteger(durationMinutes)&&durationMinutes>=1&&durationMinutes<=1440,'Enter a duration of 1 to 1440 whole minutes.')
 check(!s.rides.some(x=>!x.archived&&x.owner===u&&x.date===a.date&&x.time===a.time&&x.kind===a.kind&&x.p.gid===p.gid&&key(x.start)===key(a.start)&&key(x.end)===key(a.end)),'You already posted this trip. Check My rides.')
 check(!s.rides.some(x=>!x.archived&&!x.noShowAt&&x.status==='Confirmed'&&[x.guest,x.owner].includes(u)&&overlaps(x,a)),'You already have a confirmed ride during that time.')
 check(Number.isInteger(a.cost)&&a.cost>=0&&a.cost<=999)
 check(clean(a.point),'Enter a public meeting point.');let {start,end,via,via2,date,time,limit,vehicle,kind,cost}=a
 s.rides.unshift({id:crypto.randomUUID(),revision:0,owner:u,p,durationMinutes,...timetable(a,durationMinutes),...publicPins(a.pins,stops(a).length),start,end,via,via2,date,time,limit,vehicle,kind,cost,point:clean(a.point)})
 }else{
 check(r&&!r.archived&&eligible(s,r.owner,r.p.gid)&&(!r.guest||eligible(s,r.guest,r.peer?.gid)),'This post is unavailable.')
 if(a.op==='join')check(p&&allowed(r,p),'This post is unavailable.')
 if(progressOps.includes(a.op)){
  const message=advance(r,a,u,now,departure(r))
  if(message)notify(s,u===r.owner?r.guest:r.owner,r,message)
  return s
 }
 check(!r.boardedAt,'This trip already started.')
 const ending=['cancel','leave'].includes(a.op)&&canEndBeforeBoarding(r,now,departure(r))
 check(!r.finishedAt&&(departure(r)>now||ending),'This ride has departed.')
 check((a.revision??0)===(r.revision||0),'This booking changed. Refresh My rides before taking action.')
 const sharedOffer=x=>r.kind==="offer"&&r.parentRide&&r.parentRide===x.parentRide&&x.owner===r.owner
 const conflicts=person=>s.rides.some(x=>x!==r&&!(person===r.owner&&sharedOffer(x))&&!x.archived&&!x.noShowAt&&x.status==='Confirmed'&&[x.owner,x.guest].includes(person)&&overlaps(x,r))
 if(a.op==='cancel'){
  check(r.owner===u)
  closeForBoth(s,r,ending?(r.kind==='offer'?'Driver cancelled':'Passenger cancelled'):'Listing closed')
  notify(s,r.guest,r,ending?'Booking cancelled by the '+(r.kind==='offer'?'driver':'passenger'):'The poster cancelled the ride')
  notify(s,u,r,ending?'You cancelled this booking':'You cancelled this post')
  s.rides=s.rides.filter(x=>x!==r)
 }else if(a.op==='join'){
  check(!r.guest&&u!==r.owner&&allowed(r,p),'Ride no longer available.')
  check(!conflicts(u)&&!conflicts(r.owner),'A confirmed ride conflicts with this departure.')
  const from=clean(a.from),to=clean(a.to)
  check(matches(r,from,to),'Choose stops in travel order.')
  hold(r,u,p,from,to,departure(r),now)
  for(const f of s.flags){
   if(f.kind==='ride' && f.rideId===r.id && f.status!=='Resolved' && f.user!==u){
    f.excluded=[...new Set([...(f.excluded||[]),u])]
   }
  }
  notify(s,r.owner,r,'New response awaiting review')
 }else if(a.op==='approve'){
  check(r.owner===u&&r.status==='Pending'&&allowed(r,r.peer))
  check(!conflicts(u)&&!conflicts(r.guest),'A confirmed ride conflicts with this departure.')
  confirm(r,now)
  notify(s,r.guest,r,'Your ride is confirmed')
  for(const x of s.rides){
   if(x===r||x.id===r.parentRide||x.archived||x.status==='Confirmed'||departure(x)<=now||!overlaps(x,r))continue
   if(sharedOffer(x)&&r.seats&&x.seats){
    const parent=s.rides.find(p=>p.id===r.parentRide)
    if(parent?.capacity>1&&x.guest!==r.guest){
     const after={...parent,occupied:[...(parent.occupied||[]),...reserved(r)]}
     if(seatsLeft(after,...x.legs)>=x.seats)continue
    }
   }
   if([u,r.guest].includes(x.owner)){
    closeForBoth(s,x,'Closed by an overlapping booking')
    x.archived=true;notify(s,x.owner,x,'Overlapping post closed');notify(s,x.guest,x,'Post closed due to a conflicting booking')
   }else if([u,r.guest].includes(x.guest)){
    closeForBoth(s,x,'Closed by an overlapping booking')
    notify(s,x.owner,x,'Seat reopened due to a conflicting booking');notify(s,x.guest,x,'Overlapping response withdrawn');release(x)
   }
  }
 }else if(a.op==='leave'){
  check(r.guest&&(r.guest===u||r.owner===u&&r.status==='Pending'))
  closeForBoth(s,r,ending?(r.kind==='offer'?'Passenger cancelled':'Driver cancelled'):u===r.guest?'Withdrawn':'Declined')
  notify(s,u===r.guest?r.owner:r.guest,r,ending?'Booking cancelled by the '+(r.kind==='offer'?'passenger':'driver'):u===r.guest?'The other member withdrew. Your seat is open.':'Your response was declined')
  notify(s,u,r,ending?'You cancelled this booking':u===r.guest?'You withdrew from the ride':'You declined the response')
  release(r)
 }
 else throw Error('Unknown action')
 }
 return s
}
