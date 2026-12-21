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

export async function observe(endpoint, handler) {
  const traceId = crypto.randomUUID();
  const started = performance.now();
  let response, signal;
  try {
    response = await handler();
    signal = classify(response.status);
  } catch {
    // A write may already have committed. Never invoke the handler twice.
    signal = "exception";
    response = Response.json(
      { error: "The service could not confirm this request. Check your status before retrying." },
      { status: 500 },
    );
  }
  const elapsed = Math.round(performance.now() - started);
  const durationMs = Math.max(0, Math.min(600000, elapsed || 0));
  // These routes construct their own responses. Keep the body stream intact.
  response.headers.set("X-Wayfolk-Trace", traceId);
  response.headers.set("Cache-Control", "no-store");
  try {
    console.info(JSON.stringify({
      event: "wayfolk.http",
      endpoint: endpoint === "board" || endpoint === "mobile" ? endpoint : "other",
      traceId,
      status: response.status,
      durationMs,
      signal,
    }));
  } catch {
    // A logging failure must not alter a booking outcome.
  }
  return response;
}
