import {privateBoard} from "../../private-board.js"
import {key,departure} from "../../model.js"
import {datesFor,pickupWindowOpen} from "../../schedule.js"
import {adjacentWindows} from "../../match-order.js"
import {matchesPreferences} from "../../availability.js"

// One authorized board snapshot. Never return another member's listing, pins,
// contact details or unrequested stop names as a discovery hint.
export function alternatives(board,q,names=[],filters={}){
  if(q?.kind!=="offer"||!q.gid||q.mode||q.via||!pickupWindowOpen(q.date,q.time)||
    ![q.from,q.to].every(n=>typeof n==="string"&&key(n)&&n.length<=50)||key(q.from)===key(q.to)||
    !Array.isArray(names)||names.length>3||!filters)return []
  const rows=[]
  function check(type,from,slot){
    const query={gid:q.gid,kind:"offer",from,to:q.to,date:slot.date,time:slot.time}
    const match=privateBoard(board,query,true).rides.find(r=>!r.mine&&!r.joined&&
      departure(r)>Date.now()&&matchesPreferences(r,filters)&&
      (type!=="time"||Math.abs(departure(r)-departure(q))>1800000))
    if(match)rows.push({type,from,date:match.date,time:match.time})
  }
  for(const name of new Set(names)){
    if(typeof name==="string"&&key(name)&&name.length<=50&&![key(q.from),key(q.to)].includes(key(name)))check("pickup",name,q)
  }
  for(const slot of adjacentWindows(q))check("time",q.from,slot)
  for(const date of datesFor(q.date,4).slice(1))check("weekly",q.from,{date,time:q.time})
  return rows
}
