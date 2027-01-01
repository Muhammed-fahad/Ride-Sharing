"use client"
import {pickupWindowOpen} from "./schedule.js"
import StopInput from "./StopInput.jsx"
import {pulse} from "./Premium.jsx"
import {SlidersHorizontal, MapPin, Search, ArrowLeftRight, CalendarDays, ChevronDown} from "lucide-react"
import {day, key} from "./model.js"
export default function SearchForm({
    looking,when,pickupTime,setInvalidQuery,query,from,to,pickupRef,
    busy,lock,prefs,setSearch,setLooking,beginSearch,setToolsOpen,act,language,
    tr,saveActions,onlinePlaces,channel,F,setExactFrom,pins,exactTo,
    setExactTo,exactFrom,O,calendarDay,date,dateRef,W,setPickupTime,
    routeError,retrySearch,failedSearch,networkNotice,tab,filterOpen,setFilterOpen,dirty
}){
 return <>
                <form tabIndex={-1} id="private-search" className="search wf-route" role="search" aria-busy={looking} onSubmit={e=>{
                  e.preventDefault()

                  if(!pickupWindowOpen(when,pickupTime)){
                    setInvalidQuery(query)
                    e.currentTarget.querySelector('input[type="time"]')?.focus()
                    return
                  }
                  if(!key(from)||!key(to)||key(from)===key(to)||!pickupTime){
                    setInvalidQuery(query)
                    const missing=!key(from)?pickupRef.current:e.currentTarget.querySelector(".loc:nth-child(3) input")
                    missing?.focus()
                    return
                  }
                  if(busy||lock.current||looking)return
                  pulse(prefs.touch)
                  beginSearch();setToolsOpen(false)
                  act({op:"read",query}).then(ok=>{
                    if(ok)setSearch(query)
                  }).finally(()=>setLooking(false))
                  if(window.matchMedia('(max-width:760px)').matches){
                    document.activeElement?.blur()
                  }
                }}>
                  <div className="loc">
                    <i />
                    <label>
                      <span lang={language}>{tr("From")}</span>
                      <StopInput {...saveActions}
                        ref={pickupRef} language={language} enterKeyHint="next"
                        onKeyDown={e=>{
                          if(e.key==="Enter"&&!e.nativeEvent.isComposing&&!e.currentTarget.hasAttribute("aria-activedescendant")){
                            e.preventDefault()
                            e.currentTarget.form.querySelector(".loc:nth-child(3) input")?.focus()
                          }
                        }}
                        maxLength={50}
                        onlineRequest={onlinePlaces&&channel.current} onPlace={place=>{F(place.name,place.point);setExactFrom(false)}}
                        placeholder={tr("Pickup location")} value={from}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>{F(e.target.value);setExactFrom(false)}}
                      />
                    </label>
                  </div>
                  <button type="button"
                    aria-label={tr("Swap stops")}
                    className="swap"
                    onClick={() => {
                      F(to,pins.end);setExactFrom(exactTo);setExactTo(exactFrom);
                      O(from,pins.start);
                    }}
                  >
                    <ArrowLeftRight size={17} />
                  </button>
                  <div className="loc">
                    <MapPin color="#f2644c" />
                    <label>
                      <span lang={language}>{tr("To")}</span>
                      <StopInput {...saveActions}
                        maxLength={50}
                        onlineRequest={onlinePlaces&&channel.current} onPlace={place=>{O(place.name,place.point);setExactTo(false)}}
                        language={language} enterKeyHint="search" placeholder={tr("Destination")} value={to}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) =>{O(e.target.value);setExactTo(false)}}
                      />
                    </label>
                  </div>
                  <div className="wf-schedule">
                  <label className="when">
                    <CalendarDays size={21}/>
                    <span>{tr("Departure")}{(when===day()||when===day(1))?(" · "+calendarDay.slice(0,-5)):""}<b>{tr(date(when))} <ChevronDown size={15}/></b></span>
                    <input required ref={dateRef} aria-label={tr("Departure date")} type="date" min={day()} value={when}
                      onClick={e=>{try{e.currentTarget.showPicker?.()}catch{}}}
                      onChange={e=>W(e.target.value||day())}/>
                  </label>

                  <label className="wf-time">{tr("Pickup (IST)")}
                    <input aria-label={tr("Pickup time (IST)")} required type="time" value={pickupTime} onChange={e=>setPickupTime(e.target.value)}/>
                  </label>
                  </div>
                </form>
                  {routeError&&<p className="wf-validation" role="alert">{routeError}</p>}
                  {retrySearch&&<p className="wf-validation" role="alert">{tr(failedSearch.message)}</p>}
                  <div className="wf-submit">
                    <button form="private-search" className="primary" lang={language} disabled={busy||looking||!!networkNotice}>
                      <Search size={19} aria-hidden="true"/>{looking?tr("Searching…"):tr(retrySearch?"Retry search":tab==="offer"?"Find rides":"Search")}
                    </button>
                    <button aria-expanded={filterOpen} aria-controls={filterOpen?"options":undefined} className="filter-toggle" onClick={()=>setFilterOpen(!filterOpen)}>
                      <SlidersHorizontal size={17}/>{tr("Filters")}{dirty?" •":""}
                    </button>
                  </div>
 </>
}
