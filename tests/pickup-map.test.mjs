import test from "node:test"
import assert from "node:assert/strict"
import {mapLandmarks,offset,projection,readMapPin,widths} from "../app/pickup-map.js"
import {metres} from "../app/geo.js"

test("Map filters invalid and duplicate pins, retaining distinct public stops with the same name",()=>{
  const source=[
    {point:[.00123,.00911],name:" Park "},{point:[.001,.009],name:"Park"},
    {point:[-.001,.009],name:"Park"},{point:["1",2],name:"String"},
    {point:[1,181],name:"Bad"},{point:[1,2,3],name:"Bad"},{point:[1,2],name:" "},null
  ]
  assert.deepEqual(mapLandmarks(source),[
    {name:"Park",point:[.001,.009]},{name:"Park",point:[-.001,.009]}
  ])
  assert.equal(source[0].point[0],.00123)
  assert.deepEqual(mapLandmarks(),[])
  assert.equal(readMapPin("999,1"),null)
  assert.equal(readMapPin(""),null)
  assert.deepEqual(readMapPin("0.00145, 0.00584"),[.001,.006])
})

test("North-up map reverses clicks to rounded coordinates across all zoom levels",()=>{
  for(let zoom=0;zoom<widths.length;zoom++){
    const view=projection([18.1,12],zoom)
    assert.deepEqual(view.position(.5,.5),[18.1,12])
    const pin=[18.101,12.001]
    const [x,y]=view.screen(pin)
    assert.ok(x>.5&&y<.5)
    assert.deepEqual(view.position(x,y),pin)
    assert.ok(Math.abs(metres([18.1,12],view.position(.75,.5))-view.scale)<60)
    assert.ok(view.pan(0,-1)[0]>18.1)
    assert.ok(view.pan(-1,0)[1]<12)
  }
})

test("Dateline wrapping keeps nearby stops visible and keyboard adjustments stay in bounds",()=>{
  const view=projection([0,179.999],3)
  const [x,y]=view.screen([0,-179.999])
  assert.ok(x>.5&&x<.6)
  assert.deepEqual(view.position(x,y),[0,-179.999])
  assert.deepEqual(offset([0,180],0,.001),[0,-179.999])
  assert.deepEqual(offset([90,0],.001,0),[90,0])
  assert.deepEqual(offset([-90,0],-.001,0),[-90,0])
  assert.equal(projection([90,0],3).position(.5,0),null)
})

test("Outside-map pointers and invalid projections cannot produce a pickup",()=>{
  const view=projection([0,0],1)
  for(const input of [NaN,Infinity,-1,1.001,".5",null]){
    assert.equal(view.position(input,.5),null)
    assert.equal(view.position(.5,input),null)
  }
  assert.throws(()=>projection([0,0],-1))
  assert.throws(()=>projection([91,0],0))
})
