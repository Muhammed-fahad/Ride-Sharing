export type MobileEnv={
 DB:D1Database;WAYFOLK_PHONE_KEY:string;WAYFOLK_VERIFY_URL:string;WAYFOLK_VERIFY_TOKEN:string;WAYFOLK_VERIFY_PROVIDER?:string
 TWILIO_ACCOUNT_SID?:string;TWILIO_VERIFY_SERVICE_SID?:string;TWILIO_AUTH_TOKEN?:string
}
export type Challenge={op:"send"|"verify";phone:string;challenge:string;code?:string}
export type Outcome={verified?:boolean;sent?:boolean;binding?:string}
// Server only. The web client never supplies a service, URL or verification SID.
const verification = /^VE[0-9a-f]{32}$/i;

const credential = (value:unknown) => typeof value === "string" ? value.trim() : "";

export function twilioConfigIssues(env:MobileEnv) {
  const fields = [];
  if (!/^AC[0-9a-f]{32}$/i.test(credential(env.TWILIO_ACCOUNT_SID))) fields.push("TWILIO_ACCOUNT_SID");
  if (!/^VA[0-9a-f]{32}$/i.test(credential(env.TWILIO_VERIFY_SERVICE_SID))) fields.push("TWILIO_VERIFY_SERVICE_SID");
  if (!credential(env.TWILIO_AUTH_TOKEN)) fields.push("TWILIO_AUTH_TOKEN");
  return fields;
}

export function twilioReady(env:MobileEnv) {
  return twilioConfigIssues(env).length === 0;
}

export async function twilio(env:MobileEnv, request:typeof fetch, {op, phone, code, challenge}:Challenge):Promise<Outcome> {
  const send = op === "send";
  const sid = challenge.split(".")[1];
  if (!send && !verification.test(sid)) return {verified:false};
  const service = credential(env.TWILIO_VERIFY_SERVICE_SID);
  const account = credential(env.TWILIO_ACCOUNT_SID);
  const endpoint = send ? "Verifications" : "VerificationCheck";
  const res = await request(`https://verify.twilio.com/v2/Services/${service}/${endpoint}`, {
    method:"POST", redirect:"error", signal:AbortSignal.timeout(8000),
    headers:{
      Authorization:"Basic " + btoa(account + ":" + credential(env.TWILIO_AUTH_TOKEN)),
      "Content-Type":"application/x-www-form-urlencoded"
    },
    body:new URLSearchParams(send ? {To:phone, Channel:"sms"} : {VerificationSid:sid, Code:code??""})
  });
  if (!send && res.status === 404) return {verified:false};
  if (!res.ok) {
    // Do not log provider bodies, message text, credentials, or phone numbers.
    try { console.info(JSON.stringify({event:"wayfolk.verify_provider",provider:"twilio",op:send?"send":"verify",status:res.status})); } catch {}
    throw Error();
  }
  const data:unknown = await res.json();
  if(!data||typeof data!=="object"||!("sid" in data)||typeof data.sid!=="string"||
    !("service_sid" in data)||!("account_sid" in data)||!("to" in data)||!("channel" in data)||!("status" in data))throw Error()
  if (data.service_sid !== service || data.to !== phone || data.channel !== "sms" ||
      !verification.test(data.sid) || data.account_sid !== account) throw Error();
  if (send) return {sent:data.status==="pending", binding:challenge+"."+data.sid};
  return {verified:data.sid===sid && data.status==="approved" && "valid" in data && data.valid===true};
}
