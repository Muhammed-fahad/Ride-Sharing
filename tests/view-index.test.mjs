import {test} from 'node:test'
import assert from 'node:assert/strict'
import {day, update, view} from '../app/model.js'
import {directoryView, sync} from '../app/directory.js'

function fixture() {
  const group = {id:'g', co:'Wayfolk', type:'Workplace', area:'Hoodi', status:'Approved'}
  const board = {
    dir:[group], flags:[], users:{driver:{name:'Driver'}, rider:{name:'Rider'}, pending:{name:'Pending'}},
    links:[
      {id:'d', user:'driver', gid:'g', status:'Confirmed'},
      {id:'r', user:'rider', gid:'g', status:'Confirmed', manager:true},
      {id:'p', user:'pending', gid:'g', status:'Pending', code:'private', votes:['driver']}
    ],
    invites:[{gid:'g', code:'invite', expires:Date.now()+3600000}],
    rides:[{id:'ride', owner:'driver', p:{gid:'g', name:'Driver'}, limit:0, date:day(1), time:'12:00'}]
  }
  sync(board)
  return board
}

test('Directory, endorsements and rides share current eligibility on every read', () => {
  const s = fixture()
  const original = structuredClone(s)
  const first = view(s,'rider')
  assert.equal(first.rides.length,1)
  assert.equal(first.invites.length,1)
  assert.deepEqual(first.memberships[2].endorsements,['Driver'])
  assert.equal(first.memberships[2].code,undefined)
  assert.deepEqual(s,original)

  update(s,'driver',{op:'member', lid:'r', status:'Suspended', reason:'Review'},true)
  const after = view(s,'rider')
  assert.deepEqual(after.invites,[])
  assert.deepEqual(after.rides,[])
  assert.equal(after.reviewer,false)
  assert.deepEqual(after.memberships.map(l=>l.id),['r'])

  update(s,'driver',{op:'member', lid:'r', status:'Confirmed'},true)
  assert.equal(view(s,'rider').rides.length,1)
  assert.deepEqual(directoryView(s,'rider',false).invites,[])
  update(s,'driver',{op:'pause',gid:'g',reason:'Review'},true)
  assert.deepEqual(view(s,'pending').memberships[0].endorsements,[])
})

test('Duplicate legacy entries preserve first-match group and membership semantics', () => {
  const s=fixture()
  s.links.unshift({...s.links[0], id:'old',status:'Suspended'})
  assert.deepEqual(view(s,'rider').rides,[])
  assert.deepEqual(view(s,'pending').memberships[0].endorsements,[])
  s.links.reverse()
  assert.equal(view(s,'rider').rides.length,1)
  s.dir.unshift({...s.dir[0],status:'Paused'})
  assert.deepEqual(view(s,'rider').rides,[])
  assert.deepEqual(view(s,'rider').invites,[])
  s.dir.reverse()
  assert.equal(view(s,'rider').rides.length,1)
})

test('Ride and directory reads use a bounded number of scans per array', () => {
  const s=fixture()
  const n=150
  for(let i=0;i<n;i++){
    s.dir.unshift({id:'g'+i,status:'Approved'})
    s.links.unshift({user:'u'+i,gid:'g'+i,status:'Confirmed'})
    s.rides.push({...s.rides[0],id:'trip'+i})
  }
  // Count array element reads rather than relying on elapsed time on a CI worker.
  let visits=0
  for(const prop of ['links','dir']){
    s[prop]=new Proxy(s[prop],{get(target,k,receiver){
      if(typeof k==='string' && /^\d+$/.test(k))visits++
      return Reflect.get(target,k,receiver)
    }})
  }
  assert.equal(view(s,'rider').rides.length,n+1)
  assert.ok(visits<10*n, 'Repeated full scans detected: '+visits)
})
