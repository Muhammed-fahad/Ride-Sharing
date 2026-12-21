"use client";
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
import StopInput from "./StopInput.jsx"
import PickupMap from "./PickupMap.jsx"
import JourneySummary from "./JourneySummary.jsx"
import {pickupLandmarks} from "./landmarks.js"
import RoadEstimate from "./RoadEstimate.jsx";
import StopMap from "./StopMap.jsx";
import {parsePin} from "./geo.js";
import { timetable, stopTime } from "./timetable.js";
import { DEFAULT_DURATION, scope, hubs, day, key, stops } from "./model.js";

export default function RideEditor({
  kind,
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
  initialGroup,
}) {
  const offer = kind === "offer";
  const [step, go] = useState(0);
  const [problem, warn] = useState("");
  const [autoPoint,setAutoPoint]=useState("")
  const [coords,setCoords] = useState({});
  const [count, setCount] = useState(0);
  const [trip, set] = useState({
    start: from,
    end: to,
    via: "",
    via2: "",
    viaMinutes: "", via2Minutes: "", detourMinutes: "",
    point: "",
    date: when,
    time: "18:00",
    durationMinutes: String(DEFAULT_DURATION),
    vehicle: offer ? "Car" : "Either",
    cost: "0",
    activeId: initialGroup || (list.length === 1 ? list[0].gid : ""),
    limit: 0,
  });
  const target = list.find((g) => g.gid === trip.activeId);
  const landmarks=pickupLandmarks(target,live)
  const heading = useRef(null);
  const parent = data.directory.find((g) => g.id === target?.parent);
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
  const ranges = [
    0,
    1,
    ...((target?.demo && hubs.includes(target?.area)) || target?.lat != null
      ? [2, 3, 4]
      : []),
    ...(parent?.status === "Approved" ? [5] : []),
  ];
  const visibility =
    trip.limit === 0
      ? target?.co + " members only"
      : trip.limit === 1
        ? "Groups at " + target?.area
        : trip.limit === 5
          ? parent?.co + " and its subgroups"
          : scope[trip.limit] + " of " + target?.area;
  function change(fields) {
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
  const labels=["start",...["via","via2"].slice(0,count),"end"];
  function readPins() { return labels.map(name=>parsePin(coords[name])) }
  if (step>0 && labels.some(name=>coords[name]?.trim())) prepared.pins=readPins();
  function submit(e, submittedAt) {
    e.preventDefault();
    if (busy) return;
    if (!step) {
      if (!target) return warn("Choose an approved community.");
      if (!trip.start.trim() || !trip.end.trim() || !trip.point.trim())
        return warn("Enter both stops and a public meeting point.");
      if (new Set(line.map(key)).size !== line.length)
        return warn("Use different locations for each stop.");
      if ((count > 0 && !trip.via.trim()) || (count > 1 && !trip.via2.trim()))
        return warn("Fill in each extra stop or remove it.");
      try { readPins() } catch(error){ return warn(error.message) }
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
        {step===2 && offer && <RoadEstimate ride={prepared} live={live}/>}
        {trip.point && (
          <p>
            <MapPinned size={17} />
            {trip.point}
          </p>
        )}
        <p>
          <Clock size={17} />
          {depart} · {trip.durationMinutes} min{count>0 && step===2 ? " · "+detourMinutes+" extra min included" : ""}
        </p>
        <p>
          {trip.vehicle === "Bike" ? (
            <Bike size={18} />
          ) : (
            <CarFront size={18} />
          )}
          {trip.vehicle} · 1 seat{" "}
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
                <label>
                  From
                  <StopInput required saved={data.me?.savedPlaces} suggestions={[...landmarks.map(p=>p.name),...suggestions]}
                    maxLength={50}
                    placeholder="Pickup location"
                    {...field("start")}
                  />
                </label>
                {["via", "via2"].slice(0, count).map((name, i) => (
                  <div className="extra" key={name}>
                    <label>
                      Stop {i + 1}
                      <StopInput required saved={data.me?.savedPlaces} suggestions={[...landmarks.map(p=>p.name),...suggestions]}
                        maxLength={50}
                        {...field(name)}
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
                    {...field("end")}
                  />
                </label>
                {!offer&&<label>Public pickup pin (optional)
                  <small>For Open Ride, choose a public landmark on the map or paste its latitude and longitude. We round the pin to three decimals and share it with your selected audience. Never use a home address. Leave blank for route and board requests only.</small>
                  <input placeholder="Latitude, longitude" maxLength={50} value={coords.start||""}
                    onChange={e=>setCoords({...coords,start:e.target.value})}/>
                </label>}
                {!offer&&<PickupMap key={JSON.stringify([trip.activeId,trip.start])} landmarks={landmarks} live={live} value={coords.start||""}
                  onPick={(point,name)=>{
                    if(name){
                      change({start:name,point:name})
                      setAutoPoint(name)
                    }
                    setCoords(old=>({...old,start:point.join(", ")}))
                  }}/>}
                {!offer&&<details className="pin-input">
                  <summary>Add a public destination pin (optional)</summary>
                  <small>For route matching, use a public landmark only. We round to three decimal places and share the pin with your selected audience.</small>
                  <label>Destination latitude, longitude
                    <input placeholder="Public drop-off coordinates" maxLength={50} value={coords.end||""}
                      onChange={e=>setCoords({...coords,end:e.target.value})}/>
                  </label>
                </details>}
                {offer && <details className="pin-input">
                  <summary>Add public stop pins (optional)</summary>
                  <small>Paste latitude, longitude for public landmarks only. Pins are rounded to three decimal places and shared with this ride’s audience. Never pin a home.</small>
                  {labels.map((name,i)=><label key={name}>Pin {i+1} · {trip[name]||"Stop"}
                    <input placeholder="Latitude, longitude" maxLength={50} value={coords[name]||""}
                      onChange={e=>setCoords({...coords,[name]:e.target.value})}/>
                  </label>)}
                </details>}
                <label>
                  Public meeting point
                  <input
                    required
                    maxLength={50}
                    placeholder="e.g. Main gate, visitor pickup"
                    {...field("point")}
                  />
                </label>
              </>
            )}
            {step === 1 && (
              <>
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
                {offer && <RoadEstimate ride={prepared} live={live} apply={fields=>
                  change(Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,String(v)])))}/>}
                <label>
                  Estimated trip length (minutes)
                  <input type="number" required min="1" max="1440" step="1" {...field("durationMinutes")} />
                </label>
                <small>Confirmation reserves this whole time for both people, including anyone joining along the way.</small>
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
                          onClick={() => change({ vehicle: v })}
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
                <label>
                  Visible to
                  <select
                    value={trip.limit}
                    onChange={(e) => change({ limit: Number(e.target.value) })}
                  >
                    {ranges.map((i) => (
                      <option value={i} key={i}>
                        {i === 0 ? target.co + " only" : scope[i]}
                      </option>
                    ))}
                  </select>
                </label>
                <small>{visibility}</small>
              </>
            )}
            {step === 2 && (
              <>
                {summary}
                <JourneySummary ride={{...prepared,kind}}/>
                <small>Only publish public meeting points. The stops shown here will be visible to your chosen audience.</small>
                {!offer&&<p>{prepared.pins?.[0]?"Open Ride pickup pin shared with "+visibility+" · "+prepared.pins[0].join(", "):"No pickup pin. Your request can appear on the board and in Route Ride."}</p>}
                {!offer&&prepared.pins?.[1]&&<p>Public destination shared with {visibility} · {prepared.pins[1].join(", ")}</p>}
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
                disabled={busy}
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
