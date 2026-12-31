import test from "node:test"
import assert from "node:assert/strict"
import vm from "node:vm"
import {readFileSync} from "node:fs"
import {validEndpoint,pushConfig} from "../app/api/board/push.js"

test("push endpoints use known delivery hosts only, disabled without configuration",()=>{
  assert.equal(pushConfig({}),null)
  const path="fcm/send/"+"z".repeat(20)
  for(const url of ["http://fcm.googleapis.com/","https://fcm.googleapis.com.example.org/",
    "https://example.org/","https://fcm.googleapis.com@localhost/","https://fcm.googleapis.com:9090/"])
    assert.ok(!validEndpoint(url+path))
  assert.ok(validEndpoint("https://fcm.googleapis.com/"+path))
  assert.ok(validEndpoint("https://web.push.apple.com/"+"a".repeat(20)))
  assert.ok(validEndpoint("https://updates.push.services.mozilla.com/wpush/v2/"+"a".repeat(20)))
})

test("closed-app push renders a fixed notice even if a payload includes private details",async()=>{
  const handlers={},notices=[],opened=[]
  const self={addEventListener:(name,fn)=>handlers[name]=fn,
    registration:{showNotification:async(title,options)=>{
      assert.equal(options.tag,"wayfolk-trip")
      assert.equal(options.renotify,true)
      assert.notEqual(options.silent,true)
      notices.push([title,options.body])
    }},
    clients:{openWindow:async url=>opened.push(url)}}
  vm.runInNewContext(readFileSync("public/trip-worker.js","utf8"),{self})
  let task
  handlers.push({data:{text:()=>"Secret meeting point"},waitUntil:p=>task=p})
  await task
  assert.deepEqual(notices,[["Wayfolk","Open My rides to see an update."]])
  handlers.notificationclick({notification:{close(){}},waitUntil:p=>task=p})
  await task
  assert.deepEqual(opened,["/#my-rides"])
})
