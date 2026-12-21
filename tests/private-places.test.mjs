import test from "node:test"
import assert from "node:assert/strict"
import { DatabaseSync } from "node:sqlite"
import { readFileSync, readdirSync } from "node:fs"
import { day, key, update, view } from "../app/model.js"
import { sync } from "../app/directory.js"
import { handleBoard } from "../app/api/board/store.js"

const secret = "Private fixture marker"
const save = label => ({op:"savePlace", label})
const remove = label => ({op:"removePlace", label})
const profile = {op:"profile", name:"Renamed", adult:true}

function board(){
  const users = ["author", "guest", "steward", "admin", "outsider"]
  const s = {
    dir:["team","other"].map(id=>({id,co:id,area:"Test",type:"Club",status:"Approved"})),
    users:Object.fromEntries(users.map(id=>[id,{name:id,activity:[]}])),
    links:users.map(user=>({id:user,user,gid:user==="outsider"?"other":"team",
      status:"Confirmed",manager:user==="steward"})),
    rides:[],invites:[],flags:[]
  }
  sync(s)
  return s
}

test("Private places reject invalid labels, protect capacity and support normalized deletion",()=>{
  const s=board()
  for(const label of [undefined,null,1,[],{},"","     ","A\nB","A\x00B","A\x7fB","Z".repeat(51)]) {
    for(const action of [save(label),remove(label)]) {
      assert.throws(()=>update(s,"author",action))
      assert.equal(s.users.author.savedPlaces,undefined)
    }
  }
  assert.throws(()=>update(s,"missing",save(secret)))
  update(s,"author",save("Z".repeat(50)))
  for(let i=1;i<12;i++)update(s,"author",save("Marker "+i))
  const full=structuredClone(s.users.author.savedPlaces)
  assert.equal(full.length,12)
  update(s,"author",save("MARKER  1"))
  assert.deepEqual(s.users.author.savedPlaces,full)
  assert.throws(()=>update(s,"author",save("Overflow")))
  assert.deepEqual(s.users.author.savedPlaces,full)
  update(s,"author",remove("  MARKER    8  "))
  assert.equal(s.users.author.savedPlaces.length,11)
  assert.ok(!s.users.author.savedPlaces.map(key).includes("marker 8"))
  update(s,"author",save("New label"))
  assert.equal(s.users.author.savedPlaces.length,12)
})

test("Only the current account changes its places, including during profile edits",()=>{
  const s=board()
  update(s,"author",{...save(secret),userId:"guest",user:"guest",target:"guest"})
  assert.deepEqual(view(s,"author").me.savedPlaces,[secret])
  assert.equal(s.users.guest.savedPlaces,undefined)
  update(s,"guest",{...save("Other label"),userId:"author"})
  update(s,"admin",{...remove(secret),userId:"author",target:"author"},true,true)
  update(s,"author",{...profile,savedPlaces:["Injected"]})
  assert.deepEqual(view(s,"author").me.savedPlaces,[secret])
  assert.deepEqual(view(s,"guest").me.savedPlaces,["Other label"])
  for(const user of ["guest","steward","outsider","admin","missing"]) {
    const other=view(s,user,user==="admin",true)
    assert.ok(!JSON.stringify(other).includes(secret),user)
    if(user==="admin"||user==="steward")
      assert.ok(other.memberships.some(m=>m.name===profile.name))
  }
  update(s,"author",remove(secret))
  assert.equal(Object.hasOwn(view(s,"author").me,"savedPlaces"),false)
})

// Exercise the actual request handler, batched post/join path, receipt replay
// and role-filtered SQL projection. SQLite stays in memory for this test.
function database(t){
  const sql=new DatabaseSync(":memory:")
  t.after(()=>sql.close())
  for(const file of readdirSync("drizzle").filter(x=>x.endsWith(".sql")).sort())
    sql.exec(readFileSync("drizzle/"+file,"utf8"))
  const insert=sql.prepare("INSERT INTO community_records(id,payload) VALUES (?,?)")
  const s=board()
  insert.run("head","seed")
  for(const [id,user] of Object.entries(s.users))
    insert.run("users/"+id,JSON.stringify(user))
  for(const name of ["dir","links"])
    for(const row of s[name])insert.run(name+"/"+row.id,JSON.stringify(row))
  const db={
    prepare(query){
      const stmt=sql.prepare(query)
      let args=[]
      return {
        bind(...values){args=values;return this},
        all(){return {results:stmt.all(...args)}},
        first(){return stmt.get(...args)},
        execute(){return stmt.columns().length?this.all():{meta:stmt.run(...args)}}
      }
    },
    batch(commands){
      sql.exec("BEGIN")
      try{
        const responses=commands.map(q=>q.execute())
        sql.exec("COMMIT")
        return responses
      }catch(e){sql.exec("ROLLBACK");throw e}
    }
  }
  async function call(userId,body={op:"read"},id=crypto.randomUUID()){
    const req=new Request("https://example.invalid/api/board",{
      method:"POST",headers:{"x-wayfolk":"1","idempotency-key":id},
      body:JSON.stringify(body)
    })
    return handleBoard(req,db,{userId},userId==="admin",userId==="admin")
  }
  return {sql,call}
}

