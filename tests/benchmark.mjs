// Run from Wayfolk. With a source archive, pass the previous app/feed.js path.
// Run only with a trusted local baseline. Both modules use current dependencies.
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {discover} from '../app/feed.js'

const source=process.argv[2]?readFileSync(process.argv[2],'utf8'):
  execFileSync('git',['show','00e9556:app/feed.js'],{encoding:'utf8'})
const linked=source.replace(/from ['"]\.\/([\w.-]+)['"]/g,(_,file)=>
  'from '+JSON.stringify(new URL('../app/'+file,import.meta.url).href))
const {discover:before}=await import('data:text/javascript;base64,'+Buffer.from(linked).toString('base64'))

const now=Date.parse('2030-12-31T06:00:00+05:30'),when='2030-12-31'
const p={gid:'one',area:'Zone',co:'Club One'},other={...p,gid:'other'}
const query={tab:'offer',vehicle:'Car',when,search:true,from:'Ambre',to:'Cobalt',groupId:p.gid}
const rows=Array.from({length:2000},(_,i)=>({
  id:i,p:i%5?p:other,kind:'offer',limit:0,vehicle:'Car',date:when,time:'18:00',mine:false,
  start:'Amber Gate '+(i%20),via:'Gold Park',via2:'Cobalt North',end:'Cobalt Gate '+(i%8),
}))
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]
for(const unique of [false,true]){
  const data=unique?rows.map((r,id)=>({...r,start:'Amber Gate '+id,end:'Cobalt Gate '+id})):rows
  const run=fn=>fn(data,p,query,now)
  const oldResult=run(before),next=run(discover)
  assert.ok(next.rides.length>0)
  assert.deepEqual({...next,rides:next.rides.map(({intermediateCount,pickupOffset,...r})=>r)},oldResult)
  const samples=new Map([[before,[]],[discover,[]]])
  for(let i=0;i<9;i++)for(const fn of i%2?[before,discover]:[discover,before]){
    const start=performance.now()
    run(fn)
    samples.get(fn).push(performance.now()-start)
  }
  const ms=fn=>Number(median(samples.get(fn)).toFixed(2))
  console.log(JSON.stringify({uniqueEndpoints:unique,rows:data.length,matches:next.rides.length,
    pairs:9,beforeMedianMs:ms(before),afterMedianMs:ms(discover),priorOutputIdentical:true}))
}
