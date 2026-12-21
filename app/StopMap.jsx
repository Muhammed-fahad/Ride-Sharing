"use client";
import React from "react";
import {plot} from "./geo.js";
import {stops} from "./model.js";

export default function StopMap({ride}) {
  if(!ride.pins?.some(Boolean)) return null;
  const pts=plot(ride.pins), names=stops(ride);
  return <figure className="stop-map">
    <svg viewBox="0 0 300 160" role="img" aria-label="Public stop pins in travel order, north up">
      <defs><pattern id="grid-pin" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M24 0H0V24" fill="none" stroke="#c9e0e1" strokeWidth="1"/>
      </pattern></defs>
      <rect width="300" height="160" fill="url(#grid-pin)"/>
      <text x="270" y="16" fontSize="10" fill="#225960">N ↑</text>
      {pts.map((p,i)=>p&&pts[i-1]&&<line key={i} x1={pts[i-1][0]} y1={pts[i-1][1]}
        x2={p[0]} y2={p[1]} stroke="#126568" strokeWidth="3" strokeDasharray="6 4"/>)}
      {pts.map((p,i)=>p&&<g key={i} transform={`translate(${p[0]},${p[1]})`}>
        <circle r="12" fill={i===0?"#1647bf":"#126568"} stroke="white" strokeWidth="2"/>
        <text textAnchor="middle" y="4" fontSize="12" fill="white">{i+1}</text>
      </g>)}
    </svg>
    <figcaption>{names.map((n,i)=><span key={i}>{i+1}. {n}{!pts[i]?" (no pin)":""}</span>)}
      <small>Approximate stop positions. Lines show order only.</small></figcaption>
  </figure>
}
