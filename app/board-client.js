import {boardError} from "./domain/experience.ts"
import {versionHeader,boardVersion} from "./domain/contract.ts"
import {progressOps} from "./trip-progress.js"
import {markBooking,dismissBooking,pendingBookings} from "./recovery.js"
// Keep only an opaque key and a digest in tab storage. Never queue a write
// for background replay after a user or membership change.
const memory = new Map()
async function intent(body, persist) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body))
  const slot = "wayfolk-intent-" + Array.from(new Uint8Array(hash)).join("-")
  let record = memory.get(slot)
  if(persist)try { record ??= JSON.parse(sessionStorage.getItem(slot)) } catch {}
  if (!record || record.until <= Date.now()) {
    record = { key: crypto.randomUUID(), until: Date.now() + 23 * 3600000 }
    memory.set(slot, record)
    if(persist)try { sessionStorage.setItem(slot, JSON.stringify(record)) } catch {}
  }
  return { key: record.key, until:record.until, clear() {
    memory.delete(slot)
    if(persist)try { sessionStorage.removeItem(slot) } catch {}
  }}
}

export async function sendBoard(action, request = fetch) {
  const body = JSON.stringify(action)
  const headers = { "Content-Type": "application/json", "x-wayfolk": "1", [versionHeader]:boardVersion }
  // Keep even the digest of pickup codes and nearby areas out of tab storage.
  const write = action.op !== "read" && await intent(body, action.op !== "board" && action.query?.mode !== "nearby")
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
      if(res.status===429&&!write)throw boardError(429,false)
      if (res.status >= 500) throw Error()
      if (res.status !== 401) payload = await res.json()
    } catch (error) {
      if(error?.code==="RATE_LIMITED")throw error
      uncertain=true
      if (!attempt && write) continue
      throw boardError(0,!!write)
    }
    // Only a new post can safely retry a revision race without a new decision.
    if (!attempt && action.op === "post" && res.status === 409 && payload.code === "BOARD_CHANGED") continue
    if(booking&&(res.ok||(!uncertain&&!unresolved)))dismissBooking(write.key)
    if (res.status===403 && payload?.code==="VERIFY_MOBILE") throw Object.assign(Error(payload.error),{code:payload.code})
    if (res.status === 401) throw Object.assign(Error("Sign in to the hosted app to use the community board."),{code:"SIGNED_OUT"})
    if (!res.ok || payload.error) throw boardError(res.status,!!write,payload?.error)
    if (write) write.clear()
    return payload
  }
}
