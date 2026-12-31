import {test} from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {afterCommit,withBackground} from "../app/api/background.js"
import {readAction} from "../app/api/board/input.js"

test("concurrent requests retain distinct background task lifetimes",async()=>{
  const queues=[[],[]], gates=queues.map(()=>Promise.withResolvers())
  const done=[]
  await Promise.all(queues.map((queue,i)=>withBackground({waitUntil:p=>queue.push(p)},async()=>{
    await Promise.resolve()
    await afterCommit(async()=>{await gates[i].promise;done.push(i)})
  })))
  assert.deepEqual(done,[])
  assert.deepEqual(queues.map(q=>q.length),[1,1])
  gates[1].resolve()
  await queues[1][0]
  assert.deepEqual(done,[1])
  gates[0].resolve()
  await queues[0][0]
  assert.deepEqual(done,[1,0])
})

test("a rejected lifetime extension does not duplicate delivery",async()=>{
  let calls=0
  await withBackground({waitUntil(){throw Error()}},()=>afterCommit(async()=>{calls++}))
  assert.equal(calls,1)
})

test("chunked JSON rejects large bodies before parsing and preserves multi-byte places",async()=>{
  const req=chunks=>({headers:new Headers(),body:new ReadableStream({
    start(c){for(const chunk of chunks)c.enqueue(chunk);c.close()}
  })})
  const bytes=new TextEncoder().encode('{"from":"சேலம்"}')
  assert.deepEqual(await readAction(req([bytes.slice(0,10),bytes.slice(10)])),{from:"சேலம்"})
  await assert.rejects(readAction(req([new Uint8Array(32768),new Uint8Array(1)])),RangeError)
})

