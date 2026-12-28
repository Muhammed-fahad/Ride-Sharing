import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare } from "miniflare";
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
  function call(account,op,code) {
    const req=new Request("https://fake.invalid",{method:"POST",
      headers:{"x-wayfolk":"1","content-type":"application/json"},
      body:JSON.stringify({op,phone:"+919000000001",code})});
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
  assert.equal(await isVerified(DB,owner,now),false);
  now+=60000;
  assert.equal((await call(owner,"send")).status,200);
  const checked=await race("008888");
  assert.equal(checked.filter(r=>r.ok).length,1);
  assert.equal(checked.filter(r=>r.status===400).length,7);
  assert.equal(await isVerified(DB,owner,now),true);
  assert.equal(await isVerified(DB,other,now),false);
  assert.equal(await isVerified(DB,owner,now+86400000),false);
  console.log("Local D1 mobile cooldown, account binding, concurrent attempt cap, single consumption and expiry passed.");
} finally {
  await mf.dispose();
}
