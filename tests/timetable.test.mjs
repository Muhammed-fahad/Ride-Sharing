import test from "node:test"
import assert from "node:assert/strict"
import { timetable, stopTime } from "../app/timetable.js"
const r={start:"A",via:"B",via2:"C",end:"D",viaMinutes:15,via2Minutes:35,detourMinutes:5,date:"2030-12-31",time:"23:45",durationMinutes:60}
test("Stop offsets are strictly increasing within total duration",()=>{
  assert.deepEqual(timetable(r,60),{viaMinutes:15,via2Minutes:35,detourMinutes:5})
  for(const change of [{via:""},{via2:""},{viaMinutes:0},{viaMinutes:35},{via2Minutes:60},{viaMinutes:2.5},{viaMinutes:"5"},{detourMinutes:-1},{detourMinutes:60},{detourMinutes:null}])
    assert.throws(()=>timetable({...r,...change},60))
})
test("Midnight pickup uses the next IST day and old posts have no invented estimates",()=>{
  assert.match(stopTime(r,"B"),/1 Jan.*12:00.*IST/i)
  assert.deepEqual(timetable({via:"B"},60),{})
  assert.equal(stopTime({...r,viaMinutes:undefined},"B"),null)
})
