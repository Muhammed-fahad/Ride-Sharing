import React from "react"
import {Bike,CarFront,ChevronRight,ShieldCheck,Users} from "lucide-react"
import {translate} from "./journey.js"
import {pickupDelta} from "./match-order.js"
import {departure} from "./model.js"
import {soon} from "./schedule.js"

export function detourText(ride){
  if(ride.roadExtra!=null)return ride.roadExtra+" extra min by road"
  if(ride.detourMinutes==null)return ride.partial?"Detour unknown":null
  return ride.detourMinutes===0?"No detour reported":ride.detourMinutes+" extra min on full route"
}

export default function MatchCard({ride:r,query,onOpen,time,language}){
  const t=s=>translate(language,s)
  const offer=r.kind==="offer"
  const delta=pickupDelta(r,query)
  const arrival=soon(departure(r),r.durationMinutes)
  const Icon=r.vehicle==="Bike"?Bike:r.vehicle==="Car"?CarFront:Users
  const reviewed=offer&&r.reviewed===true
  return <button type="button" lang={language} className="trip wf-match" onClick={onOpen}>
    <span className="wf-match-top">
      <span><Icon size={20} aria-hidden="true"/>{t(r.vehicle)} · {offer?r.available+" "+t(r.available===1?"seat":"seats"):t("Request")}</span>
      <span className="wf-share-price"><b>{offer&&!r.cost?t("Free"):"₹"+r.cost}</b>{t(offer?"per seat":"budget")}</span>
    </span>
    <span className="wf-duration">{t("Est.")} {r.durationMinutes} {t("min")}</span>
    <span className="wf-match-times">
      <span><time>{time(r.time)}</time><b>{r.start}</b></span>
      <span><time>{time(arrival.time)}{arrival.date!==r.date&&<small> {t("+1 day")}</small>}</time><b>{r.end}</b></span>
    </span>
    <span className="wf-match-notes">
      <strong>{delta===0?t("At your time"):Math.abs(delta)+" "+t(delta<0?"min earlier":"min later")}</strong>
      {r.partial&&<span>{t("Part of a longer trip")}</span>}
      {detourText(r)&&<span>{detourText(r)}</span>}
      {r.instant&&<span>{t("Ready now")}</span>}
      {r.foldingSpace&&<span>{t("Driver reports room for a folded wheelchair")}</span>}
    </span>
    <span className="wf-match-footer">
      {reviewed?<ShieldCheck size={19}/>:<Users size={19}/>}
      <span>{t(reviewed?"Driver documents reviewed":offer?"Membership only":"Community passenger")}<small>{r.p.co}</small></span>
      <ChevronRight size={20} aria-hidden="true"/>
    </span>
  </button>
}
