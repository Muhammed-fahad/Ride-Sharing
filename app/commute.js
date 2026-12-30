import {key,departure} from "./model.js"
import {isDriver} from "./booking-status.js"
import {contribution} from "./contribution.js"
import {soon} from "./schedule.js"

function completed(r){
  return r.parentRide&&r.status==="Confirmed"&&(r.joined||r.mine)&&r.boardedAt&&r.finishedAt&&!r.noShowAt
}

// One vote per travel day. Only use the passenger's actual segment.
export function routine(rides,gid,now=Date.now()){
  const groups=new Map()
  for(const r of rides){
    if(!completed(r)||isDriver(r)||r.p?.gid!==gid||r.finishedAt>now||r.finishedAt<now-56*86400000)continue
    const start=r.from||r.pickup||r.start,end=r.to||r.drop||r.end
    if(!key(start)||!key(end)||!Number.isFinite(departure(r)))continue
    const id=JSON.stringify([key(start),key(end),r.time.slice(0,2)])
    if(!groups.has(id))groups.set(id,{days:new Set(),start,end,time:r.time})
    groups.get(id).days.add(r.date)
  }
  const best=[...groups.values()].sort((a,b)=>b.days.size-a.days.size)[0]
  if(!best||best.days.size<2)return null
  const {start,end,time}=best
  let date=soon(now).date
  if(departure({date,time})<now+900000)date=soon(now+86400000).date
  return {start,end,time,date}
}

export function statements(rides){
  const months=new Map()
  for(const r of rides){
    if(!completed(r))continue
    const q=contribution(r)
    if(!q)continue
    const month=r.date.slice(0,7),role=isDriver(r)?"Driver":"Passenger"
    const id=month+role
    if(!months.has(id))months.set(id,{month,role,shares:0,budgets:0,lines:[]})
    const row=months.get(id)
    row[q.budget?"budgets":"shares"]+=q.total
    row.lines.push([r.date,r.time,"IST",q.budget?"Budget":"Listed share","INR",q.total,"Seats",q.seats].join(" "))
  }
  return [...months.values()].sort((a,b)=>b.month.localeCompare(a.month))
}
export function downloadStatement(row){
  const body=["Wayfolk",row.month,row.role,"Booking estimates only. No proof of payment.",
    ...[...row.lines].sort(),"Listed shares INR "+row.shares,"Passenger budgets INR "+row.budgets].join("\n")
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([body],{type:"text/plain;charset=utf-8"}))
  a.download="Wayfolk-"+row.month+"-"+row.role+".txt"
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

// Preserve both endpoints and avoid splitting Tamil/Kannada graphemes or emoji.
// The existing favourites API accepts at most 24 UTF-16 code units.
export function routeLabel(from,to){
  const parts=[from,to].map(x=>x?.trim().replace(/\s+/g," "))
  if(!parts.every(Boolean))return ""
  if(parts.join(" → ").length<=24)return parts.join(" → ")
  const segmenter=Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null
  function shorten(value,limit){
    if(value.length<=limit)return value
    let prefix=""
    for(const segment of segmenter?Array.from(segmenter.segment(value),s=>s.segment):Array.from(value)){
      if(prefix.length+segment.length>=limit)break
      prefix+=segment
    }
    return prefix.trimEnd()+"…"
  }
  const [a,b]=parts
  const start=shorten(a,21-Math.min(11,b.length))
  return start+" → "+shorten(b,21-start.length)
}
