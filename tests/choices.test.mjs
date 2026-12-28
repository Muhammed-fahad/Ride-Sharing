import test from 'node:test'
import assert from 'node:assert/strict'
import {discover} from '../app/feed.js'
import {searchScope} from '../app/scope.js'

const group={gid:'office',co:'BSH',area:'Hoodi'}
const when='2026-12-20',now=Date.parse('2026-12-19T12:00:00Z')
const base={id:1,p:group,kind:'offer',vehicle:'Car',date:when,time:'18:00',limit:0,start:'Gopalan School',via:'Marathahalli',end:'HSR Layout'}
const college={...base,id:2,start:'Gopalan College'}
const options={from:'Gopalan',to:'Marathalli',tab:'offer',vehicle:'Any vehicle',when,groupId:'discover',limit:3,memberships:[group],search:true}
const find=(rows,changes={})=>discover(rows,group,{...options,...changes},now)

test('Explicit scope is stable from browse to results',()=>{
  for(const id of ['','range','office','discover'])assert.equal(searchScope(id,group,3),id)
})
test('Pick the exact institution before requesting an intermediate stop',()=>{
  const rows=[base,college]
  assert.deepEqual(find(rows).choices.sort(),['Gopalan College','Gopalan School'])
  const result=find(rows,{from:'Gopalan School',exactFrom:true})
  assert.deepEqual(result.choices,[])
  assert.deepEqual(result.rides.map(r=>[r.id,r.pickup,r.drop]),[[1,'Gopalan School','Marathahalli']])
  assert.deepEqual(find(rows,{from:'Gopalan School'}).rides.map(r=>r.id),[1])
})
test('Ineligible trips contribute neither suggestions nor ambiguity',()=>{
  const rows=[base,{...college,p:{...group,gid:'private'}},{...college,id:3,date:'2026-12-21'},{...college,id:4,status:'Booked'},{...college,id:5,vehicle:'Bike'}]
  const result=find(rows,{vehicle:'Car'})
  assert.equal(result.rides.length,1)
  assert.deepEqual(result.choices,[])
})
test('Disambiguate two possible drop-offs in travel order on one ride',()=>{
  const rows=[{...base,start:'Hoodi',via:base.start,end:college.start}]
  const result=find(rows,{from:'Hoodi',to:'Gopalan'})
  assert.equal(result.side,'drop')
  assert.equal(result.choices.length,2)
  assert.equal(find(rows,{from:'Hoodi',to:college.start,exactTo:true}).rides[0].drop,college.start)
  assert.equal(find(rows,{from:college.start,to:'Hoodi'}).rides.length,0)
})
