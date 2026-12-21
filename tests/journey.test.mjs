import test from "node:test"
import assert from "node:assert/strict"
import {translate,words,indiaMobile} from "../app/journey.js"
import {sendBoard} from "../app/board-client.js"

test("Translated journeys have all keys and preserve arbitrary place names",()=>{
  for(const language of ["ta","kn"]){
    assert.equal(words[language].length,words.en.length)
    for(const label of words.en)assert.notEqual(translate(language,label),label)
    assert.equal(translate(language,"Synthetic gate"),"Synthetic gate")
  }
  assert.equal(translate("xx","To"),"To")
})
test("Indian mobile formatting accepts one country code only",()=>{
  for(const input of ["9000000000","+91 90000-00000"])assert.equal(indiaMobile(input),"+919000000000")
  for(const input of ["","1234567890","900000000","9e00000000","+91+919000000000","900000000000"])assert.equal(indiaMobile(input),"")
})
test("An expired mobile verification never auto-replays a write",async()=>{
  let calls=0
  await assert.rejects(sendBoard({op:"join",id:"test"},async()=>{
    calls++
    return Response.json({code:"VERIFY_MOBILE",error:"Verify mobile"},{status:403})
  }),{code:"VERIFY_MOBILE"})
  assert.equal(calls,1)
})
