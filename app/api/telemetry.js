// Only finite categories and a server-generated, per-request identifier belong
// in events. Do not read headers, payloads, URLs, user IDs or thrown messages.
function classify(status) {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 409) return "conflict";
  if (status === 429) return "throttled";
  if (status === 503) return "unavailable";
  if (status >= 500) return "server_error";
  if (status >= 400) return "invalid";
  return "ok";
}

function readClock() {
  try { return performance.now(); } catch { return null; }
}

function elapsedMs(started) {
  const end=readClock();
  if(!Number.isFinite(started)||!Number.isFinite(end))return null;
  const ms = Math.round(end - started);
  return Math.min(600000,Math.max(0,ms||0));
}

function emit(row) {
  if(!row.traceId||row.durationMs===null)return;
  try { console.info(JSON.stringify(row)); }
  catch { /* Diagnostic output must never change an operation's result. */ }
}

export async function observe(endpoint, handler) {
  let traceId;
  try { traceId=crypto.randomUUID(); } catch { /* Skip uncorrelated telemetry. */ }
  const started = readClock();
  const timings=[]
  const stages = endpoint==="board" ? ["identity","verification","board","matching","query","command"] :
    endpoint==="mobile" ? ["identity","mobile"] : [];
  async function span(stage,run) {
    if(!stages.includes(stage))return run();
    const begin=readClock();
    let outcome="exception";
    try {
      const value=await run();
      outcome="ok";
      return value;
    } finally {
      const durationMs=elapsedMs(begin)
      if(durationMs!==null)timings.push(stage+";dur="+durationMs)
      emit({event:"wayfolk.span",traceId,stage,durationMs,signal:outcome});
    }
  }
  let response, signal;
  try {
    response = await handler(span);
    signal = classify(response.status);
  } catch {
    // A write may already have committed. Never invoke the handler twice.
    signal = "exception";
    response = Response.json(
      { error: "The service could not confirm this request. Check your status before retrying." },
      { status: 500 },
    );
  }
  const durationMs=elapsedMs(started);
  // These routes construct their own responses. Keep the body stream intact.
  if(endpoint==="board"&&durationMs!==null)response.headers.set("Server-Timing",["worker;dur="+durationMs,...timings].join(", "))
  if(traceId)response.headers.set("X-Wayfolk-Trace", traceId);
  response.headers.set("Cache-Control", "no-store");
  emit({
    event: "wayfolk.http",
    endpoint: ["board","mobile","maps","tracker","payment"].includes(endpoint) ? endpoint : "other",
    traceId,status:response.status,durationMs,signal,
  });
  return response;
}
