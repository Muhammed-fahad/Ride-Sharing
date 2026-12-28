import test from 'node:test'
import assert from 'node:assert/strict'
import { communityFeed } from '../app/feed.js'
import { sync } from '../app/directory.js'
import { day, update, view } from '../app/model.js'

// Public directory entries are distinct from the memberships that permit ride access.
function fixture(){
  const groups = [
    ['office','BSH','Whitefield','campus'],
    ['neighbor','Orbit','Whitefield','campus'],
    ['campus','Sattva','Whitefield'],
    ['school','Gopalan School','Hoodi'],
    ['unrelated','Other','Whitefield'],
  ]
  const state = {
    users: {}, rides: [], flags: [], links: [],
    dir: groups.map(([id,co,area,parent])=>({
      id, co, area, parent, type:id==='school'?'School':'Workplace',
      status:'Approved', aliases:[]
    }))
  }
  const enroll=(user,gid,status='Confirmed')=>{
    state.users[user]??={ name:user }
    state.links.push({ id:user+'-'+gid, user, gid, status })
    sync(state)
  }
  enroll('driver','neighbor')
  enroll('poster','school')
  enroll('rider','office')
  enroll('parent','campus')
  enroll('outsider','unrelated')
  enroll('outsider','school','Pending')
  const date=day(2)
  const post=(user='driver',extra={})=>{
    update(state,user,{
      op:'post',activeId:user==='poster'?'school':'neighbor',
      kind:'offer', start:'Gopalan School', via:'Marathahalli',
      end:'HSR Layout', date, time:'18:00', limit:1, vehicle:'Car',
      point:'Synthetic landmark',cost:60,...extra
    })
    return state.rides[0]
  }
  const find=(user='rider',options={})=>{
    const {rides,me}=view(state,user)
    return communityFeed(rides,me.groups[0],{
      memberships:me.groups, limit:1, tab:'offer', vehicle:'Any vehicle',
      from:'Gopalan School',to:'HSR',search:true,groupId:'discover',when:date,
      ...options
    })
  }
  const join=(user,ride,activeId,extra={})=>update(state,user,{
    op:'join',id:ride.id,revision:ride.revision,activeId,
    from:ride.start,to:ride.end,...extra
  })
  return {state, enroll, post, find, join, date}
}

test('Discovery retains nearby and joined offers once, with the right membership for each',()=>{
  const {post,enroll,find}=fixture()
  enroll('rider','school')
  const nearby=post(), school=post('poster',{limit:0})
  const ids=options=>find('rider',options).map(r=>r.id).sort()
  assert.deepEqual(ids({search:false,groupId:undefined}),[nearby.id])
  assert.deepEqual(ids({search:false}),[nearby.id,school.id].sort())
  assert.deepEqual(ids({groupId:''}),[school.id])
  assert.deepEqual(ids({groupId:'office'}),[])
  assert.deepEqual(ids({groupId:'range'}),[nearby.id])
  assert.deepEqual(ids({groupId:'school'}),[school.id])
  assert.deepEqual(ids({groupId:'stale'}),[])
  assert.deepEqual(ids({}),[nearby.id,school.id].sort())
  assert.equal(find().find(r=>r.id===nearby.id).viaGroup.gid,'office')
  assert.equal(find().find(r=>r.id===school.id).viaGroup.gid,'school')
  assert.deepEqual(ids({limit:0}),[school.id])
  enroll('rider','neighbor')
  assert.deepEqual(ids({}),[nearby.id,school.id].sort())
  assert.equal(find().find(r=>r.id===nearby.id).viaGroup.gid,'neighbor')
})

test('Direct response from a pending or unrelated member fails even with a private ride ID',()=>{
  const {post,state,find,join}=fixture()
  const ride=post('poster',{limit:0,start:'Private stop',point:'Restricted landmark'})
  const snapshot=view(state,'outsider')
  assert.deepEqual(snapshot.rides,[])
  for(const value of [ride.id,ride.start,ride.point])
    assert.equal(JSON.stringify(snapshot).includes(value),false)
  for(const groupId of ['discover','','school','range'])
    assert.deepEqual(find('outsider',{groupId,from:ride.start,limit:4}),[])
  for(const gid of ['school','unrelated'])assert.throws(()=>join('outsider',ride,gid))
  assert.equal(ride.guest,undefined)
  assert.equal(ride.revision,0)
})

