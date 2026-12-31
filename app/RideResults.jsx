"use client"
import Availability from "./Availability.jsx"
import {PushControl} from "./DeviceControls.jsx"
import MatchCard from "./MatchCard.jsx"
import {Bell, Search} from "lucide-react"
export default function RideResults({
    mine,search,from,to,calendarDay,tr,vehicle,choices,
    side,outcome,retryRoute,groupId,F,setExactFrom,O,setExactTo,
    busy,active,looking,error,language,hiddenMatches,dirty,time,
    pickupTime,clearFilters,correction,networkNotice,post,tab,live,modal,
    query,channel,otherTimes,price,space,directOnly,maxDetourMinutes,pins,
    member,rides,date,requireMobile,offline,W,setPickupTime,order,
    setOrder,details,reviewStops
}){
 return <>
            {!mine&&search&&<p className="route-summary">{from} → {to||'Any drop-off'} · {calendarDay} · {tr(vehicle)}</p>}
            {choices.length>0&&<section className="stop-choice" aria-live="polite">
              <h2>{tr(side==="pickup"?"Which pickup did you mean?":"Which drop-off did you mean?")}</h2>
              {choices.map(label=>{
                const ride=outcome.rides.find(r=>r[side]===label)
                return <button key={label} onClick={()=>{
                  retryRoute.current={gid:groupId,from:side==="pickup"?label:from,to:side==="pickup"?to:label}
                  if(side==="pickup"){F(label);setExactFrom(true)}else{O(label);setExactTo(true)}
                }}>
                  <b>{label}</b>{ride&&<small>{[ride.p.co,ride.p.area,side==='pickup'&&ride.start===label&&ride.point].filter(Boolean).join(' · ')}</small>}
                </button>
              })}
            </section>}
            <span className="sr-journey" role="status">{busy||(!mine&&!search)?"":choices.length?choices.length+" "+tr("stops to choose from"):active.length+" "+tr("rides shown")}</span>
            {!mine&&search&&!active.length&&!choices.length&&!looking&&!error&&<section className="wf-recovery" lang={language}>
              <div><h2>{tr("No matches yet")}</h2>
              <p>{hiddenMatches&&dirty?tr("Your filters exclude the available matches."):tr("No rides within 30 minutes of {time}.").replace("{time}",time(pickupTime)+" IST")}</p>
              </div>
              {hiddenMatches&&dirty?<button className="primary" onClick={clearFilters}>{tr("Clear filters")}</button>:
                correction?<button className="primary" disabled={busy||!!networkNotice} onClick={()=>{
                  retryRoute.current={...correction,gid:groupId}
                  F(correction.from);O(correction.to);setExactFrom(false);setExactTo(false)
                }}>{tr("Search")} {correction.from} → {correction.to}</button>:
                <button className="primary" disabled={busy||!!networkNotice} onClick={()=>post(tab==="offer"?"request":"offer")}>{tr(tab==="offer"?"Post request":"Offer ride")}</button>}
            </section>}
            {live&&!mine&&search&&tab==="request"&&!choices.length&&!modal&&!dirty&&
              <details className="wf-alert-settings wf-request-watch" key={JSON.stringify(query)}>
                <summary><Bell size={17}/> {tr("Notify me about new ride requests")}</summary>
                <PushControl request={channel.current} query={query}/>
              </details>}
            {otherTimes&&(!live||tab!=="offer")&&otherTimes}
            {live&&!mine&&search&&tab==="offer"&&!choices.length&&!modal&&<Availability otherTimes={otherTimes} language={language}
              key={JSON.stringify([query,price,vehicle,space,directOnly,maxDetourMinutes,pins.start])}
              {...{query,member,rides,date,time,requireMobile}} request={channel.current}
              origin={pins.start} count={active.length} paused={!!(offline||busy||error)}
              filters={{price,vehicle,space,directOnly,maxDetourMinutes}}
              choose={(slot,place)=>{
                retryRoute.current={from:slot.from,to,gid:groupId,date:slot.date,time:slot.time}
                if(place){F(place.name,place.point);setExactFrom(true)}
                W(slot.date);setPickupTime(slot.time)
              }}/>}
            {!mine&&search&&active.length>0&&<div className="wf-order">
              <span>{time(pickupTime)} IST · {tr("pickup within 30 min either side")}</span>
              {active.length>1&&<label>{tr("Sort matches")} <select value={tab!=="offer"&&order==="price"?"pickup":order} onChange={e=>setOrder(e.target.value)}>
                <option value="pickup">{tr("Closest pickup time")}</option>
                <option value="duration">{tr("Shortest trip")}</option>
                {tab==="offer"&&<option value="price">{tr("Lowest share")}</option>}
              </select></label>}
            </div>}
            {!mine&&!looking&&<section className="grid rides wf-comparison" aria-label={tab==="offer"?"Available rides":"Ride requests"}>
              {active.map(r=><MatchCard language={language} key={r.id} ride={r} query={query} time={time} onOpen={()=>details(r)}/>)}
            </section>}
            {!mine&&search&&!looking&&active.length>0&&<button className="wf-edit-search" onClick={reviewStops}>
              <Search size={18} aria-hidden="true"/>{tr("Edit search")}
            </button>}
 </>
}
