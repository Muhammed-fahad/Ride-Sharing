import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {handleMobile,isVerified} from "../app/api/mobile/service.js";

const phone="+919000000001", code="007900";
function setup() {
  let now=1000;
  const sql=new DatabaseSync(":memory:");
  sql.exec(readFileSync("drizzle/"+readdirSync("drizzle").find(x=>x.startsWith("0003")&&x.endsWith(".sql")),"utf8"));
  sql.exec(readFileSync("drizzle/0018_browser_sessions.sql","utf8"))
  let cookie=""
  const DB={prepare(s){return {bind(...args){
    const stmt=sql.prepare(s);
    return {first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})};
  }}}};
  const env={DB,WAYFOLK_VERIFY_URL:"https://fake.invalid",WAYFOLK_PHONE_KEY:"a".repeat(32),WAYFOLK_VERIFY_TOKEN:"mock"};
  const calls=[];
  const request=async (_,options)=>{
    const body=JSON.parse(options.body);
    calls.push(body.op);
    return Response.json({challenge:body.challenge,sent:true,verified:body.code===code});
  };
  const api=(op,account="a",values={},provider=request,header="1")=>
    handleMobile(new Request("https://fake.invalid",{method:"POST",headers:{
      "content-type":"application/json","x-wayfolk":header},
      body:JSON.stringify({phone,op,...values})}),env,account,provider,()=>now).then(res=>{
      if(res.ok&&op==="verify")cookie=res.headers.get("set-cookie").split(";")[0]
      return res
    });
  return {api,env,calls,advance:ms=>now+=ms,verified:()=>isVerified(DB,"a",new Request("https://fake.invalid",{headers:{cookie}}),now),
    rows:()=>JSON.stringify(sql.prepare("SELECT * FROM mobile_verification").all())};
}

test("Mobile gate requires a hosted user, header, configured adapter and valid input",async()=>{
  const {api,env,calls}=setup();
  assert.equal((await api("send",null)).status,401);
  assert.equal((await api("send","a",{},null,"")).status,401);
  assert.equal((await api("send","a",{phone:"123"})).status,400);
  assert.equal((await api("verify","a",{code:123456})).status,400);
  env.WAYFOLK_VERIFY_URL="http://fake.invalid";
  assert.deepEqual(await (await api("status")).json(),{verified:false,available:false});
  assert.equal((await api("send")).status,503);
  assert.deepEqual(calls,[]);
});
test("Mobile gate binds account and number, consumes once and expires after 24 hours",async()=>{
  const {api,verified,advance,calls,rows}=setup();
  assert.equal((await api("send")).status,200);
  assert.equal((await api("verify","b",{code})).status,400);
  assert.equal((await api("verify","a",{code,phone:"+919000000002"})).status,400);
  assert.deepEqual(calls,["send"]);
  assert.equal(await verified(),false);
  const results=await Promise.all([api("verify","a",{code}),api("verify","a",{code})]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,400]);
  assert.equal(await verified(),true);
  assert.equal(rows().includes(phone),false);
  assert.equal(rows().includes(code),false);
  advance(86400000);
  assert.equal(await verified(),false);
});
test("Mobile gate limits concurrent sends per account and number, and five attempts per challenge",async()=>{
  const {api,calls,advance}=setup();
  const sent=await Promise.all([api("send"),api("send")]);
  assert.deepEqual(sent.map(x=>x.status).sort(),[200,429]);
  assert.equal((await api("send","b")).status,429);
  assert.equal((await api("send","a",{phone:"+919000000002"})).status,429);
  await Promise.all(Array.from({length:8},()=>api("verify","a",{code:"123456"})));
  assert.equal((await api("verify","a",{code})).status,400);
  assert.equal(calls.length,6);
  advance(60000);
  assert.equal((await api("send")).status,200);
  advance(300000);
  assert.equal((await api("verify","a",{code})).status,400);
  assert.equal(calls.length,7);
});
test("Mobile gate fails closed on provider failure, mismatched approval or late response",async()=>{
  const {api,advance,verified}=setup();
  const failed=await api("send","a",{},()=>{throw Error(phone)});
  assert.equal(failed.status,503);
  assert.equal((await failed.text()).includes(phone),false);
  assert.equal((await api("verify","a",{code})).status,400);
  advance(60000);
  await api("send");
  assert.equal((await api("verify","a",{code},()=>Response.json({verified:true,challenge:"other"}))).status,503);
  const late=await api("verify","a",{code},(_,opts)=>{
    advance(300000);
    return Response.json({verified:true,challenge:JSON.parse(opts.body).challenge});
  });
  assert.equal(late.status,400);
  assert.equal(await verified(),false);
});

function twilioFixture(){
  const fixture=setup(), {env}=fixture;
  env.WAYFOLK_VERIFY_PROVIDER="twilio";
  env.TWILIO_ACCOUNT_SID="AC"+"a".repeat(32);
  env.TWILIO_VERIFY_SERVICE_SID="VA"+"b".repeat(32);
  env.TWILIO_AUTH_TOKEN="fixture";
  const sid="VE"+"c".repeat(32);
  const requests=[];
  const provider=async(url,init)=>{
    const send=url.endsWith("/Verifications");
    requests.push({url,body:Object.fromEntries(init.body),auth:init.headers.Authorization,redirect:init.redirect});
    return Response.json({sid,account_sid:env.TWILIO_ACCOUNT_SID,service_sid:env.TWILIO_VERIFY_SERVICE_SID,
      channel:"sms",to:phone,status:send?"pending":"approved",valid:!send});
  };
  return {...fixture,provider,requests,sid};
}

