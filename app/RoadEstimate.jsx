"use client";
import React, {useMemo} from "react";
import {demoRoadGraph,roadPlan} from "./roads.js";
import localRoads from "./local-roads.json";

export default function RoadEstimate({ride,live,apply}) {
  const signature=JSON.stringify(ride.pins || []);
  const plan=useMemo(()=>roadPlan(JSON.parse(signature),live?localRoads:demoRoadGraph,ride.vehicle),
    [signature,live,ride.vehicle]);
  if(!ride.pins?.some(Boolean)) return null;
  if(!plan) return <small className="road-unavailable">No road estimate for these pins and vehicle. Use the posted times.</small>;
  const {estimate:e,schedule}=plan;
  const selected=schedule && Object.entries(schedule).every(([k,v])=>Number(ride[k])===v);
  return <section className="road-estimate" aria-label="Road estimate">
    <b>{live?"Road estimate":"Demo road estimate"} · {ride.vehicle}</b>
    <div>{e.km} km · {e.minutes} min</div>
    {ride.via && <small>Without stops {e.directKm} km · {e.directMinutes} min.
      Extra travel {e.detourMinutes} min.</small>}
    <small>{live?"Local road data.":"Fictional roads."} Full trip, excluding live traffic and waiting time.</small>
    {apply && schedule && <button type="button" className="outline" disabled={selected} onClick={()=>apply(schedule)}>
      {selected?"Times match estimate":"Use estimated times"}
    </button>}
    {apply && !schedule && <small>Set stop times manually for this route.</small>}
  </section>;
}