test("board query, persistence and mutation modules keep separate responsibilities",()=>{
  const source=name=>readFileSync(new URL("../app/api/board/"+name+".js",import.meta.url),"utf8")
  assert.doesNotMatch(readFileSync(new URL("../app/api/board/query.ts",import.meta.url),"utf8"),/writeBatch|commitState|privateUpdate|flushPush|executeBoard|\.prepare\(/)
  assert.doesNotMatch(readFileSync(new URL("../app/api/board/d1-board.ts",import.meta.url),"utf8"),/fetch\(|Response\.json|flushPush|privateBoard/)
  assert.doesNotMatch(readFileSync(new URL("../app/api/board/command.ts",import.meta.url),"utf8"),/\.prepare\(|\.batch\(/)
  assert.doesNotMatch(readFileSync(new URL("../app/api/board/prepare.ts",import.meta.url),"utf8"),/\.prepare\(|\.batch\(/)
  for(const name of ["matching","store"])assert.doesNotMatch(source(name),/\.prepare\(|\.batch\(/)
})

import {viewerFor} from "../app/api/session.js"
import {report} from "../scripts/metrics.mjs"

test("session continuity depends on both account and tab",async()=>{
  const tab=crypto.randomUUID()
  const original=await viewerFor(tab,"first")
  assert.equal(await viewerFor(tab,"first"),original)
  assert.notEqual(await viewerFor(tab,"second"),original)
  assert.notEqual(await viewerFor(crypto.randomUUID(),"first"),original)
  assert.equal(await viewerFor("bad","first"),null)
})

test("aggregate matching, query and command timing without storing trip details",async()=>{
  const rows=[]
  for(const stage of ["query","command"]){
    const traceId=crypto.randomUUID()
    for(const name of ["matching",stage])rows.push(JSON.stringify({event:"wayfolk.span",stage:name,traceId,durationMs:7,signal:"ok"}))
    rows.push(JSON.stringify({event:"wayfolk.http",traceId,status:200,durationMs:20,signal:"ok",endpoint:"board"}))
  }
  const summary=await report(rows)
  const {matching,query,command}=summary.http.board.spans
  assert.deepEqual([matching.count,query.count,command.count],[2,1,1])
})

import ts from "typescript"
import {readdirSync} from "node:fs"
import {hold,confirm,release} from "../app/domain/booking.ts"
import {versionedBoard,versionHeader} from "../app/domain/contract.ts"
import {allocate,seatsLeft,reconcileSeats} from "../app/capacity.js"

test("domain modules do not depend on UI, HTTP handlers, storage or providers",()=>{
  const root=new URL("../app/domain/",import.meta.url)
  for(const name of readdirSync(root)){
    const source=readFileSync(new URL(name,root),"utf8")
    // Inspect code, so UI copy such as "Pickup window ended" stays valid.
    const tree=ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true)
    function check(node){
      if(ts.isIdentifier(node))assert.doesNotMatch(node.text,/^(fetch|localStorage|sessionStorage|window|document|D1Database|process|prepare)$/,name)
      ts.forEachChild(node,check)
    }
    check(tree)
    for(const [,path] of source.matchAll(/(?:from\s+|import\s*\(?\s*)["']([^"']+)["']/g))
      assert.match(path,/^(?:\.\/[^/]+|\.\.\/(?:model|capacity|nearby)\.js)$/,name)
  }
})

test("the last seat survives failed confirmation and reopens on release",()=>{
  const parent={id:"a",capacity:1,revision:0}
  const booking={parentRide:"a",legs:[0,2]}
  hold(booking,"guest",{},"A","C",300,100)
  assert.throws(()=>allocate(parent,booking,()=>confirm(booking,300)))
  assert.equal(parent.revision,0)
  allocate(parent,booking,()=>confirm(booking,299))
  assert.equal(seatsLeft(parent,1,2),0)
  assert.equal(seatsLeft(parent,2,3),1)
  assert.throws(()=>allocate(parent,booking,()=>assert.fail("duplicate approval")))
  assert.throws(()=>confirm(booking,299))
  release(booking)
  reconcileSeats([parent,booking],parent.id)
  assert.equal(seatsLeft(parent,0,2),1)
  assert.equal(parent.revision,2)
})

test("legacy and v1 clients use the same handler and unsupported versions never mutate",async()=>{
  let calls=0
  for(const version of [null,"1","2"]){
    const req=new Request("https://example.test",{headers:version?{[versionHeader]:version}:{}})
    const res=await versionedBoard(req,async()=>{calls++;return new Response()})
    assert.equal(res.headers.get(versionHeader),"1")
    assert.equal(res.status,version==="2"?400:200)
  }
  assert.equal(calls,2)
})

import {validRequest,validReply,operations} from "../app/domain/operations.ts"
import {serveBoard} from "../app/api/board/store.js"
test("request contracts reject malformed operations before storage access",async()=>{
  for(const body of [{op:"toString"},{op:"unknown"},{op:"join",id:"r"},
    {op:"read",activityOnly:true,alternatives:true},{op:"board",id:"b",revision:-1,pickupCode:"123456"},
    {op:"member",lid:5,status:"Confirmed"},{op:"clearActivity",ids:"abc"}]){
    assert.equal(validRequest(body),false)
    const req=new Request("https://example.test",{method:"POST",headers:{"x-wayfolk":"1"},body:JSON.stringify(body)})
    const response=await serveBoard(req,null,{userId:"u"},false)
    assert.equal(response.status,400)
    assert.equal((await response.json()).code,"INVALID_ACTION")
  }
  for(const op of Object.keys(operations)){
    assert.equal(validReply({op},{rides:[]}),true)
    assert.equal(validReply({op},{users:{}}),false)
  }
  assert.ok(validReply({op:"read",activityOnly:true},{events:["e"]}))
  assert.ok(validReply({op:"read",alternatives:true},{options:[]}))
  assert.ok(!validReply({op:"read",checkBooking:"key"},{rides:[]}))
})

test("shared sizing and palette references resolve in the design system",()=>{
  const root=new URL("../app/",import.meta.url)
  const css=readdirSync(root).filter(f=>f.endsWith(".css")).map(f=>readFileSync(new URL(f,root),"utf8")).join("\n")
  const tokens=readFileSync(new URL("tokens.css",root),"utf8")
  for(const [,name] of css.matchAll(/var\((--wf-(?:space-|radius-|touch|gap|caption|small|label|body-size|pill|selected)[\w-]*)\)/g))
    assert.ok(tokens.includes(name+":"),name)
  for(const name of ["ink","sub","action","panel","canvas","danger","ok","warn"])
    assert.equal(tokens.split("--"+name+":").length,3,name)
})

import {prepareMatching} from "../app/api/board/matching.js"
test("matching consumes quota before reading the scoped board or routing",async()=>{
  const action={op:"read",query:{mode:"road",gid:"group"}}
  let checks=0
  const result=await prepareMatching({action,repository:{view:()=>assert.fail("read after denial")},
    allow:async()=>{checks++;return false},policy:{route:()=>assert.fail("routed after denial")}})
  assert.equal(result.status,429)
  assert.equal(checks,1)
  const policy={}
  const query={gid:"group"}
  assert.equal(await prepareMatching({action:{op:"read",query},policy,allow:async()=>true}),null)
  assert.equal(policy.query,query)
})
