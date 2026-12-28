// Run in the candidate root. Supply the trusted Sprint 5 source root as argv[2].
import {DatabaseSync} from 'node:sqlite'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {day} from '../app/model.js'
import {sync} from '../app/directory.js'
if(!process.argv[2])throw Error('Supply the trusted baseline checkout directory')
const boards=40, accounts=200, initial=4000, pairs=21
const seed={dir:[],users:{},links:[],rides:[],flags:[]}
for(let i=0;i<boards;i++)seed.dir.push({id:'g'+i,co:'Club '+i,area:'Zone '+i,aliases:[],status:'Approved',type:'Club'})
for(let i=0;i<accounts;i++){
  const user='u'+i
  seed.users[user]={name:user}
  seed.links.push({user,id:user,gid:'g'+(i%boards),status:'Confirmed'})
}
sync(seed)
const base={date:day(2),kind:'offer',vehicle:'Car',cost:0,point:'Gate',limit:0,durationMinutes:30,start:'A',end:'B'}
for(let i=0;i<initial;i++){
  const owner='u'+(i%accounts)
  seed.rides.push({...base,id:'r'+i,owner,time:String(Math.floor(i/accounts)).padStart(2,'0')+':00',p:{...seed.users[owner].groups[0],name:owner}})
}
async function fixture(dir){
  const {handleBoard}=await import(pathToFileURL(resolve(dir,'app/api/board/store.js')))
  const sql=new DatabaseSync(':memory:')
  for(const f of readdirSync(dir+'/drizzle').sort().filter(f=>f.endsWith('.sql')))
    sql.exec(readFileSync(dir+'/drizzle/'+f,'utf8'))
  sql.exec('BEGIN')
  const put=sql.prepare('INSERT INTO community_records VALUES (?,?)')
  put.run('head','initial')
  for(const [id,user] of Object.entries(seed.users))put.run('users/'+id,JSON.stringify(user))
  for(const type of ['dir','links','rides'])for(const row of seed[type])put.run(type+'/'+row.id,JSON.stringify(row))
  sql.exec('COMMIT')
  const db={
    prepare(q){
      const stmt=sql.prepare(q)
      let args=[]
      return {bind(...a){args=a;return this},all(){return {results:stmt.all(...args)}},
        execute(){return stmt.columns().length?this.all():{meta:stmt.run(...args)}}}
    },
    batch(queries){
      sql.exec('BEGIN')
      try{const responses=queries.map(q=>q.execute());sql.exec('COMMIT');return responses}
      catch(e){sql.exec('ROLLBACK');throw e}
    }
  }
  const samples={read:[],post:[],replay:[]}
  async function call(label,idx,key){
    const action=label==='read'?{op:'read'}:{...base,activeId:'g0',op:'post',time:'21:'+String(idx).padStart(2,'0')}
    const req=new Request('https://example.test/api/board',{method:'POST',body:JSON.stringify(action),
      headers:{'x-wayfolk':'1',...(label==='read'?{}:{'Idempotency-Key':key})}})
    const start=performance.now()
    const res=await handleBoard(req,db,{userId:'u0'},false)
    const body=await res.json()
    if(idx>=3)samples[label].push(performance.now()-start)
    assert.equal(res.status,200)
    assert.equal(body.rides.length,initial/boards+idx+(label==='read'?0:1))
    assert.ok(body.rides.every(r=>r.p.gid==='g0'))
    return body.rides.map(({id,...rest})=>rest)
  }
  return {call,samples,sql}
}
const before=await fixture(process.argv[2]),after=await fixture('.')
for(let i=0;i<pairs+3;i++){
  const key=crypto.randomUUID()
  for(const op of ['read','post','replay']){
    const [a,b]=i%2?[before,after]:[after,before]
    assert.deepEqual(await a.call(op,i,key),await b.call(op,i,key))
  }
}
function stats({sql,samples}){
  sql.close()
  return Object.fromEntries(Object.entries(samples).map(([op,values])=>{
    values.sort((a,b)=>a-b)
    const pct=p=>Number(values[Math.ceil(values.length*p)-1].toFixed(2))
    return [op,{p50Ms:pct(.5),p95Ms:pct(.95)}]
  }))
}
console.log(JSON.stringify({engine:'local SQLite',boards,accounts,initial,pairs,parity:true,before:stats(before),after:stats(after)}))
