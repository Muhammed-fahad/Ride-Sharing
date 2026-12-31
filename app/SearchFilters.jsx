"use client"
import {X} from "lucide-react"
export default function SearchFilters({
    filterOpen,dirty,tab,space,setSpace,price,setPrice,directOnly,
    setFullRoute,maxDetourMinutes,setExtra,extra,vehicle,V,tr,fullRoute,
    clearFilters,setFilterOpen
}){
 return <>
                  <div className="wf-filters">
                {!filterOpen&&dirty&&<div className="applied">
                  {tab==="offer"&&space&&<button onClick={()=>setSpace(false)}>Folding wheelchair space<X size={14}/></button>}
                  {tab==="offer"&&price!==""&&<button onClick={()=>setPrice("")}>Up to ₹{price}<X size={14}/></button>}
                  {directOnly&&<button onClick={()=>setFullRoute(false)}>Full route<X size={14}/></button>}
                  {maxDetourMinutes!=null&&<button onClick={()=>setExtra("")}>≤ {extra} extra min<X size={14}/></button>}
                  {vehicle!=='Any vehicle'&&<button aria-label={"Remove "+vehicle+" filter"} onClick={()=>V("Any vehicle")}>{vehicle}<X size={14}/></button>}
                </div>}
                {filterOpen&&<div className="options" id="options">
                  <label>{tr("Vehicle")}<select value={vehicle} onChange={e=>V(e.target.value)}>{["Any vehicle","Car","Bike"].map(v=><option key={v} value={v}>{tr(v)}</option>)}</select></label>
                  {tab==="offer"&&<>
                    <label>{tr("Maximum per seat (₹)")}<input inputMode="numeric" placeholder={tr("Any price")} value={price} onChange={e=>setPrice(e.target.value.replace(/[^0-9]/g,"").slice(0,3))}/></label>
                    <label><input type="checkbox" checked={space} onChange={e=>setSpace(e.target.checked)}/> {tr("Room for a folded wheelchair")}</label>
                    <label>{tr("Pickup and drop")}<select value={fullRoute?"full":"any"} onChange={e=>setFullRoute(e.target.value==="full")}>
                      <option value="any">{tr("Include intermediate stops")}</option><option value="full">{tr("Full route only")}</option>
                    </select></label>
                    <label>{tr("Max extra minutes")}<select value={extra} onChange={e=>setExtra(e.target.value)}>
                      <option value="">{tr("Any or unknown")}</option>
                      {[0,5,10,15,30].map(x=><option value={x} key={x}>{x===0?tr("No detour"):x+" "+tr("minutes")}</option>)}
                    </select></label>
                  </>}
                  <button onClick={clearFilters}>{tr("Reset")}</button>
                  <button className="primary" onClick={()=>setFilterOpen(false)}>{tr("Done")}</button>
                </div>}
                  </div>
                  <details className="wf-search-info">
                    <summary className="wf-rule">{tr("How matching works")}</summary>
                    <p>{tr("Exact stops within 30 minutes of pickup")}</p>
                    <p>{tr("Names and meeting points stay private until approval.")}</p>
                  </details>
 </>
}
