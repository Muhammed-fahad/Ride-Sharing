import {progressOps} from "./trip-progress.js"
import {markBooking,dismissBooking,pendingBookings} from "./recovery.js"
// Keep only an opaque key and a digest in tab storage. Never queue a write
// for background replay after a user or membership change.
const memory = new Map()
async function intent(body) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body))
  const slot = "wayfolk-intent-" + Array.from(new Uint8Array(hash)).join("-")
  let record = memory.get(slot)
  try { record ??= JSON.parse(sessionStorage.getItem(slot)) } catch {}
  if (!record || record.until <= Date.now()) {
    record = { key: crypto.randomUUID(), until: Date.now() + 23 * 3600000 }
    memory.set(slot, record)
    try { sessionStorage.setItem(slot, JSON.stringify(record)) } catch {}
  }
  return { key: record.key, until:record.until, clear() {
    memory.delete(slot)
    try { sessionStorage.removeItem(slot) } catch {}
  }}
}

export async function sendBoard(action, request = fetch) {
  const body = JSON.stringify(action)
  const headers = { "Content-Type": "application/json", "x-wayfolk": "1" }
  const write = action.op !== "read" && await intent(body)
  if (write) headers["Idempotency-Key"] = write.key
  const booking=write&&["post","join","leave","approve","cancel",...progressOps].includes(action.op)
  const unresolved=booking&&pendingBookings().includes(write.key)
  if(booking)markBooking(write.key,write.until)
  let uncertain=false
  for (let attempt = 0; attempt < 2; attempt++) {
    let res, payload
    try {
      res = await request("/api/board", {
        method: "POST", headers, body, signal: AbortSignal.timeout(12000),
      })
      if (res.status >= 500) throw Error()
      if (res.status !== 401) payload = await res.json()
    } catch {
      uncertain=true
      if (!attempt && write) continue
      throw Error(write
        ? "Couldn’t confirm the update. Check the board or retry with the same details."
        : "Couldn’t load the board. Check your connection and try again.")
    }
    // Only a new post can safely retry a revision race without a new decision.
    if (!attempt && action.op === "post" && res.status === 409 && payload.code === "BOARD_CHANGED") continue
    if(booking&&(res.ok||(!uncertain&&!unresolved)))dismissBooking(write.key)
    if (res.status===403 && payload?.code==="VERIFY_MOBILE") throw Object.assign(Error(payload.error),{code:payload.code})
    if (res.status === 401) throw Object.assign(Error("Sign in to the hosted app to use the community board."),{code:"SIGNED_OUT"})
    if (!res.ok || payload.error) throw Error(payload.error || "Refresh the board and try again.")
    if (write) write.clear()
    return payload
  }
}
