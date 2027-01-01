import assert from "node:assert/strict"
import {readFileSync,readdirSync} from "node:fs"
import {Miniflare} from "./local-runtime.mjs"
import {handleBoard} from "../app/api/board/store.js"
import {sendBoard} from "../app/board-client.js"
import {pendingBookings} from "../app/recovery.js"
import {day} from "../app/model.js"
import {sync} from "../app/directory.js"

const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
try{
  const db=await mf.getD1Database("DB")
  for(const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql"))){
    for(const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql.trim()).run()
  }
  const ids=["owner","other"]
  const seed={users:{owner:{name:"Member"},other:{name:"Other"}},
    links:ids.map(user=>({user,id:user,gid:"team",status:"Confirmed"})),
    dir:[{id:"team",co:"Team",area:"Zone",type:"Club",aliases:[],status:"Approved"}],
    rides:[],flags:[],invites:[]}
  sync(seed)
  await db.prepare("INSERT INTO board(id,data,version) VALUES(1,?,0)").bind(JSON.stringify(seed)).run()
  const api=userId=>(url,opts)=>handleBoard(new Request("https://test.invalid"+url,opts),db,{userId},false)
  const owner=api("owner"),other=api("other")
  await sendBoard({op:"savePlace",label:"Private fixture"},owner)
  const post={op:"post",kind:"request",vehicle:"Either",limit:0,activeId:"team",start:"Gate",end:"Park",date:day(1),time:"17:42",cost:5,point:"Entrance",pins:[[.01,.02],null]}
  let commits=0
  await assert.rejects(sendBoard(post,async(...args)=>{
    const res=await owner(...args)
    assert.equal(res.status,200)
    commits++
    throw Error("Lost response")
  }),/confirm/)
  assert.equal(commits,2)
  const keys=pendingBookings()
  assert.equal(keys.length,1)
  const check={op:"read",checkBooking:keys[0]}
  const checkA=await sendBoard(check,owner)
  assert.equal(checkA.recorded,true)
  assert.deepEqual(checkA.me.savedPlaces,["Private fixture"])
  const checkB=await sendBoard(check,other)
  assert.equal(checkB.recorded,false)
  assert.doesNotMatch(JSON.stringify(checkB),/Private fixture/)
  assert.equal(checkB.rides.length,1)
  assert.equal((await sendBoard(post,owner)).rides.length,1)
  assert.equal(pendingBookings().length,0)
  console.log("D1 lost responses, account-bound receipt check, private places and exactly one booking passed")
}finally{await mf.dispose()}