test('Revoked membership removes discovery and prevents booking from a previously open card',()=>{
  const {post,state,enroll,find,join}=fixture()
  enroll('rider','school')
  const ride=post('poster',{limit:0})
  const [card]=find('rider',{groupId:'school'})
  assert.equal(card.id,ride.id)
  update(state,'poster',{op:'member',lid:'rider-school',status:'Suspended',reason:'Review'},true)
  assert.equal(view(state,'rider').rides.length,0)
  assert.deepEqual(find('rider',{groupId:'school'}),[])
  assert.throws(()=>join('rider',card,card.viaGroup.gid))
  assert.throws(()=>join('rider',card,'office'))
  assert.equal(ride.guest,undefined)
})

test('Parent shares reach parent and sibling members without exposing sibling-only rides',()=>{
  const {post,state,find,join}=fixture()
  const family=post('driver',{limit:5})
  post('driver',{limit:0,time:'18:15'})
  assert.deepEqual(find('parent',{groupId:''}).map(r=>r.id),[family.id])
  assert.deepEqual(find('parent').map(r=>r.id),[family.id])
  assert.deepEqual(find('rider',{groupId:'range',limit:5}).map(r=>r.id),[family.id])
  assert.deepEqual(view(state,'outsider').rides,[])
  assert.throws(()=>join('outsider',family,'unrelated'))
  join('parent',family,'campus')
  update(state,'parent',{op:'pause',gid:'campus',reason:'Review'},true)
  assert.deepEqual(view(state,'rider').rides,[])
  assert.throws(()=>update(state,'driver',{op:'approve',id:family.id,revision:1}))
})

test('Explicit pickup and drop types exclude similar names but retain ordered typo matches',()=>{
  const {post,find,date,join}=fixture()
  const good=post()
  for(const [i,type] of ['College','Mall','Apartments'].entries())
    post('driver',{start:'Gopalan '+type,time:'18:0'+(i+1)})
  post('driver',{end:'HSR School',time:'18:15'})
  const exact={groupId:'range',to:'HSR Layout'}
  assert.deepEqual(find('rider',exact).map(r=>r.id),[good.id])
  assert.deepEqual(find('rider',{...exact,when:day(3)}),[])
  assert.deepEqual(find('rider',{...exact,vehicle:'Bike'}),[])
  assert.deepEqual(find('rider',{...exact,from:'HSR',to:'Marathalli'}),[])
  const [card]=find('rider',{...exact,when:date,from:'Goplaan Sch',to:'Marathalli'})
  assert.equal(card.id,good.id)
  assert.deepEqual([card.pickup,card.drop],[good.start,good.via])
  assert.throws(()=>join('rider',card,card.viaGroup.gid,{from:'Gopalan College'}))
  join('rider',card,card.viaGroup.gid,{from:card.pickup,to:card.drop})
  assert.equal(good.to,'Marathahalli')
})

test('No repeated normalized stops or identical or reversed boarding segments',()=>{
  const {post,join,state,find}=fixture()
  for(const via of [' gOpALAN   school ', ' HSR layout '])
    assert.throws(()=>post('driver',{via}),/different stops/)
  assert.equal(state.rides.length,0)
  const ride=post()
  for(const [from,to] of [[ride.start,ride.start],[ride.end,ride.via],[ride.via,ride.start]]){
    assert.deepEqual(find('rider',{groupId:'range',from,to}),[])
    assert.throws(()=>join('rider',ride,'office',{from,to}),/travel order/)
  }
  assert.equal(ride.revision,0)
})

test('Request boards retain eligible responses while filtering by kind and date',()=>{
  const {post,find}=fixture()
  const request=post('driver',{kind:'request',via:'',vehicle:'Either'})
  post()
  const filters={tab:'request',vehicle:'Bike'}
  assert.deepEqual(find('rider',filters).map(r=>r.id),[request.id])
  assert.deepEqual(find('rider',{...filters,groupId:''}),[])
  assert.deepEqual(find('rider',{...filters,when:day(3)}),[])
})
