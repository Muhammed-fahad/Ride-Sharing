import {validMapReply} from "../app/domain/responses.ts"
import test from "node:test"
import assert from "node:assert/strict"
import {plan,normalize,provider} from "../app/api/maps/provider.js"

test("only bounded India place searches are forwarded, with no account or session",async()=>{
  const job=plan({op:"suggest",text:"  Station ",account:"private"})
  const result=await provider(job,"test",async(url,opts)=>{
    assert.equal(opts.redirect,"error")
    assert.equal(new URL(url).searchParams.get("filter"),"countrycode:in")
    assert.ok(!url.includes("private"))
    return Response.json({results:[{country_code:"in",name:"Station",city:"City",formatted:"Station, City",lat:12.97781,lon:77.60023,extra:"private"}]})
  })
  assert.deepEqual(result.places,[{point:[12.978,77.6],name:"Station, City",label:"Station, City"}])
  for(const text of ["a","a".repeat(81),"a\nbc"])assert.throws(()=>plan({op:"suggest",text}))
})
test("driving preview rounds pins, maintains leg order and rejects distant snaps",()=>{
  const job=plan({op:"route",points:[[12.9911,77.6],[13,77.6],[13.01,77.61]]})
  assert.equal(job.params.traffic,"approximated")
  assert.equal(job.params.waypoints,"12.991,77.6|13,77.6|13.01,77.61")
  const coordinates=[[[77.6,12.991],[77.6,13]],[[77.6,13],[77.61,13.01]]]
  const data={features:[{geometry:{type:"MultiLineString",coordinates},properties:{distance:2712,time:301}}]}
  const result=normalize(job,data)
  assert.equal(result.minutes,6)
  assert.equal(result.km,"2.7")
  assert.deepEqual(result.legs[1][1],[13.01,77.61])
  assert.equal(result.firstLeg,undefined)
  data.features[0].properties.legs=[{distance:1010,time:123},{}]
  assert.deepEqual(normalize(job,data).firstLeg,{metres:1010,seconds:123})
  data.features[0].properties.legs[0].time=302
  assert.equal(normalize(job,data).firstLeg,undefined)
  coordinates[1][1]=[0,0]
  assert.throws(()=>normalize(job,data))
  for(const points of [[],[[0,0],[0,0]],[[0,0],[91,0]],[[0,0],null]])assert.throws(()=>plan({op:"route",points}))
})

test("map operations require the original verified board session and omit identifiers in logs",async t=>{
  const {registerHooks}=await import("node:module")
  const {boardSession}=await import("../app/board-session.js")
  const {mapsCall}=await import("../app/maps-client.js")
  const logs=[]
  t.mock.method(console,"info",line=>logs.push(line))
  const stubs={
    "../../chatgpt-auth":"export const getChatGPTUser=()=>({userId:'operator-private'})",
    "cloudflare:workers":"export const env={DB:{prepare:()=>({first:async()=>env.tick,bind:()=>({first:async()=>null})})}}",
    "./position.js":"export const position=(_db,_uid,{op})=>({begin:{session:'test'},watch:{point:null},fix:{expires:1},stop:{stopped:true}}[op])",
    "../mobile/service.js":"export const isVerified=()=>true"
  }
  const hook=registerHooks({resolve(id,ctx,next){
    if(ctx.parentURL?.endsWith("/maps/route.js")&&Object.hasOwn(stubs,id))
      return {url:"data:text/javascript,"+encodeURIComponent(stubs[id]),shortCircuit:true}
    return next(id,ctx)
  }})
  t.after(()=>hook.deregister())
  const {POST}=await import("../app/api/maps/route.js")
  const client=boardSession(async(url,options)=>{
    if(url==="/api/board"){
      const nonce=options.headers.get("X-Wayfolk-Session")
      const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(["wayfolk.viewer",nonce,"operator-private"])))
      return new Response(null,{headers:{"X-Wayfolk-Viewer":Buffer.from(hash).toString("hex")}})
    }
    return POST(new Request("https://example.invalid"+url,options))
  })
  const read=()=>mapsCall(client,{op:"capabilities"})
  await assert.rejects(read)
  await client("/api/board",{})
  assert.deepEqual(await read(),{places:false,tracking:false})
  await assert.rejects(()=>mapsCall(client,{op:"suggest",text:"secret-place"}))
  await assert.rejects(()=>mapsCall(client,{op:"begin",id:"secret-ride"}))
  const {env}=await import("data:text/javascript,"+encodeURIComponent(stubs["cloudflare:workers"]))
  env.WAYFOLK_TRIP_SHARING="enabled"
  assert.equal((await read()).tracking,false)
  env.tick=Date.now()
  assert.equal((await read()).tracking,true)
  for(const op of ["begin","watch","fix"])assert.deepEqual(await mapsCall(client,{op}),{begin:{session:"test"},watch:{point:null},fix:{expires:1}}[op])
  env.tick-=151000
  assert.equal((await read()).tracking,false)
  for(const op of ["begin","watch","fix"])await assert.rejects(()=>mapsCall(client,{op}))
  assert.deepEqual(await mapsCall(client,{op:"stop"}),{stopped:true})
  env.WAYFOLK_TRIP_SHARING="disabled"
  assert.deepEqual(await mapsCall(client,{op:"stop"}),{stopped:true})
  assert.doesNotMatch(logs.join(""),/operator-private|secret-place|secret-ride/)
})

