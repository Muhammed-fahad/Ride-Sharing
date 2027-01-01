// Both publishing orders, with explicit consent on each side. Synthetic board only.
import assert from "node:assert/strict"
import {sync} from "../app/directory.js"
import {privateView,privateUpdate,roadMatches} from "../app/private-board.js"
import {day} from "../app/model.js"
import {soon} from "../app/schedule.js"

for(const mode of ["direct","intermediate","recurring","return","nearby","detour"]){
 for(const first of ["driver","passenger"]){
  const s={users:{driver:{name:"Driver"},passenger:{name:"Passenger"}},flags:[],rides:[],
   dir:[{id:"g",co:"Test",area:"Zone",type:"Club",aliases:[],status:"Approved"}],
   links:["driver","passenger"].map(user=>({id:user,user,gid:"g",status:"Confirmed"}))}
  sync(s)
  const slot=mode==="nearby"?soon(Date.now(),9):{date:day(1),time:"10:00"}
  const post={op:"post",activeId:"g",vehicle:"Car",point:"Gate",cost:0,start:"Alpha",end:"Gamma",
   limit:0,durationMinutes:60,...slot}
  const offer={...post,kind:"offer"}, request={...post,kind:"request"}
  if(mode==="intermediate"){
   Object.assign(offer,{via:"Beta",viaMinutes:15,detourMinutes:3})
   Object.assign(request,{start:"Beta",time:"10:15",durationMinutes:45})
  }
  if(mode==="recurring")offer.weeks=request.weeks=2
  if(mode==="return"){
   for(const action of [offer,request]){
    privateUpdate(s,action===offer?"driver":"passenger",{...action})
    Object.assign(action,{start:"Gamma",end:"Alpha",time:"17:00"})
   }
  }
  if(mode==="nearby")Object.assign(request,{allowNearby:true,pins:[[10,10],null]})
  if(mode==="detour")Object.assign(request,{allowRouting:true,start:"Beta",pins:[[10,10],[10.1,10.1]]})
  const second=first==="driver"?"passenger":"driver"
  for(const user of [first,second])privateUpdate(s,user,user==="driver"?offer:request)
  const kind=["nearby","detour"].includes(mode)||first==="passenger"?"request":"offer"
  const owner=kind==="offer"?"driver":"passenger", guest=owner==="driver"?"passenger":"driver"
  const query={kind,gid:"g",vehicle:"Car",from:request.start,to:request.end,time:request.time,date:mode==="recurring"?day(8):request.date}
  if(mode==="nearby")Object.assign(query,{mode:"nearby",area:[10,10],radius:1,fixAt:Date.now()})
  // Isolate booking from provider routing. Provider recomputation has its own D1 test.
  if(mode==="detour"){
   const target=s.rides.find(r=>r.kind==="request")
   query.mode="road"
   query[roadMatches]=new Map([[target.id,{revision:0,extra:4}]])
  }
  const read=user=>privateView(s,user,false,false,query).rides
  const matches=read(guest).filter(r=>!r.mine&&!r.joined)
  assert.equal(matches.length,1,mode)
  const [match]=matches
  assert.ok(read(owner).some(r=>r.id===match.id&&r.mine))
  const leg=privateUpdate(s,guest,{op:"join",id:match.id,activeId:"g",revision:0,from:match.start,to:match.end,query})
  assert.equal(leg.status,"Pending")
  privateUpdate(s,owner,{op:"approve",id:leg.id,revision:leg.revision})
  const views=["driver","passenger"].map(user=>{
   const [trip]=read(user).filter(r=>r.id===leg.id)
   assert.equal(trip.status,"Confirmed")
   assert.equal(trip.start,request.start)
   assert.equal(trip.end,request.end)
   return [trip.status,s.users[user].activity.filter(x=>x.bookingId===trip.id).length]
  })
  const used=s.rides.find(r=>r.id===match.id).occupied.length
  assert.equal(used,1)
  console.log(JSON.stringify({mode,first,views,used}))
 }
}
