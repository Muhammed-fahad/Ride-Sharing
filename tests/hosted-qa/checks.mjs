// Run only with a separate, empty QA_DB. Never bind the application DB.
import {sync} from "../../app/directory.js"
import {day} from "../../app/model.js"
import {serveBoard,readState} from "../../app/api/board/store.js"
import {postMatches} from "../../app/api/board/route-alerts.js"
import {pushConfig,subscription} from "../../app/api/board/push.js"
import {withBackground} from "../../app/api/background.js"

const people=["driver","passenger","a","b","c","d","outside"].map(x=>"qa-"+x)
const [driver,passenger,a,b,c,d,outside]=people
const proof="receipt/qa-proof"
const labels=["Isolated accounts","Driver receives request","Passenger receives offer","Concurrent searches","Concurrent posts","Replay protection","Last available seat"]
const check=(ok,label)=>{if(!ok)throw Error(label)}
export async function report(db){
  const row=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(proof).first("payload")
  const tick=await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first("completed")
  return {labels,results:row?JSON.parse(row).results:[],tick:tick||0}
}
async function seed(db){
  const state={users:{},dir:[],links:[],flags:[],rides:[],trust:[]}
  for(const id of ["g","other"])state.dir.push({id,co:"Lab "+id,type:"Club",area:"Test",aliases:[],status:"Approved"})
  const until=Date.now()+7*86400000
  for(const user of people){
    state.users[user]={name:"Fixture "+user}
    state.links.push({id:user+"-member",user,gid:user===outside?"other":"g",status:"Confirmed"})
    state.trust.push({id:user+"-review",user,kind:"driver",vehicle:"Car",status:"Approved",expires:until,revision:1})
  }
  sync(state)
  const put=(id,value)=>db.prepare("INSERT INTO community_records VALUES(?,?)").bind(id,JSON.stringify(value))
  const statements=[put("head","initial"),put(proof,{results:[],date:day(2)})]
  for(const name of ["dir","links","trust"])for(const item of state[name])statements.push(put(name+"/"+item.id,item))
  for(const user of people)statements.push(put("users/"+user,state.users[user]),
    db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind(user,until))
  await db.batch(statements)
}
export async function runStep(bindings,index){
  const db=bindings.QA_DB
  check(db&&!bindings.DB,"binding")
  check(Number.isInteger(index)&&index>=0&&index<labels.length,"index")
  if(index===0&&!(await db.prepare("SELECT 1 FROM community_records LIMIT 1").first()))await seed(db)
  const raw=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(proof).first("payload")
  check(raw,"missing")
  const state=JSON.parse(raw)
  check(state.results.length===index,"sequence")
  const lock=crypto.randomUUID()
  const lease=JSON.stringify({...state,lock,untilMs:Date.now()+90000})
  check(!state.lock||state.untilMs<Date.now(),"busy")
  const replace=(from,to)=>db.prepare("UPDATE community_records SET payload=? WHERE id=? AND payload=?").bind(to,proof,from).run()
  check((await replace(raw,lease)).meta.changes,"race")
  const date=state.date
  const offer={op:"post",activeId:"g",kind:"offer",vehicle:"Car",limit:0,cost:0,point:"Private gate",start:"East",end:"West",date,time:"10:00",durationMinutes:30}
  const query={gid:"g",kind:"offer",from:"East",to:"West",date,time:offer.time}
  const search={op:"read",query}
  const events=[]
  let config
  const call=async(userId,action,number,allowConflict=false)=>{
    const headers={"x-wayfolk":"1"}
    if(number)headers["Idempotency-Key"]="00000000-0000-4000-8000-"+String(number).padStart(12,"0")
    const req=new Request("https://fixture.invalid/api/board",{method:"POST",headers,body:JSON.stringify(action)})
    const res=await withBackground(null,()=>serveBoard(req,db,{userId},false,false,undefined,config))
    const data=await res.json()
    if(allowConflict&&[400,409].includes(res.status))return null
    check(res.status===200,"response-"+res.status)
    return data.rides
  }
  let summary="7 synthetic accounts"
  if(index===1||index===2){
    const receiver=index===1?driver:passenger
    const endpoint="https://web.push.apple.com/"+"z".repeat(28)+index
    const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"])
    config=pushConfig({WAYFOLK_PUSH_JWK:JSON.stringify(await crypto.subtle.exportKey("jwk",pair.privateKey)),WAYFOLK_PUSH_CONTACT:"mailto:test@example.invalid"})
    config.transport=async(url,options)=>{events.push(url===endpoint&&options.body.byteLength===0);return new Response(null,{status:201})}
    await subscription(db,driver,{op:"pushOff"})
    check((await subscription(db,receiver,{op:"pushOn",endpoint})).enabled,"subscribe")
    const trip=index===1?offer:{...offer,time:"12:00",start:"North",end:"South"}
    const request={...trip,kind:"request",vehicle:"Either"}
    await call(receiver,index===1?trip:request,index*10)
    check(!events.length,"early")
    for(let i=0;i<2;i++)await call(index===1?passenger:driver,index===1?request:trip,index*10+1)
    const {matches}=await postMatches(db,receiver)
    check(matches.some(m=>m.start===trip.start&&m.kind===(index===1?"request":"offer")),"match")
    check(events.length===1&&events[0],"delivery")
    await subscription(db,receiver,{op:"pushOff"})
    summary="1 simulated alert · no duplicate"
  }
  if(index===3){
    const visits=await Promise.all([a,b,c,d,outside].map(user=>call(user,search)))
    check(visits.pop().length===0,"outsider")
    check(visits.every(rows=>rows.length===1&&!rows[0].pins&&!rows[0].point&&!rows[0].peer),"scope")
    summary="4 visible · 1 outsider excluded"
  }
  if(index===4||index===5){
    const users=[a,b,c,d]
    await Promise.all(users.map((u,i)=>call(u,{...offer,time:"15:00",start:"Gate "+i},30+i)))
    const {state:s}=await readState(db)
    check(users.every(u=>s.rides.filter(r=>r.owner===u&&r.time==="15:00").length===1),"count")
    summary=index===4?"4 simultaneous posts":"4 retries · 0 extra rides"
  }
  if(index===6){
    const ride=(await call(a,search)).find(r=>!r.mine&&r.start===query.from)
    const join={op:"join",activeId:"g",id:ride.id,revision:ride.revision,from:query.from,to:query.to,query}
    // Pending responses do not allocate seats. Establish both before racing
    // approval so a conflict while posting cannot masquerade as a safe booking.
    await call(a,join,51)
    await call(b,join,52)
    const children=state=>state.rides.filter(r=>r.parentRide===ride.id&&!r.archived)
    const before=(await readState(db)).state
    const pending=children(before).filter(r=>r.status==="Pending")
    check(pending.length===2&&[a,b].every(u=>pending.some(r=>r.guest===u)),"pending")
    check(!before.rides.find(r=>r.id===ride.id).occupied?.length,"premature-seat")
    const approve=r=>({op:"approve",id:r.id,revision:r.revision})
    const outcomes=await Promise.all(pending.map((r,i)=>call(driver,approve(r),60+i,true)))
    const winner=outcomes.findIndex(Boolean)
    check(winner>=0&&outcomes.filter(Boolean).length===1,"approval-count")
    await call(driver,approve(pending[winner]),60+winner)
    const after=(await readState(db)).state
    const active=children(after)
    const confirmed=active.filter(r=>r.status==="Confirmed")
    check(confirmed.length===1&&confirmed[0].id===pending[winner].id&&
      !active.some(r=>r.status==="Pending")&&after.rides.find(r=>r.id===ride.id).occupied?.length===1,"seat")
    const [won,lost]=await Promise.all([winner,1-winner].map(i=>call(pending[i].guest,{op:"read"})))
    check(won.some(r=>r.id===confirmed[0].id&&r.status==="Confirmed")&&
      !lost.some(r=>pending.some(p=>p.id===r.id)),"participant-views")
    summary="2 pending responses · 1 confirmed seat after competing approvals and replay"
  }
  state.results.push({summary,completed:Date.now()})
  check((await replace(lease,JSON.stringify({date,results:state.results}))).meta.changes,"late")
  return report(db)
}

// Fixed workload only. Each synthetic account gets one read per wave.
// No client-supplied account, route, SQL, arbitrary URL or rate.
export async function readProbe(bindings,slot){
  const db=bindings.QA_DB
  check(db&&!bindings.DB,"binding")
  check(Number.isInteger(slot)&&slot>=0&&slot<4,"index")
  const record=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(proof).first("payload")
  const state=JSON.parse(record)
  check(state?.results?.length===labels.length,"sequence")
  const query={gid:"g",kind:"offer",from:"North",to:"South",time:"12:00",date:state.date}
  const req=new Request("https://fixture.invalid/api/board",{method:"POST",headers:{"x-wayfolk":"1"},body:JSON.stringify({op:"read",query})})
  const response=await serveBoard(req,db,{userId:[a,b,c,d][slot]},false)
  check(response.status===200,"response-"+response.status)
  const {rides}=await response.json()
  const visible=rides.filter(r=>!r.mine&&!r.joined)
  check(visible.length===1&&visible[0].start===query.from&&visible[0].end===query.to&&!visible[0].point&&!visible[0].pins&&!visible[0].peer,"scope")
  return {ok:true}
}