test("directions send one rounded pin, never a ride, origin or user",async()=>{
  const {navigationUrl}=await import("../app/maps-client.js")
  const url=new URL(navigationUrl([12.97157,77.59831],"Bike"))
  assert.deepEqual(Object.fromEntries(url.searchParams),{api:"1",destination:"12.972,77.598",travelmode:"two-wheeler",dir_action:"navigate"})
  assert.equal(navigationUrl(null),null)
  assert.equal(navigationUrl([12,181]),null)
})

test("provider diagnostics identify rejected access without disclosing secrets or locations",async t=>{
  const logs=[]
  t.mock.method(console,"info",line=>logs.push(JSON.parse(line)))
  const job=plan({op:"suggest",text:"Private location"})
  for(const status of [401,403,429,500]){
    await assert.rejects(provider(job,"hidden",async()=>new Response(null,{status})))
  }
  const data=await provider(job," hidden ",async url=>{
    assert.equal(new URL(url).searchParams.get("apiKey"),"hidden")
    return Response.json({results:[null,{name:"Gate",formatted:"Gate",lat:12,lon:77,country_code:"in"}]})
  })
  assert.equal(data.places.length,1)
  assert.deepEqual(logs.map(x=>x.outcome),["access_denied","access_denied","rate_limit","upstream","ok"])
  for(const row of logs) assert.deepEqual(Object.keys(row),["event","operation","outcome","durationMs"])
  assert.doesNotMatch(JSON.stringify(logs),/hidden|Private location|Gate/)
})

test("Walking uses two rounded pins, no car traffic and rejects distant road snaps",()=>{
  const job=plan({op:"walk",points:[[12.9712,77.6],[12.975,77.6]]})
  assert.equal(job.params.mode,"walk")
  assert.equal(job.params.traffic,undefined)
  assert.equal(job.params.waypoints,"12.971,77.6|12.975,77.6")
  const coordinates=[[[77.6,12.971],[77.6,12.975]]]
  const response={features:[{geometry:{type:"MultiLineString",coordinates},properties:{distance:511.6,time:401}}]}
  assert.ok(validMapReply({op:"walk"},normalize(job,response)))
  assert.ok(!validMapReply({op:"walk"},{minutes:5,distance:320,point:[0,0]}))
  assert.deepEqual(normalize(job,response),{distance:512,minutes:7})
  coordinates[0][0][1]=12.973
  assert.throws(()=>normalize(job,response))
  for(const points of [[],[[0,0],[0,0]],[[12,77],[13,77]],[[0,0],[0,.001],[0,.002]]])
    assert.throws(()=>plan({op:"walk",points}))
})

test("Landmarks use bounded public categories around a rounded pin",async()=>{
  const job=plan({op:"landmarks",points:[[12.97123,77.61234]],categories:"private"})
  const data=await provider(job,"test",async url=>{
    const u=new URL(url)
    assert.equal(u.pathname,"/v2/places")
    assert.equal(u.searchParams.get("filter"),"circle:77.612,12.971,600")
    assert(!url.includes("private"))
    return Response.json({features:[{properties:{country_code:"in",lat:12.9712,lon:77.612,name:"Metro",formatted:"Metro entrance",raw:"omit"}}]})
  })
  assert.ok(validMapReply({op:"landmarks"},data))
  assert.deepEqual(data.places,[{name:"Metro",label:"Metro entrance",point:[12.971,77.612]}])
})
