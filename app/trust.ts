import type {CommunityState as Board,Trust,Trip} from "./domain/community.ts"
type Identity={domains?:Record<string,string>;email?:string}
type Decision={op:string;vehicle:string;attest?:boolean;ref?:string;revision?:number;decision:string;until:string;licenceUntil:string;insuranceUntil:string;registrationUntil:string;plateEnd:string;authorized?:boolean;identity?:boolean;licence?:boolean;registration?:boolean;insurance?:boolean;score:number;message:string;code?:string;confirm?:string}
type Review={op:string;gid:string;status?:string;checkedAdult?:string;checkedMember?:string;work?:string;query?:{vehicle?:string}} & Pick<Trip,"kind"|"vehicle"|"date"|"time"|"durationMinutes"> & Partial<Pick<Trip,"owner"|"guest">>
import {eligible} from "./directory.js"
import {reserved} from "./capacity.js"

const day=86400000
const end=(r:Pick<Trip,"date"|"time"|"durationMinutes">,starts=Date.parse(r.date+"T"+r.time+":00+05:30"))=>starts+60000*(r.durationMinutes??60)
const live=(s:Board,r:Trip|undefined,now:number):r is Trip=>!!r?.parentRide&&r.status==="Confirmed"&&!r.archived&&!r.finishedAt&&now<end(r)&&
  eligible(s,r.owner,r.p.gid)&&eligible(s,r.guest,r.p.gid)
function requireOk(value:unknown,message="This action is unavailable."):asserts value{if(!value)throw Error(message)}
const uuid=()=>crypto.randomUUID()
const paired=(r:Pick<Trip,"owner"|"guest">,u:string,v:string)=>r.owner===u&&r.guest===v||r.owner===v&&r.guest===u
export const signals=["I’m at the meeting point","Running five minutes late","Please wait in a public place","I can’t find the pickup point","Got it, thank you","Please stop at the next safe place",
  "I can’t find you. Are you at the agreed meeting point?",
  "Which entrance are you at?","I’m at the main gate","I’m at the visitor entrance",
  "Please wait two minutes","I’m on the opposite side of the road"]
export const safetyOps=["applyDriver","reviewDriver","rateTrip","blockMember","unblock","signal","contactCode","shareTrip","stopShare","deleteAccount"]
export const blocked=(s:Board,u?:string,v?:string)=>(s.trust||[]).some(t=>t.kind==="block"&&
  ((t.user===u&&t.target===v)||(t.user===v&&t.target===u)))

export function driverValid(s:Board,user:string|undefined,vehicle:string,until:number){
  return (s.trust||[]).some(t=>t.kind==="driver"&&t.user===user&&t.vehicle===vehicle&&
    t.status==="Approved"&&(t.expires??0)>Math.max(Date.now(),until))
}

// Applied by the authenticated board service. A client cannot select its own
// reviewer role, vehicle status, institutional domain or verification date.
export function enforceReview(s:Board,u:string,a:Review,r:Trip|undefined,identity:Identity){
  if(a.op==="publish")requireOk(!s.dir.some(g=>g.id===a.gid&&g.requester===u),"Another administrator must review this listing.")
  if(a.op==="member"&&a.status==="Confirmed"){
    requireOk(a.checkedAdult==="yes"&&a.checkedMember==="yes","Verify adult eligibility and membership first.")
  }
  if(a.op==="apply"&&a.work==="yes"){
    const domain=identity.domains?.[a.gid]
    requireOk(s.dir.some(g=>g.id===a.gid&&g.type==="Workplace")&&typeof domain==="string"&&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)&&identity.email?.split("@").length===2&&
      identity.email.split("@")[1].toLowerCase()===domain.toLowerCase(),"Sign in with the configured work account or apply for manual review.")
  }
  if(["arrive","renewPickup","board"].includes(a.op)){
    requireOk(r&&driverValid(s,r.kind==="offer"?r.owner:r.guest,r.vehicle,end(r)),"Driver review is no longer current. Do not board.")
  }
  const offer=a.op==="post"&&a.kind==="offer"
  if(offer||a.op==="join"||a.op==="approve"){
    const ride=offer?a:r
    requireOk(ride,"Refresh your search. This match is unavailable.")
    const driver=offer?u:ride.kind==="offer"?ride.owner:a.op==="join"?u:ride.guest
    const vehicle=ride.vehicle==="Either"?a.query?.vehicle||a.vehicle:ride.vehicle
    requireOk(driverValid(s,driver,vehicle,end(ride)),driver===u?
      "A current driver and vehicle review is required for this trip. Check My rides.":"Refresh your search. This match is unavailable.")
  }
}

