import {translate} from "./journey.js"
import React from "react"
import { journeySummary } from "./journey-summary.js"

export default function JourneySummary({ride,from,to,language}) {
  const t=x=>translate(language,x)
  const trip=journeySummary(ride,from,to)
  if (!trip) return <small>{t("Check your stops before continuing.")}</small>
  return <section className="journey-summary" aria-label="Journey summary">
    <div className="journey-summary-title">
      <b>{t(trip.partial ? "Selected segment" : "Planned trip")}</b>
      {trip.minutes !== null && <span>{trip.minutes} {t("min")}</span>}
    </div>
    <div className="journey-summary-stops">
      <div><b>{trip.from}</b><span>{t("Pickup")} · {trip.pickup || t("Confirm time")}</span></div>
      <div><b>{trip.to}</b><span>{t("Estimated arrival")} · {trip.arrival || t("Confirm time")}</span></div>
    </div>
    <small>{t("Times follow the trip plan and exclude live traffic.")}</small>
    {trip.distance && <small>{t("Approximate straight-line distance between pins")} · {trip.distance}</small>}
    <div className="journey-summary-price">
      <span>{t(trip.label)}</span><b>{t(trip.amount ?? "Confirm amount")}</b>
    </div>
    {trip.amount !== null && <small>{t(trip.note)}</small>}
  </section>
}
