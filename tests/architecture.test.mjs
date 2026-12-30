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
  assert.doesNotMatch(source("queries"),/writeBatch|commitState|privateUpdate|flushPush|executeBoard|\.prepare\(/)
  assert.doesNotMatch(source("repository"),/fetch\(|Response\.json|flushPush|privateBoard/)
  for(const name of ["execute","matching","store"])assert.doesNotMatch(source(name),/\.prepare\(|\.batch\(/)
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

import {readdirSync} from "node:fs"
import {hold,confirm,release} from "../app/domain/booking.ts"
import {versionedBoard,versionHeader} from "../app/domain/contract.ts"
import {allocate,seatsLeft,reconcileSeats} from "../app/capacity.js"

test("domain modules do not depend on UI, HTTP handlers, storage or providers",()=>{
  const root=new URL("../app/domain/",import.meta.url)
  for(const name of readdirSync(root)){
    const source=readFileSync(new URL(name,root),"utf8")
    assert.doesNotMatch(source,/\b(?:fetch|localStorage|sessionStorage|window|document|D1Database|process)\b|\.prepare\(/,name)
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
