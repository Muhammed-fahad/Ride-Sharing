import {voice} from "../app/api/maps/voice.js"
import {personal} from "../app/api/maps/personal.js"
import {searchDraft} from "../app/api/maps/draft.js"
import {chat,queueTripNotice} from "../app/api/maps/chat.js"
import {manageDevice,submitDevice} from "../app/api/tracker/session.js"
import assert from "node:assert/strict"
import {Miniflare} from "./local-runtime.mjs"
import {readFileSync,readdirSync} from "node:fs"
import {readState,commitState} from "../app/api/board/store.js"
import {position} from "../app/api/maps/position.js"

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try{
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql).run()
  const now=Date.parse("2026-12-26T13:00:00+05:30"),id=crypto.randomUUID()
  const ride={id,owner:"a",guest:"b",kind:"offer",p:{gid:"g"},peer:{gid:"g"},parentRide:"parent",
    date:"2026-12-26",time:"13:00",durationMinutes:30,status:"Confirmed"}
  const put=(key,row)=>db.prepare("INSERT OR REPLACE INTO community_records VALUES(?,?)").bind(key,JSON.stringify(row)).run()
  await put("dir/g",{status:"Approved"})
  for(const user of ["a","b","outsider"]){
    await put("links/"+user,{user,gid:"g",status:"Confirmed"})
    await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind(user,now+7200000).run()
  }
  const call=(user,op,args={},ms=0)=>position(db,user,{op,id,...args},now+ms)
  await put("rides/"+id,ride)
  const config={DB:db,WAYFOLK_TURN_URL:"turns:relay.example.invalid:5349?transport=tcp",WAYFOLK_TURN_SECRET:crypto.randomUUID()}
  const tokenVoice=crypto.randomUUID()
  const sdp="v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=candidate:1 1 udp 1 192.0.2.1 5349 typ relay\r\n"
  const requestVoice=(user,op,offset=0,data={})=>voice(config,user,{op,id,token:tokenVoice,sdp,...data},now+offset)
  assert.equal(await voice({DB:db},"a",{op:"voiceRelay",id},now),null)
  assert.equal(await requestVoice("outsider","voiceRelay"),null)
  assert.equal(await requestVoice("b","voiceRelay",-900001),null)
  const ice=await requestVoice("a","voiceRelay")
  assert.equal(ice.urls,config.WAYFOLK_TURN_URL)
  assert.ok(ice.credential&&!JSON.stringify(ice).includes(config.WAYFOLK_TURN_SECRET))
  assert.equal(await requestVoice("a","voiceOffer",0,{sdp:sdp.replace("relay","host")}),null)
  assert.equal(await requestVoice("a","voiceOffer",0,{sdp:sdp.replace("audio","video")}),null)
  assert.ok(await requestVoice("a","voiceOffer"))
  assert.equal(await requestVoice("outsider","voicePoll"),null)
  assert.ok((await requestVoice("b","voicePoll",45000)).idle)
  assert.equal(await requestVoice("b","voiceOffer"),null)
  assert.equal(await requestVoice("a","voiceAnswer"),null)
  assert.equal((await requestVoice("b","voicePoll")).sdp,sdp)
  assert.ok(await requestVoice("b","voiceAnswer"))
  assert.equal((await requestVoice("a","voicePoll")).connected,1)
  assert.equal(await requestVoice("outsider","voiceEnd"),null)
  assert.ok((await requestVoice("a","voicePoll",120000)).idle)
  assert.ok(await requestVoice("b","voiceEnd"))
  assert.ok((await requestVoice("a","voicePoll")).idle)
  const draft={op:"draftSave",gid:"g",query:{from:"School",to:"Park",kind:"offer",date:"2026-12-26",time:"13:00",other:"private"},pins:[[12.1234,77.2345],null]}
  const checkDraft=(user,gid="g",ms=0)=>searchDraft(db,user,{op:"draftRead",gid},now+ms)
  assert.equal(await searchDraft(db,"a",{...draft,gid:"other"},now),null)
  assert.equal(await searchDraft(db,"a",{...draft,pins:[[100,0],null]},now),null)
  assert.ok((await searchDraft(db,"a",draft,now)).saved)
  assert.equal((await checkDraft("b")).saved,false)
  assert.equal((await checkDraft("a","other")).saved,false)
  assert.equal((await checkDraft("a")).draft.other,undefined)
  assert.equal((await checkDraft("a")).draft.pins[0][0],12.123)
  assert.equal((await checkDraft("a","g",1800000)).saved,false)
  await searchDraft(db,"a",{op:"draftClear",gid:"g"},now)
  assert.equal((await checkDraft("a")).saved,false)
  const route={...draft,...draft.query,label:"Morning",slot:0,op:"favouriteSave"}
  const prefs=(op,params={},user="a")=>personal(db,user,{op,...params},now)
  assert.equal(await prefs("",{...route,gid:"other"}),null)
  assert.equal(await prefs("",{...route,slot:3}),null)
  assert.equal(await prefs("",{...route,pins:[[100,0],null]}),null)
  assert.deepEqual((await prefs("",route)).routes,[{slot:0,label:"Morning",start:"School",end:"Park",pins:[[12.123,77.234],null]}])
  assert.deepEqual((await prefs("favourites",{gid:"g"},"b")).routes,[])
  assert.deepEqual((await prefs("favourites",{gid:"other"})).routes,[])
  await prefs("favouriteRemove",{gid:"g",slot:0},"b")
  assert.equal((await prefs("favourites",{gid:"g"})).routes.length,1)
  assert.deepEqual((await prefs("favouriteRemove",{gid:"g",slot:0})).routes,[])
  assert.equal(await prefs("feedbackSave",{score:6,topic:"pickup"}),null)
  assert.equal(await prefs("feedbackSave",{score:4,topic:"free text"}),null)
  await prefs("feedbackSave",{score:4,topic:"booking"})
  assert.deepEqual(await prefs("feedbackRead",{},"b"),{})
  await prefs("feedbackSave",{score:3,topic:"search"})
  assert.deepEqual(await prefs("feedbackRead"),{score:3,topic:"search"})
  await prefs("feedbackClear")
  assert.deepEqual(await prefs("feedbackRead"),{})
  const msg={op:"chatSend",id,body:"West gate",token:crypto.randomUUID()}
  const read={op:"chatRead",id}
  assert.equal(await chat(db,"outsider",msg,now),null)
  assert.equal(await chat(db,"b",{...msg,body:"123456"},now),null)
  for(const u of ["a","b","outsider"])await db.prepare("INSERT INTO trip_push(account,endpoint,expires) VALUES(?,?,?)").bind(u,"fixture-"+u,now+900000).run()
  let notified=0
  for(let i=0;i<2;i++)assert.ok((await chat(db,"a",msg,now,async()=>{
    notified++
    assert.equal(await queueTripNotice(db,"a",msg,now),true)
  })).sent)
  assert.equal(notified,1)
  assert.deepEqual((await db.prepare("SELECT account FROM trip_push WHERE pending>0").all()).results,[{account:"b"}])
  const peek={op:"chatPeek",id}
  assert.deepEqual(await chat(db,"b",peek,now),{latest:now,ringing:0})
  assert.equal(await chat(db,"outsider",peek,now),null)
  assert.equal(await queueTripNotice(db,"outsider",msg,now),false)
  assert.equal((await chat(db,"a",{...msg,token:crypto.randomUUID()},now)).sent,false)
  assert.deepEqual((await chat(db,"b",read,now)).messages,[{body:"West gate",created:now,mine:0,remaining:900000}])
  assert.equal(await chat(db,"outsider",read,now),null)
  assert.equal(await chat(db,"b",read,now+1800000),null)
  assert.deepEqual(await chat(db,"b",read,now+900000),{messages:[]})
  const nextMessage={...msg,token:crypto.randomUUID()}
  assert.ok((await chat(db,"a",nextMessage,now+4000)).sent)
  assert.equal(await queueTripNotice(db,"a",nextMessage,now+4000),false)
  await put("trust/test",{kind:"block",user:"b",target:"a"})
  assert.equal(await chat(db,"a",read,now),null)
  await db.prepare("DELETE FROM community_records WHERE id='trust/test'").run()
  const env={DB:db,WAYFOLK_PHONE_TRACKING:"enabled",WAYFOLK_TRIP_SHARING:"enabled"}
  await db.prepare("INSERT INTO trip_cleanup VALUES(1,?)").bind(now).run()
  const pair=(user="a")=>manageDevice(db,user,{op:"pair",id,routeConsent:true},now)
  assert.equal(await pair("b"),null)
  const interrupted=await pair()
  await db.prepare("DELETE FROM trip_cleanup").run()
  assert.equal(await submitDevice(env,{op:"claim",code:interrupted.code},now),null)
  await db.prepare("INSERT INTO trip_cleanup VALUES(1,?)").bind(now).run()
  assert.equal(await submitDevice(env,{op:"claim",code:interrupted.code},now),null)
  const {code}=await pair()
  const claim={op:"claim",code}
  assert.equal(await submitDevice(env,claim,now+120000),null)
  assert.equal(await submitDevice({...env,WAYFOLK_PHONE_TRACKING:"disabled"},claim,now),null)
  const claims=await Promise.all([submitDevice(env,claim,now),submitDevice(env,claim,now)])
  assert.equal(claims.filter(Boolean).length,1)
  const {token}=claims.find(Boolean)
  assert.equal((await manageDevice(db,"a",{op:"deviceStatus",id},now)).fresh,false)
  const row=await db.prepare("SELECT session FROM trip_fix WHERE ride=?").bind(id).first()
  assert.ok(!row.session.includes(token)&&!row.session.includes(code))
  assert.equal(await submitDevice(env,{op:"watch",token},now),null)
  const upload={op:"fix",sampled:now,token,point:[12.97111,77.59123],accuracy:30}
  assert.equal(await submitDevice(env,{...upload,accuracy:251},now),null)
  assert.deepEqual(await submitDevice(env,upload,now),{expires:now+45000})
  assert.deepEqual((await call("b","watch")).point,[12.971,77.591])
  assert.equal(await submitDevice(env,upload,now),null)
  await manageDevice(db,"b",{op:"disconnect",id},now)
  const device=await manageDevice(db,"a",{op:"deviceStatus",id},now)
  assert.deepEqual(device,{connected:true,pairing:false,fresh:true,remaining:45000})
  assert.equal((await manageDevice(db,"a",{op:"deviceStatus",id},now+45000)).connected,false)
  await manageDevice(db,"a",{op:"disconnect",id},now)
  assert.equal(await submitDevice(env,{...upload,sampled:now+1},now+1),null)
  const next=await submitDevice(env,{op:"claim",code:(await pair()).code},now)
  await put("rides/"+id,{...ride,finishedAt:now})
  assert.equal(await submitDevice(env,{...upload,token:next.token},now),null)
  await submitDevice({...env,WAYFOLK_PHONE_TRACKING:"disabled"},{op:"stop",token:next.token},now)
  assert.equal((await manageDevice(db,"a",{op:"deviceStatus",id},now)).connected,false)
  await put("rides/"+id,ride)
  console.log("Phone pairing, single redemption, location access and revocation passed")
  assert.equal(await call("b","begin"),null)
  assert.equal(await call("a","begin",{},-900001),null)
  assert.equal(await call("a","begin",{},1800000),null)
  const {session}=await call("a","begin")
  const fix={session,point:[12.99999,77.12345],sampled:now}
  assert.equal(await call("outsider","fix",fix),null)
  assert.equal(await call("a","fix",{...fix,sampled:now-16000}),null)
  assert.ok(await call("a","fix",fix))
  assert.equal(await call("a","fix",fix),null)
  assert.equal(await call("outsider","watch"),null)
  assert.equal(await call("a","watch"),null)
  assert.deepEqual((await call("b","watch")).point,[13,77.123])
  assert.equal((await call("b","watch")).routeConsent,undefined)
  assert.equal((await call("b","watch",{},45000)).point,null)
  await put("links/b",{user:"b",gid:"g",status:"Suspended"})
  assert.equal(await call("b","watch"),null)
  await put("links/b",{user:"b",gid:"g",status:"Confirmed"})
  await call("a","stop",{session})
  assert.equal(await call("a","fix",fix),null)
  assert.equal((await call("b","watch")).point,null)
  const consent=await call("a","begin",{routeConsent:true})
  await call("a","fix",{...fix,session:consent.session})
  assert.equal((await call("b","watch")).routeConsent,true)
  assert.equal((await call("b","watch",{},45000)).routeConsent,undefined)
  await call("a","stop",{session:consent.session})
  assert.equal((await call("b","watch")).routeConsent,undefined)
  for(const patch of [{finishedAt:now},{archived:true},{status:"Pending"},{parentRide:null},{peer:{gid:"x"}}]){
    await put("rides/"+id,{...ride,...patch})
    assert.equal(await call("a","begin"),null)
    assert.equal(await call("b","watch"),null)
  }
  await put("rides/"+id,{...ride,kind:"request"})
  assert.ok(await call("b","begin"))
  assert.equal(await call("a","begin"),null)
  const cleanup=readFileSync("worker/index.ts","utf8").match(/prepare\("(DELETE FROM trip_fix WHERE expires<=\?)"\)/)[1]
  await db.prepare(cleanup).bind(now+45000).run()
  assert.equal(await db.prepare("SELECT ride FROM trip_fix").first(),null)
  await put("head","seed")
  const other=crypto.randomUUID()
  for(const revoke of [
    s=>{s.rides.find(r=>r.id===id).status="Cancelled"},
    s=>{s.links.find(l=>l.user==="b").status="Suspended"},
    s=>{s.dir[0].status="Suspended"},
    s=>{s.rides=s.rides.filter(r=>r.id!==id)}
  ]){
    await put("dir/g",{id:"g",status:"Approved"})
    for(const user of ["a","b","outsider"])await put("links/"+user,{id:user,user,gid:"g",status:"Confirmed"})
    await put("rides/"+id,ride)
    const live=await call("a","begin")
    assert.ok(await call("a","fix",{...fix,session:live.session}))
    await db.prepare("INSERT OR REPLACE INTO trip_fix(ride,session,driver,rider,lat,lng,sampled,expires) VALUES(?, 'separate', 'x', 'y', 1,2,?,?)").bind(other,now,now+45000).run()
    const stale=await readState(db)
    revoke(stale.state)
    await put("head",crypto.randomUUID())
    assert.equal(await commitState(db,stale),false)
    assert.equal(await db.prepare("SELECT COUNT(*) n FROM trip_fix").first("n"),2)
    const current=await readState(db)
    revoke(current.state)
    assert.equal(await commitState(db,current),true)
    assert.deepEqual((await db.prepare("SELECT ride FROM trip_fix").all()).results,[{ride:other}])
  }
  await put("rides/"+id,{...ride,kind:"request"})
  await db.prepare("DELETE FROM mobile_verification WHERE account='a'").run()
  assert.equal(await call("b","begin"),null)
  console.log("D1 location checks passed including role reversal, expiry, revocation and late fixes")
}finally{await mf.dispose()}
