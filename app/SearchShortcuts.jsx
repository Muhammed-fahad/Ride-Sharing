"use client"
import {OnlinePlaces, RouteGuide} from "./RouteGuide.jsx"
import {Favourites} from "./Premium.jsx"
import {SearchDraft} from "./SearchDraft.jsx"
import {MapPin, Search, ArrowLeftRight, CalendarDays, ChevronDown, MapPinned} from "lucide-react"
import {key} from "./model.js"
export default function SearchShortcuts({
    groupId,tr,leaveSoon,search,me,from,to,O,
    setExactTo,live,tab,query,points,language,rides,prefs,
    channel,findFavourite,busy,looking,networkNotice,offline,restoreDraft,recent,
    restoreStops,F,setExactFrom,saveActions,toolsOpen,setToolsOpen,onlinePlaces,setOnlinePlaces,
    repeatTrip,calendarDay,pickupTime,time,quote,setEstimate
}){
 return <>
                <div className="wf-map-tools">
                <details className="wf-shortcuts" key={"shortcuts-"+groupId}>
                  <summary><CalendarDays size={17}/>{tr("Shortcuts")}<ChevronDown size={16}/></summary>
                <div className="wf-quick">
                  <button type="button" onClick={()=>leaveSoon()}><CalendarDays size={16}/>{tr("In 15 min")}</button>
                  <button type="button" onClick={()=>leaveSoon(30)}>{tr("In 30 min")}</button>
                  <button type="button" onClick={()=>leaveSoon(60)}>{tr("In 1 hour")}</button>
                </div>
                  {!search&&me.savedPlaces?.some(label=>key(label)!==key(from))&&<div className="wf-destinations" role="group" aria-label={tr("Saved destinations")}>
                    <small>{tr("Saved destinations")}</small>
                    {me.savedPlaces.filter(label=>key(label)!==key(from)).slice(0,3).map(label=><button type="button" key={label}
                      aria-pressed={to===label} onClick={()=>{if(to!==label){O(label);setExactTo(false)}}}>
                      <MapPin size={15}/>{label}
                    </button>)}
                  </div>}
                {live&&tab==="offer"&&<Favourites key={"favourites-"+groupId} {...{query,points,language,rides}} suggest={prefs.suggest} request={channel.current} go={findFavourite} disabled={busy||looking||!!networkNotice||offline}/>}
                {live&&<SearchDraft key={"draft-"+groupId} {...{query,points,language}} request={channel.current} restore={restoreDraft} disabled={busy||looking||offline}/>}
                {!!recent.length&&<details className="saved-stops">
                  <summary>{tr("Recent trips in this community")}</summary>
                  {recent.map(r=><button type="button" key={r.id} onClick={()=>{restoreStops(r)}}>{r.start} → {r.end}</button>)}
                </details>}
                {!!me.savedPlaces?.length&&<details className="saved-stops">
                  <summary>{tr("Saved places")} ({me.savedPlaces.length})</summary>
                  <p>{live?"Only your profile sees this list.":"Demo places stay in this browser."} Choosing a place fills a search field. Only post public stops.</p>
                  {me.savedPlaces.map(label=><div key={label}><b>{label}</b>
                    <button onClick={()=>{F(label);setExactFrom(false)}}>{tr("From")}</button>
                    <button onClick={()=>{O(label);setExactTo(false)}}>{tr("To")}</button>
                    <button disabled={busy} aria-label={"Remove "+label} onClick={()=>saveActions.onRemove(label)}>{tr("Remove")}</button>
                  </div>)}
                </details>}
                </details>
                <div className="wf-quick wf-map-choices">
                  {live&&<button type="button" aria-describedby={!prefs.save&&!toolsOpen?"wf-tile-notice":undefined} aria-controls="wf-location" aria-expanded={toolsOpen} onClick={()=>setToolsOpen(!toolsOpen)}><MapPinned size={16}/>{tr("Map & places")}<ChevronDown size={15}/></button>}
                </div>
                {live&&!prefs.save&&!toolsOpen&&<small id="wf-tile-notice">{tr("OpenStreetMap receives the map area and IP")}</small>}
                {live&&onlinePlaces&&!toolsOpen&&<OnlinePlaces enabled={onlinePlaces} setEnabled={setOnlinePlaces}/>}
                {prefs.suggest&&!toolsOpen&&!looking&&!search&&tab==="offer"&&recent.length>0&&<div className="wf-repeat" lang={language}>
                  <small>{tr("Last trip")} · {tr("In this community")}</small>
                  <b>{recent[0].start} → {recent[0].end}</b>
                  <div>
                    <button disabled={busy||looking||offline} onClick={()=>repeatTrip(false)}><Search size={16}/>{tr("Search again")}</button>
                    <button disabled={busy||looking||offline} onClick={()=>repeatTrip(true)}><ArrowLeftRight size={16}/>{tr("Find return ride")}</button>
                  </div>
                  <small>{calendarDay} · {pickupTime?time(pickupTime)+" IST":tr("Pickup (IST)")}</small>
                </div>}
                {live&&<RouteGuide key={JSON.stringify(points)} points={points} request={channel.current} quote={quote} onQuote={setEstimate}/>}
                </div>
 </>
}
