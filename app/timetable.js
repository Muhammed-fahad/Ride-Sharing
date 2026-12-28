// An older client may omit the entire schedule. Never infer a stop time.
export function timetable(trip, duration) {
  const {via, via2, viaMinutes, via2Minutes, detourMinutes} = trip
  if ([viaMinutes, via2Minutes, detourMinutes].every(x => x === undefined)) return {}
  if (!via || !Number.isInteger(viaMinutes) || viaMinutes <= 0 || viaMinutes >= duration)
    throw Error("Enter a first stop time after departure and before arrival.")
  if (via2 ? !Number.isInteger(via2Minutes) || via2Minutes <= viaMinutes || via2Minutes >= duration : via2Minutes !== undefined)
    throw Error("The second stop must follow the first and precede arrival.")
  if (!Number.isInteger(detourMinutes) || detourMinutes < 0 || detourMinutes >= duration)
    throw Error("Extra minutes must be less than the trip length.")
  return {viaMinutes, ...(via2 ? {via2Minutes} : {}), detourMinutes}
}

export function stopTime(ride, stop) {
  const offset = stop === ride.start ? 0 : stop === ride.via ? ride.viaMinutes :
    stop === ride.via2 ? ride.via2Minutes : stop === ride.end ? ride.durationMinutes : null
  if (!Number.isInteger(offset)) return null
  const date = new Date(ride.date+"T"+ride.time+":00+05:30")
  date.setTime(date.getTime() + offset * 60000)
  return date.toLocaleString("en-IN", {
    day:"numeric", month:"short", hour:"numeric", minute:"2-digit", timeZone:"Asia/Kolkata"
  }) + " IST"
}
