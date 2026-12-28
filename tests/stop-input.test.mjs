import test from "node:test"
import assert from "node:assert/strict"
import {moveOption, popupGeometry, stopOptions} from "../app/stop-input.js"

const names=(...args)=>stopOptions(...args).map(row=>row.label)
test("Local completion uses only supplied stops, supports aliases and keeps stop labels",()=>{
  assert.deepEqual(names("Marathalli",[]),[])
  assert.deepEqual(names("Marathalli",["Marathahalli","Metro"]),["Marathahalli"])
  assert.deepEqual(names("ಹೂಡಿ",["Hoodi","Bellandur"]),["Hoodi"])
  assert.deepEqual(names("Goplaan school",["Gopalan School","Gopalan College"]),["Gopalan School"])
  assert.deepEqual(names("Gate 1",["Gate 2","Gate 10","Gate 1"]),["Gate 1"])
  assert.deepEqual(names("H",["HSR Layout","Bellandur"]),["HSR Layout"])
})
test("Save markers deduplicate without overriding posted spelling",()=>{
  const labels=Object.freeze(["Main Gate","main GATE","Metro","North Gate"])
  const saved=Object.freeze(["  main gate  ","Home"])
  assert.deepEqual(names("",labels,saved),["Main Gate","Home","Metro","North Gate"])
  assert.equal(stopOptions("",labels,saved)[0].saved,true)
  assert.deepEqual(names("Home",labels,[]),[])
})
test("Stop suggestions exclude invalid entries, stay bounded and prioritize exact matches",()=>{
  assert.deepEqual(names("",[42,null,"   ","X".repeat(51)],["too long"],4),[])
  assert.deepEqual(names("Hoodi",["Hoodi Station","Hoodi"],["Hoodi Gate"])[0],"Hoodi")
  assert.equal(names("",Array.from({length:100},(_,i)=>"Gate "+i)).length,6)
})
test("Keyboard movement wraps an explicit selection and handles shrinking results",()=>{
  assert.equal(moveOption(-1,2,1),0)
  assert.equal(moveOption(-1,2,-1),1)
  assert.equal(moveOption(0,2,-1),1)
  assert.equal(moveOption(1,2,1),0)
  assert.equal(moveOption(3,1,1),0)
  assert.equal(moveOption(0,0,-1),-1)
})
test("Popup fits narrow screens and opens above the field when the keyboard reduces height",()=>{
  const rect={width:360,left:180,top:350,bottom:398}
  const box=popupGeometry(rect,{width:320,height:370,top:100})
  assert.equal(box.left,10)
  assert.equal(box.width,300)
  assert.equal(box.transform,"translateY(-100%)")
  assert.ok(box.top-box.maxHeight>=110)
  const below=popupGeometry({...rect,top:30,bottom:76},{width:375,height:600,top:0})
  assert.equal(below.transform,"none")
  assert.equal(below.top,82)
  assert.ok(below.width+below.left<=365)
})

import {routeSuggestion} from "../app/stop-input.js"
test("Route corrections require a local, unambiguous label and keep both stops distinct",()=>{
  const labels=["Gopalan School","HSR Layout","Gopalan College"]
  const pair={from:"Gopalan School",to:"HSR Layout"}
  assert.deepEqual(routeSuggestion("Goplaan school","HSR",labels),pair)
  assert.deepEqual(routeSuggestion("Gopalan Sch","HSR Layout",[],labels),pair)
  assert.equal(routeSuggestion("Goplaan school","HSR",[]),null)
  assert.equal(routeSuggestion("Gopalan","HSR Layout",labels),null)
  assert.equal(routeSuggestion("Goplaan School","Gopalan School",labels),null)
  assert.equal(routeSuggestion("Gate 2","HSR Layout",["Gate 1"]),null)
  assert.equal(routeSuggestion(pair.from,pair.to,labels),null)
})
