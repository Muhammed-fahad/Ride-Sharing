import test from 'node:test'
import assert from 'node:assert/strict'
import {discover} from '../app/feed.js'

const p={gid:'one',co:'Group One',area:'Zone'}
const now=Date.parse('2030-12-31T08:00:00+05:30'),when='2030-12-31'
const ride={id:1,kind:'offer',p,limit:0,date:when,time:'23:45',vehicle:'Car',
  start:'Amber Gate',via:'Amber',via2:'Cobalt',end:'Cobalt Gate',viaMinutes:12,via2Minutes:28}
const opts={search:true,from:'Amber',to:'Cobalt',when,vehicle:'Car',tab:'offer',groupId:p.gid}
const find=(extra={},rows=[ride])=>discover(rows,p,{...opts,...extra},now)

test('Full-route filter ranks and disambiguates endpoints only, even with higher-scored inner stops',()=>{
  const all=find()
  assert.equal(all.side,'pickup')
  assert.deepEqual(all.choices,['Amber','Amber Gate'])
  assert.equal(all.rides[0].pickup,'Amber')
  assert.equal(all.rides[0].drop,'Cobalt')
  const full=find({directOnly:true})
  assert.deepEqual(full.choices,[])
  assert.equal(full.rides[0].pickup,ride.start)
  assert.equal(full.rides[0].drop,ride.end)
  assert.equal(full.rides[0].intermediateCount,2)
  assert.equal(full.rides[0].pickupOffset,0)
  for(const side of ['exactFrom','exactTo']){
    assert.deepEqual(find({directOnly:true,[side]:true}),{rides:[],choices:[]})
  }
})

test('Every ordered segment reports only stops strictly inside the pair and offset from origin',()=>{
  const points=[ride.start,ride.via,ride.via2,ride.end]
  for(const [i,from] of points.entries())for(const [j,to] of points.entries()){
    const {rides}=find({from,to,exactFrom:true,exactTo:true})
    if(i>=j){assert.equal(rides.length,0);continue}
    assert.equal(rides.length,1)
    assert.equal(rides[0].intermediateCount,j-i-1)
    assert.equal(rides[0].pickupOffset,[0,12,28][i])
  }
})

test('Unknown legacy pickup offsets stay unknown; empty queries match positional endpoints',()=>{
  const legacy={...ride,viaMinutes:undefined,via2Minutes:undefined}
  for(const from of [ride.via,ride.via2]){
    const [r]=find({from,to:'',exactFrom:true},[legacy]).rides
    assert.equal(r.pickupOffset,null)
    assert.equal(r.drop,ride.end)
  }
  const short={...ride,id:2,start:ride.via,end:ride.via2,via:'',via2:''}
  for(const search of [true,false]){
    const {rides}=find({search,from:'',to:''},[legacy,short])
    assert.deepEqual(rides.map(r=>[r.pickup,r.drop,r.intermediateCount,r.pickupOffset]),
      [[ride.start,ride.end,2,0],[short.start,short.end,0,0]])
  }
})

test('Choice and score caches do not cross queries, membership, date, or vehicle filters',()=>{
  const second={...ride,id:2,start:'Amber North'}
  const privateRide={...ride,id:3,start:'Amber West',p:{...p,gid:'two'}}
  const rows=[ride,second,privateRide,{...ride,id:4,start:'Amber South',vehicle:'Bike'},
    {...ride,id:5,start:'Amber East',date:'2031-01-01'}]
  const first=find({directOnly:true},rows)
  assert.deepEqual(first.choices.sort(),[ride.start,second.start])
  assert.deepEqual(first.rides.map(r=>r.id),[1,2])
  assert.equal(find({from:'Cobalt',to:'Amber'},rows).rides.length,0)
  assert.deepEqual(find({from:second.start,exactFrom:true,directOnly:true},rows).rides.map(r=>r.id),[2])
  assert.equal(find({directOnly:true},[privateRide]).rides.length,0)
})

test('Detour cap includes its boundary, hides unknown multi-stop offers, and treats nonstop as zero',()=>{
  const rows=[ride,{...ride,id:2,start:'Amber North',detourMinutes:10},
    {...ride,id:3,start:'Amber South',detourMinutes:11},
    {...ride,id:4,start:'Amber West',via:'',via2:''}]
  const filtered=find({maxDetourMinutes:10,directOnly:true},rows)
  assert.deepEqual(filtered.choices.sort(),['Amber North','Amber West'])
  assert.deepEqual(filtered.rides.map(r=>r.id),[2,4])
  for(const search of [true,false]){
    assert.deepEqual(find({search,maxDetourMinutes:0},rows).rides.map(r=>r.id),[4])
    assert.equal(find({search},rows).rides.length,4)
    assert.equal(find({search,maxDetourMinutes:0},[{...ride,detourMinutes:0}]).rides.length,1)
  }
})

import {segment,matcher} from "../app/domain/matching.js"
test("Direct pickups preserve time boundaries, normalization and capacity",()=>{
  const direct={...ride,via:null,via2:null,time:"10:00",durationMinutes:37}
  const q={kind:"offer",gid:p.gid,date:when,time:"09:30",from:" AMBER   Gate ",to:"Cobalt Gate"}
  const expected={i:0,j:1,start:ride.start,end:ride.end,date:when,time:"10:00",durationMinutes:37}
  assert.deepEqual(segment(direct,q),expected)
  assert.deepEqual(segment(direct,{...q,time:"10:30"}),expected)
  for(const time of ["09:29","10:31"])assert.equal(segment(direct,{...q,time}),undefined)
  assert.equal(segment({...direct,occupied:[[0,1]]},q),undefined)
  assert.equal(segment({...direct,end:direct.start},{...q,to:q.from}),undefined)
  const date="2031-02-29"
  assert.equal(segment({...direct,date},{...q,date}),undefined)
})

test("Prepared matching stays local to the query and preserves intermediate and vehicle checks",()=>{
  const first={kind:"offer",gid:p.gid,date:when,time:"23:57",from:"Amber",to:"Cobalt",vehicle:"Car"}
  const second={...first,vehicle:"Bike"}
  const car=matcher(first),bike=matcher(second)
  assert.equal(car(ride).start,"Amber")
  assert.equal(bike(ride),undefined)
  assert.equal(car({...ride,p:{gid:"private"}}),undefined)
  assert.deepEqual(car(ride),segment(ride,first))
  assert.equal(matcher({...first,date:"2030-02-30"})(ride),undefined)
})
