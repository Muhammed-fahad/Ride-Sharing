import { metres } from "./geo.js"
import { key, stops } from "./model.js"
import { stopTime } from "./timetable.js"

function validPin(pin) {
  return Array.isArray(pin) && pin.length === 2 && pin.every(Number.isFinite)
    && Math.abs(pin[0]) <= 90 && Math.abs(pin[1]) <= 180
}

function validDate({date,time}) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return false
  const day = new Date(date + "T00:00:00Z")
  return Number.isFinite(+day) && day.toISOString().slice(0,10) === date
}

function stopOffsets(ride, labels) {
  const duration = ride.durationMinutes
  const end = Number.isInteger(duration) && duration > 0 && duration <= 1440 ? duration : null
  const via = labels.slice(1,-1).map(stop => stop === ride.via ? ride.viaMinutes : ride.via2Minutes)
  // Invalid or missing intermediate schedules do not invalidate the endpoints.
  const timed = via.every((v,i) => Number.isInteger(v) && v > 0 && v < end && (!i || v > via[i-1]))
  return [0, ...(timed ? via : via.map(() => null)), end]
}

function amount(ride) {
  // Review forms use strings. Empty input must never turn into a zero budget.
  const n = typeof ride.cost === "string" && /^\d+$/.test(ride.cost) ? Number(ride.cost) : ride.cost
  if (!Number.isInteger(n) || n < 0 || n > 999) return null
  return n === 0 && ride.kind === "offer" ? "Free" : "₹" + n
}

export function journeySummary(ride={}, from, to) {
  const names = stops(ride)
  const keys = names.map(key)
  const i = keys.indexOf(key(from ?? ride.from ?? ride.start))
  const j = keys.indexOf(key(to ?? ride.to ?? ride.end))
  if (!key(ride.start) || !key(ride.end) || i < 0 || j <= i || new Set(keys).size !== keys.length) return null

  const offsets = stopOffsets(ride,names)
  const dated = validDate(ride)
  const at = k => dated && offsets[k] !== null ? stopTime(ride,names[k]) : null
  const pins = Array.isArray(ride.pins) && ride.pins.length === names.length ? ride.pins : []
  const distance = validPin(pins[i]) && validPin(pins[j]) ? metres(pins[i],pins[j]) : null
  const posted = amount(ride)
  const partial = i > 0 || j < names.length - 1
  return {
    from:names[i], to:names[j], partial, pickup:at(i), arrival:at(j),
    minutes:offsets[i] === null || offsets[j] === null ? null : offsets[j] - offsets[i],
    distance:distance === null ? null : distance < 100 ? "Under 100 m" : (distance / 1000).toFixed(1) + " km",
    label:ride.kind === "request" ? "Passenger budget" : "Requested contribution",
    amount:posted,
    note:ride.kind === "request" ? "The passenger proposes this budget. Confirm the amount together."
      : posted === "Free" ? "The driver offers this seat for free."
      : partial ? "The driver listed this amount for the full trip. Confirm your share for this segment."
      : "The driver asks for this amount for one seat."
  }
}