test("Place edits survive replay without duplicates and never leak through rides, notifications or receipts",async t=>{
  const {sql,call}=database(t)
  async function ok(...args){
    const res=await call(...args)
    assert.equal(res.status,200)
    const data=await res.json()
    if(args[0]!=="author")assert.ok(!JSON.stringify(data).includes(secret))
    return data
  }
  const original=crypto.randomUUID()
  await ok("author",save(secret),original)
  const duplicate=await call("author",save(" private   FIXTURE marker "))
  assert.equal(duplicate.status,200)
  assert.deepEqual((await ok("author")).me.savedPlaces,[secret])
  await ok("guest",save("Guest only"))
  const spoofed=await ok("admin",{op:"read",userId:"author",admin:true})
  assert.equal(spoofed.me.name,"admin")
  const replay=await ok("steward",{...remove(secret),userId:"author"},original)
  assert.equal(replay.me.name,"steward")
  const post={op:"post",kind:"request",activeId:"team",limit:0,vehicle:"Either",
    start:"Gate",end:"Station",point:"Entrance",cost:15,date:day(1),time:"10:00"}
  const posted=await ok("author",post)
  assert.equal(posted.rides.length,1)
  assert.ok(!JSON.stringify(posted.rides).includes(secret))
  const id=posted.rides[0].id
  const joined=await ok("guest",{op:"join",activeId:"team",id,from:"Gate",to:"Station",revision:0})
  assert.equal(joined.rides[0].status,"Pending")
  const approved=await ok("author",{op:"approve",id,revision:1})
  assert.deepEqual(approved.me.savedPlaces,[secret])
  assert.ok(!JSON.stringify(approved).includes("Guest only"))
  assert.equal((await ok("guest")).rides[0].status,"Confirmed")
  for(const user of ["admin","steward","outsider"])await ok(user)
  const carrying=()=>sql.prepare("SELECT id FROM community_records WHERE instr(payload,?)>0").all(secret).map(r=>r.id)
  assert.deepEqual(carrying(),["users/author"])
  await ok("author",remove(secret))
  assert.equal((await ok("author",save(secret),original)).me.savedPlaces,undefined)
  assert.deepEqual(carrying(),[])
})

test("Read-only booking checks enforce account identity, receipt expiry and current membership",async t=>{
  const {sql,call}=database(t)
  const ref=crypto.randomUUID()
  const post={op:"post",kind:"request",activeId:"team",limit:0,vehicle:"Either",
    start:"Gate",end:"Station",point:"Entrance",cost:15,date:day(1),time:"10:00"}
  const check={op:"read",checkBooking:ref,userId:"author"}
  assert.equal((await call("author",post,ref)).status,200)
  const changes=()=>sql.prepare("SELECT total_changes() n").get().n
  const before=changes()
  const owner=await (await call("author",check)).json()
  assert.equal(owner.recorded,true)
  assert.equal(owner.rides.length,1)
  for(const user of ["guest","admin","steward","outsider"]) {
    const other=await (await call(user,check)).json()
    assert.equal(other.recorded,false)
    assert.ok(!JSON.stringify(other).includes(ref))
    if(user==="outsider")assert.deepEqual(other.rides,[])
  }
  for(const checkBooking of [null,[],123,"",ref+"x"])
    assert.equal((await call("author",{op:"read",checkBooking})).status,400)
  assert.equal(changes(),before)
  sql.exec("UPDATE community_records SET payload=json_set(payload,'$.status','Suspended') WHERE id='links/author'")
  const revoked=await (await call("author",check)).json()
  assert.equal(revoked.recorded,true)
  assert.deepEqual(revoked.rides,[])
  sql.exec("UPDATE community_records SET payload=json_set(payload,'$.until',0) WHERE id GLOB 'receipt/*'")
  assert.equal((await (await call("author",check)).json()).recorded,false)
})
