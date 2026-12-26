// Server only. The web client never supplies a service, URL or verification SID.
const verification = /^VE[0-9a-f]{32}$/i;

export function twilioReady(env) {
  return /^AC[0-9a-f]{32}$/i.test(env.TWILIO_ACCOUNT_SID) &&
    /^VA[0-9a-f]{32}$/i.test(env.TWILIO_VERIFY_SERVICE_SID) &&
    !!env.TWILIO_AUTH_TOKEN?.trim();
}

export async function twilio(env, request, {op, phone, code, challenge}) {
  const send = op === "send";
  const sid = challenge.split(".")[1];
  if (!send && !verification.test(sid)) return {verified:false};
  const service = env.TWILIO_VERIFY_SERVICE_SID;
  const endpoint = send ? "Verifications" : "VerificationCheck";
  const res = await request(`https://verify.twilio.com/v2/Services/${service}/${endpoint}`, {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(8000),
    headers:{
      Authorization:"Basic " + btoa(env.TWILIO_ACCOUNT_SID + ":" + env.TWILIO_AUTH_TOKEN),
      "Content-Type":"application/x-www-form-urlencoded"
    },
    body:new URLSearchParams(send ? {To:phone, Channel:"sms"} : {VerificationSid:sid, Code:code})
  });
  if (!send && res.status === 404) return {verified:false};
  if (!res.ok) throw Error();
  const data = await res.json();
  if (data.service_sid !== service || data.to !== phone || data.channel !== "sms" ||
      !verification.test(data.sid) || data.account_sid !== env.TWILIO_ACCOUNT_SID) throw Error();
  if (send) return {sent:data.status==="pending", binding:challenge+"."+data.sid};
  return {verified:data.sid===sid && data.status==="approved" && data.valid===true};
}
