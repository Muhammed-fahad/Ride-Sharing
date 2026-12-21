import test from "node:test"
import assert from "node:assert/strict"
import {parsePin,publicPins,plot,metres} from "../app/geo.js"
import {discover} from "../app/feed.js"
import {update,view} from "../app/model.js"
import {sync} from "../app/directory.js"
const p={gid:"g",area:"Zone",co:"A"}
const r={id:"offer",kind:"offer",vehicle:"Car",p,date:"2031-01-01",time:"12:00",limit:0,
 start:"A",via:"B",via2:"C",end:"D",pins:[[0,.004],[0,.002],[0,.001],[0,0]],viaMinutes:5,via2Minutes:10,detourMinutes:3}
const q={tab:"offer",groupId:"g",vehicle:"Any vehicle",search:true,from:"ignored",to:"D",exactTo:true,when:r.date,near:{point:[0,0],radius:500}}
const find=(rows,extra={})=>discover(rows,p,{...q,...extra},0).rides
test("Public pins have bounded precision and reject malformed or partial data",()=>{
  assert.deepEqual(parsePin(" -0.0001, 0.0018 "),[0,.002])
  assert.equal(parsePin(""),null)
  for(const bad of ["1,","x,2","-91,0","1,181","0,0,0"])assert.throws(()=>parsePin(bad))
  for(const bad of [null,[],[[0,0]],[[NaN,0],null],[[0,0,1],null],["1",null]])assert.throws(()=>publicPins(bad,2))
  assert.deepEqual(publicPins([null,null],2),{})
})
test("Closest eligible stop precedes destination, exact destination cannot serve as pickup",()=>{
  assert.equal(find([r])[0].pickup,"C")
  assert.equal(find([r],{to:"C"})[0].pickup,"B")
  assert.equal(find([r],{directOnly:true})[0].pickup,"A")
  assert.equal(find([r],{to:"A"}).length,0)
  assert.equal(find([r],{near:{point:[0,0],radius:100}}).length,0)
  assert.equal(find([r],{maxDetourMinutes:2}).length,0)
})
test("No hidden, unpinned, pending or out-of-date rides and no device point in results",()=>{
  const others=[{pins:undefined},{status:"Pending"},{p:{...p,gid:"h"}},{date:"2031-01-02"},{vehicle:"Bike"}]
  const found=find([...others.map((x,i)=>({...r,id:String(i),...x})),r],{vehicle:"Car"})
  assert.deepEqual(found.map(x=>x.id),[r.id])
  assert.equal(found[0].near,undefined)
  assert.equal(found[0].pickupMetres,111)
  assert.equal(find([{...r,pins:undefined}],{near:null,from:"A",exactFrom:true}).length,1)
})
test("Geographic plot crosses date line locally and handles co-located pins",()=>{
  assert.ok(metres([0,179.999],[0,-179.999])<225)
  const [a,b,c]=plot([[0,179.999],[0,-179.999],null])
  assert.ok(a[0]<b[0]);assert.equal(c,null)
  assert.deepEqual(plot([[0,0],[0,0]]),[[150,80],[150,80]])
})
test("Post API stores only rounded pins under existing membership rules",()=>{
  const s={users:{a:{name:"A"},b:{name:"B"}},dir:[{id:"g",co:"G",type:"Club",area:"Z",status:"Approved"}],
    links:[{id:"a",user:"a",gid:"g",status:"Confirmed"}],flags:[],rides:[]}
  sync(s)
  const action={...r,op:"post",activeId:"g",cost:0,point:"Gate",near:q.near,pins:[[0,.0044],null,null,null]}
  assert.throws(()=>update(s,"a",{...action,pins:[[0,0]]}))
  update(s,"a",action)
  assert.deepEqual(s.rides[0].pins,[[0,.004],null,null,null])
  assert.ok(!("near" in s.rides[0]))
  assert.deepEqual(view(s,"b").rides,[])
})
