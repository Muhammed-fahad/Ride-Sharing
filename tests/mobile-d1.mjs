import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "./local-runtime.mjs";
import { handleMobile, isVerified } from "../app/api/mobile/service.js";

const mf = new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]});
try {
  const DB = await mf.getD1Database("DB");
  for (const file of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql"))) {
    for (const sql of readFileSync("drizzle/"+file,"utf8").split("--> statement-breakpoint"))
      if (sql.trim()) await DB.prepare(sql.trim()).run();
  }
  const env={DB,WAYFOLK_VERIFY_URL:"https://fake.invalid",WAYFOLK_PHONE_KEY:"s".repeat(32),WAYFOLK_VERIFY_TOKEN:"mock"};
  let sends=0, checks=0, now=10000;
  // The fake provider deliberately approves duplicate valid submissions.
  // D1 must still consume the challenge at most once.
  async function adapter(_,options) {
    const {op,challenge,code}=JSON.parse(options.body);
    if (op==="send") sends++;
    else checks++;
    return Response.json({challenge,sent:true,verified:code==="008888"});
  }
  function call(account,op,code,cookie="",phone="+919000000001") {
    const req=new Request("https://fake.invalid",{method:"POST",
      headers:{cookie,"x-wayfolk":"1","content-type":"application/json"},
      body:JSON.stringify({op,phone,code})});
    return handleMobile(req,env,account,adapter,()=>now);
  }
  const accounts=["a","b","a","b"];
  const sent=await Promise.all(accounts.map(id=>call(id,"send")));
  assert.deepEqual(sent.map(r=>r.status).sort(),[200,429,429,429]);
  assert.equal(sends,1);
  const owner=accounts[sent.findIndex(r=>r.ok)];
  const other=owner==="a"?"b":"a";
  assert.equal((await call(other,"verify","008888")).status,400);
  assert.equal(checks,0);
  const race=code=>Promise.all(Array.from({length:8},()=>call(owner,"verify",code)));
  assert.ok((await race("111111")).every(r=>r.status===400));
  assert.equal(checks,5);
  assert.equal(await isVerified(DB,owner,new Request("https://fake.invalid"),now),false);
  now+=60000;
  assert.equal((await call(owner,"send")).status,200);
  const checked=await race("008888");
  assert.equal(checked.filter(r=>r.ok).length,1);
  assert.equal(checked.filter(r=>r.status===400).length,7);
  const session=res=>{
    const raw=res.headers.get("set-cookie")
    assert.match(raw,/^__Host-wayfolk=.+; Secure; HttpOnly; SameSite=Strict; Path=\/; Max-Age=86400$/)
    return raw.split(";")[0]
  }
  const first=session(checked.find(r=>r.ok))
  const authorized=(cookie,account=owner,time=now)=>isVerified(DB,account,new Request("https://fake.invalid",{headers:{cookie}}),time)
  assert.equal(await authorized(first),true)
  assert.equal(await authorized(first,other),false)
  assert.equal(await authorized(""),false)
  assert.equal(await authorized(first,owner,now+86400000),false)
  now+=60000
  assert.equal((await call(owner,"send",null,"","+919000000002")).status,429)
  assert.equal((await call(owner,"send")).status,200)
  const second=session(await call(owner,"verify","008888"))
  const list=await (await call(owner,"devices",null,second)).json()
  assert.deepEqual(list.devices.map(d=>d.current),[false,true])
  assert.equal(JSON.stringify(list).includes("key"),false)
  const stored=await DB.prepare("SELECT sessions FROM mobile_verification WHERE account=?").bind(owner).first("sessions")
  assert.ok(!stored.includes(first.split("=")[1]))
  assert.equal((await call(other,"revokeAll",null,second)).status,403)
  assert.equal(await authorized(first),true)
  await DB.prepare("INSERT INTO trip_fix(ride,session,driver,rider,sampled,expires) VALUES('trip','phone:test',?,?,0,999999)").bind(owner,other).run()
  await DB.prepare("INSERT INTO trip_push(account,endpoint,expires) VALUES(?, 'synthetic',999999)").bind(owner).run()
  now+=60000
  assert.equal((await call(owner,"send")).status,200)
  assert.equal((await call(owner,"revokeAll",null,second)).status,200)
  assert.equal((await call(owner,"verify","008888")).status,400)
  assert.equal(await authorized(first),false)
  assert.equal(await authorized(second),false)
  for(const table of ["trip_fix","trip_push"])assert.equal(await DB.prepare("SELECT count(*) n FROM "+table).first("n"),0)
  now+=60000
  assert.equal((await call(owner,"send")).status,200)
  assert.equal(await authorized(session(await call(owner,"verify","008888"))),true)
  now+=60000
  assert.equal((await call(owner,"send")).status,429)
  console.log("Local D1 verified two browsers, expiry, OTP limits, revocation, device cleanup and recovery.")
} finally {
  await mf.dispose();
}
