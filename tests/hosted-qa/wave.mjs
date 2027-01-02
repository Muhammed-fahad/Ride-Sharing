// Synthetic QA only. No caller-supplied identities, URL, routes or SQL.
import {sync} from "../../app/directory.js"
import {day} from "../../app/model.js"
import {serveBoard} from "../../app/api/board/store.js"
import {withBackground} from "../../app/api/background.js"
const group="qa-wave-4",outside="qa-wave-outside"
const users=Array.from({length:6},(_,i)=>group+"-"+i)
const ensure=(ok)=>{if(!ok)throw Error("QA scope or reconciliation failed")}

export async function wave(env){
  ensure(env.QA_DB&&!("DB" in env))
  const db=env.QA_DB
  const marker="receipt/qa-wave-4"
  const existing=await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(marker).first("payload")
  if(!existing){
    const state={users:{},dir:[],links:[],flags:[],rides:[],trust:[]}
    for(const id of [group,outside])state.dir.push({id,co:id,type:"Club",area:"Synthetic",aliases:[],status:"Approved"})
    for(const user of users){
      state.users[user]={name:user}
      state.links.push({id:user,user,gid:user===users.at(-1)?outside:group,status:"Confirmed"})
    }
    state.trust.push({id:group,user:users[0],kind:"driver",vehicle:"Car",status:"Approved",expires:Date.now()+604800000,revision:1})
    sync(state)
    const put=(id,value)=>db.prepare("INSERT INTO community_records VALUES(?,?)").bind(id,JSON.stringify(value))
    const statements=[db.prepare("INSERT OR IGNORE INTO community_records VALUES('head','initial')"),put(marker,{date:day(2)})]
    for(const name of ["dir","links","trust"])for(const item of state[name])statements.push(put(name+"/"+item.id,item))
    for(const user of users)statements.push(put("users/"+user,state.users[user]))
    await db.batch(statements)
  }
  const date=JSON.parse(existing||await db.prepare("SELECT payload FROM community_records WHERE id=?").bind(marker).first("payload")).date
  ensure(date>day(0))
  const query={gid:group,kind:"offer",from:"Wave North",to:"Wave South",date,time:"11:00"}
  const offer={op:"post",activeId:group,kind:"offer",vehicle:"Car",limit:0,cost:0,point:"Private gate",start:query.from,end:query.to,date,time:query.time,durationMinutes:30}
  async function call(userId,action){
    const headers={"x-wayfolk":"1"}
    if(action===offer)headers["Idempotency-Key"]="00000000-0000-4000-8000-000000004444"
    const req=new Request("https://fixture.invalid/api/board",{method:"POST",headers,body:JSON.stringify(action)})
    const res=await withBackground(null,()=>serveBoard(req,db,{userId},false))
    ensure(res.status===200)
    return (await res.json()).rides
  }
  const start=performance.now()
  for(let i=0;i<2;i++){
    const rides=await call(users[0],offer)
    ensure(rides.filter(r=>r.mine&&r.start===query.from).length===1)
  }
  const posted=performance.now()
  const reads=await Promise.all(users.slice(1).map(user=>call(user,{op:"read",query})))
  ensure(reads.pop().length===0)
  ensure(reads.every(rows=>rows.length===1&&rows[0].start===query.from&&!rows[0].point&&!rows[0].pins&&!rows[0].peer))
  const end=performance.now()
  const count=await db.prepare("SELECT count(*) n FROM community_records WHERE id GLOB 'rides/*' AND json_extract(payload,'$.owner')=?").bind(users[0]).first("n")
  ensure(count===1)
  return {posts:count,replays:1,visible:4,excluded:1,writePairMs:Math.ceil(posted-start),readWaveMs:Math.ceil(end-posted)}
}