export function trustIndex(s:Board,u:string,now:number){
  const plates=new Map<string,string>()
  const excluded=new Set<string>(),ratings=new Map<string,Map<string,Trust>>(),voted=new Set<string>(),drivers=new Map<string,Map<string,number>>()
  for(const t of s.trust||[]){
    if(t.kind==="block"){
      if(t.user===u&&t.target)excluded.add(t.target)
      if(t.target===u)excluded.add(t.user)
    }
    if(t.kind==="driver"&&t.vehicle&&t.expires&&t.status==="Approved"&&(t.expires??0)>now){
      if(!drivers.has(t.vehicle))drivers.set(t.vehicle,new Map())
      drivers.get(t.vehicle)!.set(t.user,t.expires)
      if(t.plateEnd)plates.set(JSON.stringify([t.user,t.vehicle]),t.plateEnd)
    }
    if(t.kind==="rating"&&t.target&&t.rideId&&typeof t.score==="number"){
      if(t.user===u)voted.add(t.rideId)
      if(!ratings.has(t.target))ratings.set(t.target,new Map())
      const scores=ratings.get(t.target)!
      if((scores.get(t.user)?.created??0)<(t.created??0))scores.set(t.user,t)
    }
  }
  return {excluded,decorate(post:{plateEnd?:string;reviewed?:boolean;rated?:boolean;rating?:string},r:Trip,starts?:number){
    const driver=r.kind==="offer"?r.owner:r.guest
    if(driver&&(drivers.get(r.vehicle)?.get(driver)??0)>end(r,starts))post.reviewed=true
    if(post.reviewed&&r.parentRide&&r.status==="Confirmed"&&(r.owner===u||r.guest===u)&&!r.finishedAt){
      const suffix=plates.get(JSON.stringify([driver,r.vehicle]))
      if(suffix)post.plateEnd=suffix
    }
    if(voted.has(r.id))post.rated=true
    const peer=r.owner===u?r.guest:r.owner
    const scores=peer?ratings.get(peer):undefined
    if(r.status==="Confirmed"&&scores&&scores.size>=3)post.rating=([...scores.values()].reduce((sum,t)=>sum+t.score!,0)/scores.size).toFixed(1)
  }}
}

export function trustView(s:Board,u:string,safety:boolean,now:number){
  if(!s.trust?.length)return {}
  const reviews=[],blocks=[],sharing=[],following=[]
  let contactCode,signalUntil
  for(const t of s.trust){
    if(t.kind==="driver"&&(t.user===u||safety)){
      const mine=t.user===u
      const status=t.status==="Approved"&&(t.expires??0)<=now?"Expired":t.status
      reviews.push({id:t.id,mine,vehicle:t.vehicle,status,expires:t.expires,revision:t.revision,
        ...(!mine?{name:s.users[t.user]?.name}:{})})
    }
    if(t.kind==="block"&&t.user===u)blocks.push({id:t.id,created:t.created})
    if(t.kind==="signal"&&t.user===u&&(t.expires??0)>now)signalUntil=t.expires
    if(t.kind==="contact"&&t.user===u&&(t.expires??0)>now)contactCode={code:t.code,expires:t.expires}
    if(t.kind!=="share"||(t.expires??0)<=now||![t.user,t.target].includes(u))continue
    const r=s.rides.find(x=>x.id===t.rideId)
    if(!live(s,r,now)||blocked(s,r.owner,t.target)||blocked(s,r.guest,t.target))continue
    if(t.user===u)sharing.push({id:t.id,rideId:t.rideId,expires:t.expires})
    else following.push({id:t.id,start:r.start,end:r.end,date:r.date,time:r.time,expires:t.expires,
      stage:r.boardedAt?"In progress":r.arrivedAt?"At pickup":"Confirmed"})
  }
  return {trust:{reviews,blocks,sharing,following,contactCode,...(signalUntil?{signalUntil}:{})}}
}

