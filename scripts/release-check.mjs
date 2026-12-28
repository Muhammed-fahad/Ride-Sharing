import {readFileSync,readdirSync} from "node:fs"
import {join} from "node:path"
import assert from "node:assert/strict"
const errors=[]
function inspect(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name)
    if(entry.isDirectory()){inspect(path);continue}
    if(!/\.(js|jsx|ts|tsx|json|mjs)$/.test(path))continue
    const source=readFileSync(path,"utf8")
    if(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|\b(?:AKIA[A-Z0-9]{16}|ghp_[\w]{36})\b/.test(source))
      errors.push("Potential credential in "+path)
    if(/(?:WAYFOLK_VERIFY_TOKEN|WAYFOLK_PHONE_KEY)\s*[:=]\s*["'][^"']+/.test(source))
      errors.push("Embedded provider secret in "+path)
    if(/(?:PickupMap|StopInput|landmarks|pickup-map|journey-summary|stop-input)\./.test(path)&&
       /\b(?:fetch|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|geolocation)\b/.test(source))
      errors.push("Review data access in "+path)
  }
}
inspect("app")
const pkg=JSON.parse(readFileSync("package.json"))
const scripts=pkg.scripts.test.split(" ")
for(const f of readdirSync("tests").filter(f=>f.endsWith(".test.mjs")))
  if(!scripts.includes("tests/"+f))errors.push("Unit test outside suite: "+f)
assert.deepEqual(errors,[])
console.log("Release checks passed for selected credential patterns, map data boundaries and unit suite inclusion")