test("Twilio uses server-bound SID, prevents cross-account reuse and consumes once",async()=>{
  const {api,requests,provider,env,rows,advance,sid}=twilioFixture();
  assert.deepEqual(await (await api("send","a",{},provider)).json(),{sent:true});
  advance(61000);
  assert.equal((await api("send","b",{},provider)).status,429);
  assert.equal((await api("verify","a",{code,sid:"fake"},provider)).status,200);
  assert.equal((await api("verify","a",{code},provider)).status,400);
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0].body,{To:phone,Channel:"sms"});
  assert.deepEqual(requests[1].body,{VerificationSid:sid,Code:code});
  for(const [i,r] of requests.entries()){
    assert.equal(r.url,"https://verify.twilio.com/v2/Services/"+env.TWILIO_VERIFY_SERVICE_SID+"/"+["Verifications","VerificationCheck"][i]);
    assert.equal(r.auth,"Basic "+btoa(env.TWILIO_ACCOUNT_SID+":fixture"));
    assert.equal(r.redirect,"error");
  }
  assert.ok(!rows().includes(phone)&&!rows().includes(sid));
});

test("Twilio does not fall back to the adapter or trust mismatched or expired approvals",async()=>{
  const {api,env,provider,verified,calls}=twilioFixture();
  delete env.TWILIO_AUTH_TOKEN;
  assert.equal((await api("send")).status,503);
  assert.deepEqual(calls,[]);
  env.TWILIO_AUTH_TOKEN="fixture";
  await api("send","a",{},provider);
  for(const patch of [{valid:false},{status:"pending"},{sid:"VE"+"d".repeat(32)},{to:"other"}]){
    const r=await api("verify","a",{code},async(...args)=>Response.json({...await (await provider(...args)).json(),...patch}));
    assert.ok([400,503].includes(r.status));
  }
  assert.equal((await api("verify","a",{code},async()=>new Response(null,{status:404}))).status,400);
  assert.equal(await verified(),false);
});

test("Twilio configuration logs only invalid setting names and accepts surrounding whitespace",async(t)=>{
  const {api,env,provider}=twilioFixture();
  const messages=[];
  t.mock.method(console,"info",m=>messages.push(JSON.parse(m)));
  const validService=env.TWILIO_VERIFY_SERVICE_SID;
  env.TWILIO_VERIFY_SERVICE_SID="VE"+"9".repeat(32);
  env.TWILIO_AUTH_TOKEN="  ";
  const result=await api("status");
  assert.deepEqual(await result.json(),{available:false,verified:false});
  assert.deepEqual(messages,[{event:"wayfolk.mobile_configuration",issues:["TWILIO_VERIFY_SERVICE_SID","TWILIO_AUTH_TOKEN"]}]);
  env.TWILIO_VERIFY_SERVICE_SID=" "+validService+"\n";
  env.TWILIO_AUTH_TOKEN=" fixture\n";
  env.WAYFOLK_VERIFY_PROVIDER=" twilio ";
  env.TWILIO_ACCOUNT_SID=" "+env.TWILIO_ACCOUNT_SID+" ";
  assert.deepEqual(await (await api("status")).json(),{available:true,verified:false});
  assert.equal(messages.length,1);
  const account=env.TWILIO_ACCOUNT_SID.trim();
  const sent=await api("send","a",{},async(url,opts)=>{
    assert.equal(opts.headers.Authorization,"Basic "+btoa(account+":fixture"));
    assert.ok(url.includes("/"+validService+"/"));
    return Response.json({sid:"VE"+"c".repeat(32),account_sid:account,service_sid:validService,channel:"sms",to:phone,status:"pending"});
  });
  assert.equal(sent.status,200);
});

test("An oversized body without Content-Length never reaches SMS delivery",async()=>{
  const {api,calls}=setup()
  assert.equal((await api("send","a",{extra:"南".repeat(400)})).status,413)
  assert.deepEqual(calls,[])
})

test("Browser grants evict the oldest at six without extending previous grants",async()=>{
  const {api,env,advance}=setup()
  const grants=[]
  for(let i=0;i<6;i++){
    if(i)advance(i===5?3600000:60000)
    assert.equal((await api("send")).status,200)
    const result=await api("verify","a",{code})
    const cookie=result.headers.get("set-cookie").split(";")[0]
    grants.push(new Request("https://fake.invalid",{headers:{cookie}}))
  }
  assert.equal(await isVerified(env.DB,"a",grants[0],4000000),false)
  for(const req of grants.slice(1))assert.equal(await isVerified(env.DB,"a",req,4000000),true)
  assert.equal(await isVerified(env.DB,"a",grants[1],86461000),false)
  assert.equal(await isVerified(env.DB,"a",grants[5],86461000),true)
})

test("Upgrade preserves confirmed phone tags, clears active codes and invalidates legacy access",()=>{
  const sql=new DatabaseSync(":memory:")
  sql.exec(readFileSync("drizzle/"+readdirSync("drizzle").find(x=>x.startsWith("0003")&&x.endsWith(".sql")),"utf8"))
  sql.exec("INSERT INTO mobile_verification(account,challenge,phone_hash,verified_until) VALUES('prior',NULL,'confirmed',100),('pending','open','unconfirmed',90)")
  sql.exec(readFileSync("drizzle/0018_browser_sessions.sql","utf8"))
  const rows=sql.prepare("SELECT * FROM mobile_verification ORDER BY account").all()
  assert.deepEqual(rows.map(row=>row.linked_hash),[null,"confirmed"])
  assert.ok(rows.every(row=>!row.challenge&&!row.verified_until&&row.sessions==="[]"))
  sql.close()
})
