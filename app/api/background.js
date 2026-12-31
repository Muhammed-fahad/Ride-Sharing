import {AsyncLocalStorage} from "node:async_hooks"

// A request owns its lifetime extension. Never retain a context across requests.
const scope = new AsyncLocalStorage()

export function withBackground(ctx, run) {
  return scope.run(ctx, run)
}

export const hasBackgroundLifetime=()=>typeof scope.getStore()?.waitUntil==="function"

// Only for work already recorded durably in the booking transaction.
// A failed provider or a lost response must never replay a booking.
export async function afterCommit(deliver) {
  const task = Promise.resolve().then(deliver).catch(() => {
    console.warn("Wayfolk background delivery unavailable")
  })
  const ctx = scope.getStore()
  if (ctx?.waitUntil) {
    try {
      ctx.waitUntil(task)
      return
    } catch {
      // Await the same task if the runtime rejects lifetime extension.
    }
  }
  await task
}
