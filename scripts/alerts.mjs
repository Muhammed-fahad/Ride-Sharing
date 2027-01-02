// Evaluate one local metrics.report() window. Only emit fixed labels.
// These are operator prompts. Silence alone cannot distinguish a quiet
// service from a broken collector, and no result triggers a page or retry.
const severity = ["critical", "warning", "suppressed", "ok"]
const endpoints = ["board", "mobile", "maps", "tracker", "payment", "other"]

export function assess(summary) {
  const findings = []
  function add(level, scope, title, action) {
    findings.push({level, scope, title, action})
  }

  if(summary?.fallback?.failed)add("critical","cleanup","Backup maintenance failed",
    "Check the backup timestamp separately from the native scheduler.")
  if(summary?.cleanup?.gap||summary?.cleanup?.["invalid-time"])add("critical","cleanup","Scheduler timing fault",
    "Check clock skew and consecutive native cleanup timestamps before enabling tracking.")
  if(summary?.maintenanceDeferred)add("warning","delivery","Maintenance delivery deferred",
    "Check queue age, delivery retries and the next cleanup result.")
  if(summary?.cleanup?.failed) add("critical", "cleanup", "Scheduled cleanup failed",
    "Pause sharing, check expiry and the database heartbeat, then rehearse withdrawal before resuming.")
  if(summary?.providers?.deferred)add("warning","delivery","Push attempts deferred",
    "Check provider backoff and pending leases. Keep in-app updates available.")
  if(summary?.providers?.mapErrors)add("warning","provider","Map provider errors",
    "Check quotas and routing availability. Preserve manual entry.")
  if(summary?.providers?.verificationErrors)add("warning","provider","Verification provider errors",
    "Check service health and quota. Keep identity checks enforced.")
  if(summary?.cleanupOverdue)add("critical","cleanup","Cleanup heartbeat overdue",
    "Confirm the scheduled database heartbeat before permitting tracking.")
  const ops=summary?.operations
  if(summary?.cleanup?.ok && !ops?.samples)add("warning","telemetry","Missing maintenance metrics",
    "Check the database review and collector after cleanup.")
  if(ops?.quarantined)add("critical","queue","Jobs exhausted retries",
    "Check the consumer and deduplication records before any replay.")
  if(ops?.late)add("warning","queue","Jobs waiting over five minutes",
    "Inspect scheduler health and database contention.")
  if(ops?.expiredPush)add("warning","delivery","Expired notification backlog",
    "Check provider acceptance and delivery leases. Do not resend expired alerts.")
  if(ops?.ledgerReview)add("critical","settlement","Settlement review needed",
    "Keep payments disabled and reconcile the sandbox ledger.")
  const http = summary?.http
  const count = endpoint => http?.[endpoint]?.requests ?? 0
  const observed = endpoints.some(endpoint => count(endpoint) > 0)
  if (!observed) {
    add("critical", "telemetry", "Missing HTTP telemetry",
      "Verify the window and collector with a synthetic request before judging availability.")
  } else if (count("board") + count("mobile") > 0 && !summary.correlated) {
    add("warning", "telemetry", "No correlated spans",
      "Check stage instrumentation and collect complete request traces before attributing delays.")
  } else if (summary.correlated < count("board") + count("mobile")) {
    add("warning", "telemetry", "Partial trace coverage",
      "Some requests have no related spans. Check event loss and window boundaries before comparing stages.")
  }

  if (summary?.overflow) add("warning", "telemetry", "Incomplete window",
    "Collect a shorter window. Dropped traces can bias rates and percentiles.")
  if (summary?.invalid) add("warning", "telemetry", "Invalid events excluded",
    "Check event schemas and field limits using synthetic data.")
  if (summary?.duplicates) add("warning", "telemetry", "Duplicate records excluded",
    "Check for repeated exports or duplicate instrumentation.")
  if (summary?.orphanSpans) add("warning", "telemetry", "Unmatched spans",
    "Check window boundaries and confirm each trace has a completion event.")

  for (const endpoint of endpoints) {
    const requests = count(endpoint)
    if (!requests) {
      // 'other' is a fallback bucket, never a required traffic source.
      if (observed && ["board","mobile"].includes(endpoint)) add("warning", endpoint, "Empty endpoint coverage",
        "Confirm expected traffic and run a synthetic check for this endpoint.")
      continue
    }
    if (["payment","tracker"].includes(endpoint) && http[endpoint].errors > 0)
      add("critical",endpoint,"Critical workflow failure",endpoint==="payment" ?
        "Reconcile provider status before retrying. Keep uncertain transfers on hold." :
        "Check location freshness and device connectivity. Treat stale positions as unavailable.")
    if (requests < 100) {
      add("suppressed", endpoint, "Insufficient sample",
        "Collect at least 100 requests on this endpoint before evaluating rates and latency.")
      continue
    }
    const flags = http[endpoint].flags
    if (flags.includes("server_errors")) add("critical", endpoint, "Server errors at or above 1%",
      "Check dependency failures and recent changes. Verify booking status before any retry.")
    if (flags.includes("slow_responses")) add("warning", endpoint, "Slow responses",
      "Compare stage p95 durations and check for a regression against the previous window.")
    if (flags.includes("high_conflict_rate")) add("warning", endpoint, "Conflicts at or above 10%",
      "Check concurrent changes and stale revisions. Preserve booking guards.")
    const excessiveRejections = http[endpoint].rejected >= requests / 2
    if (excessiveRejections) add("warning", endpoint, "Half or more requests rejected",
      "Inspect authentication, validation, conflicts and rate limits before changing access controls.")
    if (!flags.length && !findings.some(f=>f.scope===endpoint&&f.level==="critical") && !summary.overflow && !excessiveRejections) add("ok", endpoint, "Within measured thresholds",
      "Compare with the next complete window.")
  }

  const flags = summary?.flags ?? []
  if (summary?.dispatch?.empty_search >= 100 && summary.dispatch.matched_search === 0)
    add("warning", "dispatch", "Empty matching coverage",
      "Check listing availability and test a known route without widening community access.")
  if (flags.includes("inspect_connection_failures")) add("warning", "dispatch", "Driver sessions stopped",
    "Review connection failures and confirm drivers can reconnect.")
  if (flags.includes("inspect_repeated_retries")) add("warning", "dispatch", "Repeated retries",
    "Check connectivity and service latency before changing retry limits.")
  if (flags.includes("inspect_client_errors")) add("warning", "client", "Client errors observed",
    "Reproduce with synthetic accounts and check the recovery screen.")
  if (flags.includes("inspect_slow_render")) add("warning", "client", "Repeated slow renders",
    "Profile the initial screen on a representative device.")
  return findings.sort((a,b) => severity.indexOf(a.level) - severity.indexOf(b.level))
}

// One instance per monitoring stream. Return fixed routing decisions only.
// The external responder system must persist, deliver and acknowledge them.
export function incidentRouter(){
  const open=new Map()
  return function evaluate(summary,now,acknowledged=[]){
    if(!Number.isSafeInteger(now)||now<0)throw Error("Invalid clock")
    const current=new Set(assess(summary).filter(a=>a.level==="critical").map(a=>a.scope))
    const routes=[]
    for(const scope of new Set([...current,...open.keys()])){
      const unknown=summary?.invalid||summary?.overflow||
        (["queue","settlement"].includes(scope)&&!summary?.operations?.samples)||
        (scope==="cleanup"&&!summary?.cleanup?.ok)||
        (summary?.http?.[scope]&&summary.http[scope].requests<100)
      if(!current.has(scope)&&!unknown){open.delete(scope);continue}
      if(!open.has(scope)){
        open.set(scope,{since:now})
        routes.push({scope,to:"primary"})
      }else{
        const incident=open.get(scope)
        if(acknowledged.includes(scope))incident.ack=true
        if(!incident.ack&&!incident.paged&&now-incident.since>=300000){
          incident.paged=true
          routes.push({scope,to:"backup"})
        }
      }
    }
    return routes
  }
}