export function closeBookings(s:Board,predicate:(r:Trip)=>boolean){
  const changed=new Set()
  for(const r of s.rides){
    if(r.archived||r.finishedAt||!predicate(r))continue
    r.archived=true
    delete r.pickupCode
    r.revision=(r.revision||0)+1
    if(r.parentRide)changed.add(r.parentRide)
    for(const id of [r.owner,r.guest]){
      const person=id&&s.users[id]
      if(person)person.activity=[{id:uuid(),message:"Booking closed. Check My rides.",at:Date.now(),route:"Trip",date:r.date,time:r.time},...(person.activity||[])].slice(0,30)
    }
  }
  for(const r of s.rides)if(changed.has(r.id)){
    r.occupied=s.rides.filter(x=>x.parentRide===r.id&&!x.archived&&x.status==="Confirmed").flatMap(x=>x.legs?reserved({legs:x.legs,seats:x.seats}):[])
    r.revision=(r.revision||0)+1
  }
}
function removeAccount(s:Board,u:string){
  const managed=new Set(s.links.filter(l=>l.user===u&&l.manager).map(l=>l.gid))
  closeBookings(s,r=>r.owner===u||r.guest===u)
  const removed=new Set(s.rides.filter(r=>r.owner===u||r.guest===u).map(r=>r.id))
  s.rides=s.rides.filter(r=>!removed.has(r.id))
  s.links=s.links.filter(l=>l.user!==u)
  for(const l of s.links)if(l.votes)l.votes=l.votes.filter(id=>id!==u)
  for(const g of s.dir)if(g.requester===u){
    delete g.requester
    if(g.status==="Pending")g.status="Rejected"
  }
  s.invites=(s.invites||[]).filter(t=>!managed.has(t.gid))
  s.trust=(s.trust??[]).filter(t=>t.kind==="suspension"||t.user!==u&&t.target!==u&&!removed.has(t.rideId??""))
  for(const t of s.trust)if(t.reviewer===u)delete t.reviewer
  for(const f of s.flags){
    if(f.user===u)delete f.user
    if(f.subject===u)delete f.subject
    for(const entry of f.history??[])if(entry.actor===u)delete entry.actor
    if(f.assignee===u){
      delete f.assignee
      if(f.status==="Reviewing"){f.status="Open";f.revision=(f.revision??0)+1}
    }
    if(f.excluded)f.excluded=f.excluded.filter(id=>id!==u)
  }
  delete s.users[u]
}

