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
