import React from "react"
import { journeySummary } from "./journey-summary.js"

export default function JourneySummary({ride,from,to}) {
  const trip=journeySummary(ride,from,to)
  if (!trip) return <small>Check your stops before continuing.</small>
  return <section className="journey-summary" aria-label="Journey summary">
    <div className="journey-summary-title">
      <b>{trip.partial ? "Selected segment" : "Planned trip"}</b>
      {trip.minutes !== null && <span>{trip.minutes} min</span>}
    </div>
    <div className="journey-summary-stops">
      <div><b>{trip.from}</b><span>Pickup · {trip.pickup || "Confirm time"}</span></div>
      <div><b>{trip.to}</b><span>Estimated arrival · {trip.arrival || "Confirm time"}</span></div>
    </div>
    <small>Times follow the trip plan and exclude live traffic.</small>
    {trip.distance && <small>Approximate straight-line distance between pins · {trip.distance}</small>}
    <div className="journey-summary-price">
      <span>{trip.label}</span><b>{trip.amount ?? "Confirm amount"}</b>
    </div>
    {trip.amount !== null && <small>{trip.note}</small>}
  </section>
}
