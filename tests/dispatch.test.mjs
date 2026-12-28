import test from "node:test"
import assert from "node:assert/strict"
import {createDispatch} from "../app/dispatch.js"
import {driverMatches} from "../app/driver.js"

const now=Date.parse("2030-03-02T23:30:00+05:30")
const end=now+1800000
const group={gid:"team",area:"Campus"}
const ride={kind:"request",id:"private",revision:0,p:group,viaGroup:group,
  date:"2030-03-03",time:"00:00",start:"East",end:"West",vehicle:"Either",limit:0}
const silent={fresh:0,rematched:0}
const once={fresh:1,rematched:0}

test("Polling, reordering, ignored and reappearing matches stay silent within a session",()=>{
  const dispatch=createDispatch()
  const rows=Object.freeze([Object.freeze(ride),Object.freeze({...ride,id:"other"})])
  assert.deepEqual(dispatch([...rows,ride],now),{fresh:2,rematched:0})
  assert.deepEqual(dispatch([],now+1),silent)
  assert.deepEqual(dispatch(rows.toReversed(),now+2),silent)
  assert.deepEqual(createDispatch()([ride],now+3),once)
})

test("A reopened request alerts once at its new revision, stale reads cannot rewind it",()=>{
  const dispatch=createDispatch()
  assert.deepEqual(dispatch([ride],now),once)
  assert.deepEqual(dispatch([{...ride,status:"Pending",revision:1}],now+1),silent)
  const reopened={...ride,revision:2}
  assert.deepEqual(dispatch([reopened,{...ride,id:"new"}],now+2),{fresh:2,rematched:1})
  assert.deepEqual(dispatch([ride],now+3),silent)
  assert.deepEqual(dispatch([reopened],now+4),silent)
})

test("Expired, held, unscoped, malformed and contradictory requests cannot alert",()=>{
  const dispatch=createDispatch()
  for(const bad of [{kind:"offer"},{id:" "},{id:2},{revision:-1},{revision:0.5},{revision:undefined},
    {viaGroup:null},{status:"Pending"},{status:"Confirmed"},{guest:"x"},{pendingUntil:now+10},
    {archived:true},{mine:true},{joined:true},{past:true},{date:"2030-02-30"},{date:"2030-13-31"},
    {time:"24:00"},{time:"23:80"},{time:[]}]){
    assert.deepEqual(dispatch([null,{...ride,...bad}],now),silent)
  }
  assert.deepEqual(dispatch([ride,{...ride,status:"Pending"}],now),silent)
  assert.deepEqual(dispatch([{...ride,revision:3},ride],now),silent)
  assert.deepEqual(dispatch(null,now),silent)
  for(const time of [Infinity,NaN,undefined,"0",-1])assert.deepEqual(dispatch([ride],time),silent)
  assert.deepEqual(dispatch([ride],end-1),once)
  assert.deepEqual(dispatch([{...ride,revision:2}],end),silent)
  assert.deepEqual(dispatch([ride],now),silent)
})

test("Delivery follows the authorized match projection and returns only aggregate counts",()=>{
  const dispatch=createDispatch()
  const scope={mode:"route",vehicle:"Car",route:["East","West"],memberships:[group],groupId:group.gid}
  const board=[{...ride,viaGroup:undefined},{...ride,id:"hidden",p:{gid:"other"}}]
  const find=memberships=>driverMatches(board,group,{...scope,memberships},now)
  assert.deepEqual(dispatch(find([]),now),silent)
  assert.deepEqual(dispatch(find([group]),now),once)
  assert.deepEqual(dispatch(find([]),now),silent)
  assert.deepEqual(dispatch(find([group]),now),silent)
})

test("Overflow suppresses additional alerts without evicting active IDs, expiry releases capacity",()=>{
  const dispatch=createDispatch()
  const rows=Array.from({length:4100},(_,i)=>({...ride,id:String(i)}))
  assert.deepEqual(dispatch(rows,now),{fresh:4096,rematched:0})
  assert.deepEqual(dispatch(rows.toReversed(),now+1),silent)
  assert.deepEqual(dispatch([{...ride,time:"00:01"}],end),once)
})

test("Five memberships never broaden an active alert subscription",()=>{
  const groups=["a","b","c","d","e"].map(gid=>({gid}))
  const rows=groups.map(g=>({...ride,id:g.gid,p:g,viaGroup:g}))
  const dispatch=createDispatch("c")
  const wrongScope={...rows[0],viaGroup:groups[2]}
  assert.deepEqual(dispatch([wrongScope,...rows.slice(3)],now),silent)
  assert.deepEqual(dispatch([...rows,...rows],now+1),once)
  assert.deepEqual(dispatch(rows,now+2),silent)
  assert.deepEqual(dispatch(rows.map(r=>({...r,revision:1})),now+3),{fresh:1,rematched:1})
  assert.deepEqual(createDispatch("")(rows,now),silent)
})
