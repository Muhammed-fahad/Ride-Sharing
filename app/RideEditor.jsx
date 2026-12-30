"use client";
import {datesFor,soon} from "./schedule.js"
import React, { useState, useEffect, useRef } from "react";
import {
  Check,
  Route,
  Plus,
  X,
  Users,
  CarFront,
  Bike,
  Clock,
  LockKeyhole,
  PenLine,
  MapPinned,
} from "lucide-react";
import {OnlinePlaces,RouteGuide} from "./RouteGuide.jsx"
import {driveQuote} from "./contribution.js"
import StopInput from "./StopInput.jsx"
import {StreetMap} from "./StreetMap.jsx"
import {readMapPin} from "./pickup-map.js"
import PickupMap from "./PickupMap.jsx"
import JourneySummary from "./JourneySummary.jsx"
import {pickupLandmarks} from "./landmarks.js"
import RoadEstimate from "./RoadEstimate.jsx";
import StopMap from "./StopMap.jsx";
import {parsePin} from "./geo.js";
import { timetable, stopTime } from "./timetable.js";
import { DEFAULT_DURATION, day, key, stops } from "./model.js";

export default function RideEditor({
  kind,
  offline,
  request,
  from,
  to,
  when,
  list,
  data,
  live,
  busy,
  error,
  act,
  close,
  recovery,
  suggestions,
  initialGroup, pickupTime, initialPins={}, initialQuote=null,
}) {
  const offer = kind === "offer";
  const [openPickup,setOpenPickup]=useState(false)
  const [step, go] = useState(0);
  const [problem, warn] = useState("");
  const [autoPoint,setAutoPoint]=useState("")
  const [coords,setCoords] = useState(()=>({
    start:initialPins.start?.join(", ")||"",end:initialPins.end?.join(", ")||""
  }));
  const [count, setCount] = useState(0);
  const [online,setOnline]=useState(false)
  const [estimate,setEstimate]=useState(initialQuote)
  const [draft, set] = useState({
    start: from,
    end: to,
    via: "",
    via2: "",
    viaMinutes: "", via2Minutes: "", detourMinutes: "",
    point: "",
    date: when,
    time: pickupTime || "18:00",
    durationMinutes: null,
    vehicle: offer ? "Car" : "Either",
    cost: null,
    activeId: initialGroup || (list.length === 1 ? list[0].gid : ""),
    capacity:1,allowRouting:false,instant:false,weeks:1,allowNearby:false,foldingSpace:false,
    limit: 0,
  });
  const labels=["start",...["via","via2"].slice(0,count),"end"]
  const points=labels.map(k=>readMapPin(coords[k]))
  const routeKey=JSON.stringify(points)
  const quote=live&&draft.vehicle!=="Bike"&&estimate?.key===routeKey?estimate:null
  const [accepted,setAccepted]=useState(null)
  const suggested=quote?.amount&&accepted===quote
  const trip={...draft,durationMinutes:draft.durationMinutes??String(quote?.minutes??DEFAULT_DURATION),
    cost:draft.cost??(suggested?String(quote.amount):"0")}
  function applyPin(field,pin){
    change({allowRouting:false,...(field==="start"?{allowNearby:false}:{})})
    if(pin.name){
      change({[field]:pin.name,...(field==="start"?{point:pin.name}:{})})
      if(field==="start")setAutoPoint(pin.name)
    }
    setCoords(old=>({...old,[field]:pin.point.join(", ")}))
  }
  const target = list.find((g) => g.gid === trip.activeId);
  const landmarks=pickupLandmarks(target,live)
  const heading = useRef(null);
  const extras = useRef(null);
  const unavailable = data.memberships
    .filter(
      (l) =>
        l.mine &&
        !["Left"].includes(l.status) &&
        !list.some((g) => g.gid === l.gid),
    )
    .map((l) => {
      const g = data.directory.find((d) => d.id === l.gid);
      return (
        g && {
          ...g,
          reason:
            g.status !== "Approved"
              ? "Listing " + g.status.toLowerCase()
              : "Membership " + l.status.toLowerCase(),
        }
      );
    })
    .filter(Boolean);
  const visibility=target?.co+" members with matching trips only"
  function change(fields) {
    if(!fields.instant&&["activeId","start","date","time","weeks","allowNearby"].some(k=>k in fields))fields={...fields,instant:false}
    if(["activeId","start","end","vehicle"].some(k=>k in fields))fields={...fields,allowRouting:false}
    if("activeId" in fields){setCoords({});setOnline(false)}
    if(["activeId","start","via","via2","end"].some(k=>k in fields))setEstimate(null)
    if("vehicle" in fields)setAccepted(null)
    if("activeId" in fields||"start" in fields)fields={...fields,allowNearby:false}
    if("activeId" in fields || "start" in fields){
      const previous=autoPoint
      if(previous && previous===trip.point && !("point" in fields)) fields={...fields,point:""}
      if("activeId" in fields && previous && previous===trip.start) fields={...fields,start:""}
      setAutoPoint("")
    }
    if (["start","via","via2","end"].some(k=>k in fields))
      setCoords(old=>({...old,...Object.fromEntries(Object.keys(fields).map(k=>[k,""]))}));
    set((old) => ({ ...old, ...fields }));
    warn("");
  }
  function field(name) {
    return {
      name,
      value: trip[name],
      onChange: (e) => change({ [name]: e.target.value }),
    };
  }
  function move(n) {
    setOpenPickup(false)
    warn("");
    go(n);
  }
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);
  const line = stops(trip).filter((v) => v.trim());
  const moment = new Date(trip.date + "T" + trip.time + ":00+05:30");
  const depart = Number.isFinite(+moment)
    ? moment.toLocaleString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      }) + " IST"
    : "Choose a time";
  const {viaMinutes, via2Minutes, detourMinutes, ...base} = trip;
  const prepared = {...base, durationMinutes: Number(trip.durationMinutes),
    ...(count ? {viaMinutes:Number(viaMinutes),detourMinutes:Number(detourMinutes)} : {}),
    ...(count === 2 ? {via2Minutes:Number(via2Minutes)} : {})};

  function readPins() { return labels.map(name=>parsePin(coords[name])) }
  if (step>0 && labels.some(name=>coords[name]?.trim())) prepared.pins=readPins();
  if(!prepared.pins?.[0]||!prepared.pins?.[1])prepared.allowRouting=false
  if(!prepared.pins?.[0])prepared.allowNearby=prepared.instant=false
  function submit(e, submittedAt) {
    e.preventDefault();
    if (busy || (offline && step === 2)) return;
    if (!step) {
      if (!target) return warn("Choose an approved community.");
      if (!trip.start.trim() || !trip.end.trim() || !trip.point.trim())
        return warn("Enter both stops and a public meeting point.");
      if (new Set(line.map(key)).size !== line.length)
        return warn("Use different locations for each stop.");
      if ((count > 0 && !trip.via.trim()) || (count > 1 && !trip.via2.trim()))
        return warn("Fill in each extra stop or remove it.");
      try { readPins() } catch(error){
        if(extras.current){
          extras.current.open=true
          extras.current.querySelectorAll("details").forEach(el=>{el.open=true})
        }
        return warn(error.message)
      }
      return move(1);
    }
    if (!(moment > submittedAt)) {
      go(1);
      return warn("Choose a future departure in India time.");
    }
    try { timetable(prepared, prepared.durationMinutes) }
    catch (error) { go(1); return warn(error.message) }
    if (step === 1) return move(2);
    act(
      { ...prepared, kind, op: "post", cost: Number(trip.cost) },
      live ? "Posted to " + target.co : "Posted to demo board",
    );
  }
  const summary = (
    <div className="trip-summary">
      <div className="route-art" aria-hidden="true" />
      <div className="ticket-body">
        <div className="ticket-head">
          <Users size={18} />
          {target?.co || "Choose a community"}
        </div>
        <div className="legs">
          {[
            trip.start || "Pickup",
            trip.via,
            trip.via2,
            trip.end || "Destination",
          ]
            .filter(Boolean)
            .map((s, i) => (
              <div key={i}>{s}{step===2 && <small>{stopTime(prepared,s)}</small>}</div>
            ))}
        </div>
        {step===2 && <StopMap ride={prepared}/>}
        {step===2 && offer && !live && <RoadEstimate ride={prepared} live={live}/>}
        {trip.point && (
          <p>
            <MapPinned size={17} />
            {trip.point}
          </p>
        )}
        <p>
          <Clock size={17} />
          {depart} · {trip.durationMinutes} min {draft.durationMinutes!==null?"(your estimate)":quote?"(road estimate)":"(default estimate)"}{count>0 && step===2 ? " · "+detourMinutes+" extra min included" : ""}
        </p>
        <p>
          {trip.vehicle === "Bike" ? (
            <Bike size={18} />
          ) : (
            <CarFront size={18} />
          )}
          {trip.vehicle} · {trip.capacity} {trip.capacity===1?"seat":"seats"}{" "}
          <b>
            {Number(trip.cost) ? "₹" + trip.cost : offer ? "Free" : "₹0 budget"}
          </b>
        </p>
        {target && (
          <div className="audience">
            <LockKeyhole size={15} />
            {visibility}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <div className="ride-editor">
      <header>
        <div className="wrap bar">
          <strong>
            <span className="logo">
              <Route />
            </span>
            Wayfolk
          </strong>
          <span>{live ? "Community board" : "Demo board"}</span>
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
        </div>
      </header>
      <main>
        <h1>{offer ? "Offer a ride" : "Request a ride"}</h1>
        {offline&&<p className="wf-offline" role="status">You’re offline. You can edit this ride now and reconnect to post it.</p>}
        <ol>
          {["Route", "Details", "Review"].map((t, i) => (
            <li
              key={t}
              aria-current={step === i ? "step" : undefined}
              className={step >= i ? "reached" : ""}
            >
              <span>{step > i ? <Check size={16} /> : i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        <div className={"editor-grid " + (step === 2 ? "reviewing" : "")}>
          <form onSubmit={e=>submit(e,Date.now())}>
            <h2 ref={heading} tabIndex={-1}>
              {
                [
                  "Where are you going?",
                  "When are you leaving?",
                  offer ? "Review your offer" : "Review your request",
                ][step]
              }
            </h2>

            {step === 0 && (
              <>
                <label>
                  Community
                  <select
                    required
                    value={trip.activeId}
                    onChange={(e) =>
                      {setCoords({});change({ activeId: e.target.value, limit: 0 })}
                    }
                  >
                    <option value="" disabled>
                      Choose a community
                    </option>
                    {list.map((g) => (
                      <option key={g.gid} value={g.gid}>
                        {g.co} · {g.area}
                      </option>
                    ))}
                    {unavailable.map((g) => (
                      <option disabled key={g.id}>
                        {g.co} · {g.reason}
                      </option>
                    ))}
                  </select>
                </label>
                {unavailable.length > 0 && (
                  <details>
                    <summary>Unavailable groups ({unavailable.length})</summary>
                    {unavailable.map((g) => (
                      <small key={g.id}>
                        {g.co} · {g.reason}
                      </small>
                    ))}
                    <small>Check My groups in Directory for updates.</small>
                  </details>
                )}
                {live&&<OnlinePlaces enabled={online} setEnabled={setOnline}/>}
                <label>
                  From
                  <StopInput required saved={data.me?.savedPlaces} suggestions={[...landmarks.map(p=>p.name),...suggestions]}
                    maxLength={50}
                    placeholder="Pickup location"
                    onlineRequest={online&&request} onPlace={place=>applyPin("start",place)} {...field("start")}
                  />
                </label>
                {["via", "via2"].slice(0, count).map((name, i) => (
                  <div className="extra" key={name}>
                    <label>
                      Stop {i + 1}
                      <StopInput required saved={data.me?.savedPlaces} suggestions={[...landmarks.map(p=>p.name),...suggestions]}
                        maxLength={50}
                        onlineRequest={online&&request} onPlace={place=>applyPin(name,place)} {...field(name)}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={"Remove stop " + (i + 1)}
                      onClick={() => {
                        change({
                          via: i === 0 ? trip.via2 : trip.via,
                          via2: "",
                          viaMinutes: i === 0 ? trip.via2Minutes : trip.viaMinutes,
                          via2Minutes: "", detourMinutes: "",
                        });
                        setCount(count - 1);
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                ))}
                {offer && count < 2 && (
                  <button
                    type="button"
                    className="add-stop"
                    onClick={() => setCount(count + 1)}
                  >
                    <Plus size={16} />
                    Add a stop
                  </button>
                )}
                <label>
                  To
                  <StopInput required saved={data.me?.savedPlaces} suggestions={[...landmarks.map(p=>p.name),...suggestions]}
                    maxLength={50}
                    placeholder="Destination"
                    onlineRequest={online&&request} onPlace={place=>applyPin("end",place)} {...field("end")}
                  />
                </label>
                <label>
                  Public meeting point
                  <input
                    required
                    maxLength={50}
                    placeholder="e.g. Main gate, visitor pickup"
                    {...field("point")}
                  />
                </label>
                {labels.filter(k=>coords[k]).map(k=><div className="wf-pin-review" key={k}>
                  <span>{k==="start"?"Pickup":k==="end"?"Destination":"Stop"} pin · {trip[k]}</span>
                  <button type="button" onClick={()=>{
                    setCoords(old=>({...old,[k]:""}))
                    change({allowRouting:false,...(k==="start"?{allowNearby:false}:{})})
                  }}>Remove pin</button>
                </div>)}
                <StreetMap initiallyOpen={openPickup} key={trip.activeId+"-"+count} fields={labels} request={request}
                  points={points}
                  centre={live?landmarks[0]?.point:null}
                  apply={applyPin} onPreview={(p,r)=>setEstimate(driveQuote(p,r))}/>
                <details className="wf-extras" ref={extras}>
                  <summary>More pin options{Object.values(coords).some(Boolean)?" · Pins added":""}</summary>
                {!offer&&<label>Public pickup pin (optional)
                  <small>Choose a public landmark on the map or paste its latitude and longitude. We round the pin to three decimals and share it after confirmation. Never use a home address. </small>
                  <input placeholder="Latitude, longitude" maxLength={50} value={coords.start||""}
                    onChange={e=>{change({allowNearby:false,allowRouting:false});setCoords({...coords,start:e.target.value})}}/>
                </label>}
                {!offer&&<PickupMap key={JSON.stringify([trip.activeId,trip.start])} landmarks={landmarks} live={live} value={coords.start||""}
                  onPick={(point,name)=>{
                    change({allowNearby:false,allowRouting:false})
                    if(name){
                      change({start:name,point:name})
                      setAutoPoint(name)
                    }
                    setCoords(old=>({...old,start:point.join(", ")}))
                  }}/>}
                {!offer&&<details className="pin-input">
                  <summary>Add a public destination pin (optional)</summary>
                  <small>For route matching, use a public landmark only. We round to three decimal places and share the pin after confirmation.</small>
                  <label>Destination latitude, longitude
                    <input placeholder="Public drop-off coordinates" maxLength={50} value={coords.end||""}
                      onChange={e=>{change({allowRouting:false});setCoords({...coords,end:e.target.value})}}/>
                  </label>
                </details>}
                {offer && <details className="pin-input">
                  <summary>Add public stop pins (optional)</summary>
                  <small>Paste latitude, longitude for public landmarks only. Pins are rounded to three decimal places and shared after confirmation. Never pin a home.</small>
                  {labels.map((name,i)=><label key={name}>Pin {i+1} · {trip[name]||"Stop"}
                    <input placeholder="Latitude, longitude" maxLength={50} value={coords[name]||""}
                      onChange={e=>{change({allowRouting:false,...(name==="start"?{allowNearby:false}:{})});setCoords({...coords,[name]:e.target.value})}}/>
                  </label>)}
                </details>}
                </details>
              </>
            )}
            {step === 1 && (
              <>
                {!offer&&!prepared.pins?.[0]&&<><small>Opening the map sends your IP and map area to OpenStreetMap.</small><button type="button" className="outline" onClick={()=>{move(0);setOpenPickup(true)}}>Choose pickup on map</button></>}
                <button type="button" className="outline" onClick={()=>change({...soon(),weeks:1})}>Leave in 15 minutes</button>
                {!offer&&<><button type="button" className="outline" disabled={!prepared.pins?.[0]} onClick={()=>change({...soon(Date.now(),10),weeks:1,instant:true,allowNearby:true})}>Request now</button>
                  <small>{!prepared.pins?.[0]?"Add a public pickup pin first. ":""}Request now immediately lists your trip for nearby drivers in this community. Approve a response within ten minutes.</small></>}
                <div className="when-pair">
                  <label>
                    Date
                    <input
                      required
                      type="date"
                      min={day()}
                      {...field("date")}
                    />
                  </label>
                  <label>
                    Time (IST)
                    <input required type="time" {...field("time")} />
                  </label>
                </div>
                {live&&trip.vehicle!=="Bike"&&<RouteGuide key={routeKey} points={points} request={request} quote={quote} onQuote={setEstimate}/>}
                {live&&!quote&&<small>{trip.vehicle==="Bike"?"Enter your bike travel time.":"Use a manual time or pin every stop for a car estimate."} The default is {DEFAULT_DURATION} minutes.</small>}
                {quote&&draft.durationMinutes!==null&&<button className="outline" type="button" onClick={()=>change({durationMinutes:null})}>Use {quote.minutes} min estimate</button>}
                {offer && !live && <RoadEstimate ride={prepared} live={live} apply={fields=>
                  change(Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,String(v)])))}/>}
                <label>
                  Estimated trip length (minutes)
                  <input type="number" required min="1" max="1440" step="1" {...field("durationMinutes")} />
                </label>
                <label>Repeat<select value={trip.weeks} onChange={e=>change({weeks:Number(e.target.value)})}>
                  <option value="1">Just once</option>
                  {[2,3,4].map(n=><option key={n} value={n}>Weekly · {n} trips</option>)}
                </select></label>
                {!offer&&live&&trip.vehicle!=="Bike"&&prepared.pins?.[0]&&prepared.pins[1]&&<label><input type="checkbox" checked={prepared.allowRouting} onChange={e=>change({allowRouting:e.target.checked})}/> Match car routes with detours
                  <small>Send both public pins to Geoapify for road comparisons. Matching drivers in this community see stop names, extra minutes and estimated road distance and time to pickup.</small></label>}
                {!offer&&prepared.pins?.[0]&&<label><input type="checkbox" checked={trip.allowNearby} onChange={e=>change({allowNearby:e.target.checked})}/> Include nearby drivers in this community
                  <small>For the last hour before pickup, nearby drivers can see public stop names, time, budget and approximate distance from their rounded area without entering a destination. Your pin and name stay hidden until approval.</small></label>}
                {offer&&trip.vehicle==="Car"&&<label>Passenger seats<select value={trip.capacity} onChange={e=>change({capacity:Number(e.target.value)})}>
                  {[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select><small>Use only available belted seats. Each approval reserves seats for its own route segment.</small></label>}
                {count>0 && <fieldset>
                  <legend>Stop timing</legend>
                  <small>Count from departure, including all stops in the trip length.</small>
                  {["via","via2"].slice(0,count).map(name=><label key={name}>
                    Minutes to {trip[name]}
                    <input required type="number" min="1" step="1" max={Number(trip.durationMinutes)-1} {...field(name+"Minutes")} />
                  </label>)}
                  <label>Extra minutes for all detours
                    <input required type="number" min="0" step="1" max={Number(trip.durationMinutes)-1} {...field("detourMinutes")} />
                  </label>
                  <small>Enter 0 if all stops are on your usual route.</small>
                </fieldset>}
                <fieldset>
                  <legend>Vehicle</legend>
                  <div className="vehicles">
                    {(offer ? ["Car", "Bike"] : ["Car", "Bike", "Either"]).map(
                      (v) => (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={v === trip.vehicle}
                          onClick={() => change({ vehicle: v, foldingSpace:false,capacity:1 })}
                        >
                          {v === "Car" ? (
                            <CarFront size={20} />
                          ) : v === "Bike" ? (
                            <Bike size={20} />
                          ) : null}
                          {v}
                        </button>
                      ),
                    )}
                  </div>
                </fieldset>
                {offer&&trip.vehicle==="Car"&&<label><input type="checkbox" checked={trip.foldingSpace} onChange={e=>change({foldingSpace:e.target.checked})}/> Room for a folded wheelchair</label>}
                {quote?.amount&&<div className="wf-guide">
                  <button type="button" disabled={!!suggested&&draft.cost===null}
                    onClick={()=>{setAccepted(quote);change({cost:null})}}>
                    {suggested&&draft.cost===null?"Applied":"Use"} ₹{quote.amount} {offer?"per seat":"budget"}
                  </button>
                  <small>Optional car share · ₹3/km rounded to the nearest ₹5, minimum ₹5. Edit below or keep ₹0. No payment is taken.</small>
                </div>}
                <label>
                  {offer ? "Contribution per seat (₹)" : "Budget (₹)"}
                  <input
                    type="number"
                    required
                    min="0"
                    max="999"
                    inputMode="numeric"
                    onFocus={(e) => e.target.select()}
                    {...field("cost")}
                  />
                </label>
                <small>{visibility}</small>
              </>
            )}
            {step === 2 && (
              <>
                {summary}
                <JourneySummary ride={{...prepared,kind}}/>
                {trip.foldingSpace&&<p>Room for a folded wheelchair</p>}
                {trip.weeks>1&&<p>{trip.weeks} separate trips at {trip.time} IST · {datesFor(trip.date,trip.weeks).join(" · ")}. Manage each date in My rides.</p>}
                {prepared.allowRouting&&<p>Road comparisons enabled with Geoapify</p>}
                {prepared.instant&&<p>Ready now · approve a driver by {trip.time} IST</p>}
                {prepared.allowNearby&&<p>Nearby discovery enabled for each departure in this community.</p>}
                <small>Only matching members see the requested leg. Approval shares your name, agreed meeting point and relevant pins. Use public stops only.</small>
                <div className="edits">
                  {["Edit route", "Edit details"].map((s, i) => (
                    <button key={i} type="button" onClick={() => move(i)}>
                      <PenLine size={15} />
                      {s}
                    </button>
                  ))}
                </div>
                {!live && (
                  <small>Demo only. This ride stays in your browser.</small>
                )}
              </>
            )}
            {(problem || (step === 2 && error)) && (
              <p role="alert">{problem || error}</p>
            )}
            {recovery}
            <div className="editor-controls">
              {step > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => move(step - 1)}
                >
                  Back
                </button>
              )}
              <button
                type="submit"
                key={step}
                className="primary"
                disabled={busy || (offline && step === 2)}
              >
                {busy
                  ? "Posting…"
                  : step === 0
                    ? "Continue"
                    : step === 1
                      ? "Review ride"
                      : offer
                        ? "Publish offer"
                        : "Post request"}
              </button>
            </div>
          </form>
          {step !== 2 && <aside>{summary}</aside>}
        </div>
      </main>
    </div>
  );
}
