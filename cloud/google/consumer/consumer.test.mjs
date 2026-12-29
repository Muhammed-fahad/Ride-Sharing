import {test} from "node:test"
import assert from "node:assert/strict"
import {once} from "node:events"
import {decode,persist,service} from "./server.mjs"
const event={id:"a".repeat(32),version:1,kind:"hold",created:Date.now()}
const envelope=data=>({subscription:"synthetic",message:{data:Buffer.from(JSON.stringify(data)).toString("base64")}})
test("closed event contract",()=>{
  assert.deepEqual(decode(envelope(event),"synthetic"),event)
  for(const extra of [{phone:"test"},{kind:"unexpected"},{version:2},{created:1},{id:"bad"}])
    assert.equal(decode(envelope({...event,...extra}),"synthetic"),null)
  assert.equal(decode(envelope(event),"wrong"),null)
})
test("only an existing event document counts as a successful replay",async()=>{
  const mock=status=>async url=>url.startsWith("http:")?Response.json({access_token:"fixture"}):
    Response.json({error:{status}},{status:409})
  assert.equal(await persist(event,"example",mock("ALREADY_EXISTS")),"duplicate")
  await assert.rejects(persist(event,"example",mock("ABORTED")))
})
test("HTTP delivery acknowledges only successful storage",async t=>{
  let n=0
  const app=service({SUBSCRIPTION:"synthetic"},async()=>{if(n++===0)throw Error()})
  app.listen(0,"127.0.0.1")
  await once(app,"listening")
  t.after(()=>app.close())
  const post=async data=>(await fetch("http://127.0.0.1:"+app.address().port+"/events",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(envelope(data))})).status
  assert.equal(await post({...event,extra:1}),400)
  assert.equal(await post(event),503)
  assert.equal(await post(event),204)
})

import {publisher} from "../publish.mjs"
test("publisher strips unrelated fields and requires full batch acknowledgement",async()=>{
  let length=0
  const publish=publisher("synthetic-dev",async()=>"fixture",async(url,options)=>{
    const {messages}=JSON.parse(options.body)
    assert.deepEqual(decode({subscription:"synthetic",message:messages[0]},"synthetic"),event)
    return Response.json({messageIds:Array(length).fill("synthetic")})
  })
  await assert.rejects(publish([event]))
  length=1
  await publish([{...event,member:"private",coordinates:[12,14]}])
})