export function safetyAction(s:Board,u:string,a:Decision,r:Trip|undefined,safety:boolean,visible:boolean,now=Date.now()){
  requireOk(s.users[u])
  s.trust??=[]
  const rows=s.trust,add=(fields:Omit<Trust,"id"|"created"|"user">)=>s.trust!.push({id:uuid(),created:now,user:u,...fields})
  const own=(t:Trust)=>t.user===u
  const peer=r?.owner===u?r?.guest:r?.owner
  const member=r&&[r.owner,r.guest].includes(u)&&!r.archived
  switch(a.op){
    case "applyDriver":{
      requireOk(["Bike","Car"].includes(a.vehicle)&&a.attest===true)
      const old=rows.find(t=>own(t)&&t.kind==="driver"&&t.vehicle===a.vehicle)
      requireOk(!old||old.status==="Declined"&&now-(old.reviewedAt??now)>=day||old.status==="Approved"&&(old.expires??Infinity)<=now,
        "Check the current review. A declined application can be retried after 24 hours.")
      if(old)s.trust=rows.filter(t=>t!==old)
      add({kind:"driver",vehicle:a.vehicle,status:"Pending",revision:0})
      break
    }
    case "reviewDriver":{
      const item=rows.find(t=>t.kind==="driver"&&t.id===a.ref)
      requireOk(safety&&item&&!own(item)&&item.revision===a.revision)
      requireOk(item.status==="Pending"?["Approved","Declined"].includes(a.decision):item.status==="Approved"&&a.decision==="Revoked")
      if(a.decision==="Approved"){
        const checks=[a.until,a.licenceUntil,a.registrationUntil,a.insuranceUntil].map(value=>{
          requireOk(typeof value==="string"&&/^\d{4}-\d\d-\d\d$/.test(value),"Enter all review dates.")
          const date=Date.parse(value+"T00:00:00+05:30")
          requireOk(date>now&&new Date(date+19800000).toISOString().slice(0,10)===value,"Choose valid future dates.")
          return date
        })
        requireOk(a.authorized===true&&typeof a.plateEnd==="string"&&/^\d{4}$/.test(a.plateEnd),"Check authorization and plate.")
        const expires=checks[0]
        requireOk(a.identity===true&&a.licence===true&&a.registration===true&&a.insurance===true&&
          /^\d{4}-\d\d-\d\d$/.test(a.until)&&expires>now&&expires<=now+366*day&&
          new Date(expires+19800000).toISOString().slice(0,10)===a.until,"Check all documents and choose the earliest expiry within a year.")
        item.expires=Math.min(...checks)
        item.checks=checks
        item.plateEnd=a.plateEnd
      }else if(a.decision==="Revoked"){
        closeBookings(s,x=>x.vehicle===item.vehicle&&(x.kind==="offer"?x.owner:x.guest)===item.user)
      }
      Object.assign(item,{status:a.decision,reviewer:u,revision:(item.revision??0)+1,reviewedAt:now})
      break
    }
    case "blockMember":{
      requireOk(visible&&peer&&peer!==u&&!blocked(s,u,peer))
      add({kind:"block",target:peer})
      closeBookings(s,x=>paired(x,u,peer))
      s.trust=rows.filter(t=>t.kind!=="share"||!paired({owner:t.user,guest:t.target},u,peer))
      break
    }
    case "unblock":{
      const block=rows.find(t=>own(t)&&t.kind==="block"&&t.id===a.ref)
      requireOk(block)
      s.trust=rows.filter(t=>t!==block)
      break
    }
    case "rateTrip":
      requireOk(member&&r.finishedAt&&r.boardedAt&&!r.noShowAt&&peer&&!blocked(s,u,peer)&&
        Number.isInteger(a.score)&&a.score>=1&&a.score<=5&&!rows.some(t=>own(t)&&t.kind==="rating"&&t.rideId===r.id))
      add({kind:"rating",target:peer,rideId:r.id,score:a.score})
      break
    case "signal":{
      requireOk(peer&&member&&live(s,r,now)&&signals.includes(a.message)&&!blocked(s,u,peer))
      requireOk(!rows.some(t=>t.kind==="signal"&&own(t)&&(t.expires??0)>now),"Wait 30 seconds before sending another update.")
      add({kind:"signal",expires:now+30000})
      const person=s.users[peer]
      person.activity=[{id:uuid(),bookingId:r.id,message:a.message,at:now,route:r.start+" → "+r.end,date:r.date,time:r.time},...(person.activity||[])].slice(0,30)
      break
    }
    case "contactCode":
      s.trust=rows.filter(t=>!own(t)||t.kind!=="contact")
      s.trust.push({id:uuid(),kind:"contact",user:u,code:uuid().replaceAll("-","").slice(0,16),expires:now+600000})
      break
    case "shareTrip":{
      const contact=rows.find(t=>t.kind==="contact"&&t.code===a.code&&(t.expires??0)>now)
      requireOk(member&&live(s,r,now)&&contact&&![r.owner,r.guest].includes(contact.user)&&
        !blocked(s,r.owner,contact.user)&&!blocked(s,r.guest,contact.user)&&
        !rows.some(t=>t.kind==="share"&&own(t)&&t.rideId===r.id&&(t.expires??0)>now),"Check the contact code or stop your existing share first.")
      add({kind:"share",target:contact.user,rideId:r.id,expires:Math.min(now+day,end(r))})
      s.trust=rows.filter(t=>t!==contact)
      break
    }
    case "stopShare":{
      const share=rows.find(t=>t.kind==="share"&&t.id===a.ref&&(own(t)||t.target===u))
      requireOk(share)
      s.trust=rows.filter(t=>t!==share)
      break
    }
    case "deleteAccount":
      requireOk(a.confirm==="DELETE"&&!s.rides.some(x=>[x.owner,x.guest].includes(u)&&live(s,x,now)&&x.boardedAt),"Finish your active trip and type DELETE to confirm.")
      removeAccount(s,u)
      break
    default:throw Error("Unknown action.")
  }
}
