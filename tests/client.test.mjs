import { test } from "node:test"
import assert from "node:assert/strict"
import { sendBoard } from "../app/board-client.js"

test("Lost responses retain one intent through manual retry, then clear it", async () => {
  const seen = []
  const action = {op:"join", id:"fixture"}
  const request = async (_, {headers,body}) => {
    seen.push(headers["Idempotency-Key"])
    assert.equal(body,JSON.stringify(action))
    if (seen.length === 1) throw Error("Offline")
    if (seen.length === 2) return new Response(null,{status:503})
    return Response.json({rides:[]})
  }
  await assert.rejects(sendBoard(action,request), /confirm/)
  await sendBoard(action,request)
  await sendBoard(action,request)
  assert.ok(seen[0])
  assert.deepEqual(seen.slice(0,3),Array(3).fill(seen[0]))
  assert.notEqual(seen[3],seen[0])
})

test("Only posts automatically retry a board race, once, using the original key",async()=>{
  for(const op of ["post","approve","leave","read"]){
    const keys=[]
    await assert.rejects(sendBoard({op},async(_, {headers})=>{
      keys.push(headers["Idempotency-Key"])
      return Response.json({code:"BOARD_CHANGED",error:"Refresh"},{status:409})
    }),/Refresh/)
    assert.equal(keys.length,op==="post"?2:1)
    if(op==="post") assert.equal(keys[0],keys[1])
    if(op==="read") assert.equal(keys[0],undefined)
  }
})
