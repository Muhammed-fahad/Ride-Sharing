import {fixture} from "./test-gateway.mjs"
import {settle} from "../app/api/board/settlement.js"
import {subscription} from "../app/api/board/push.js"
import {manageDevice} from "../app/api/tracker/session.js"
// Local-only pilot. Separate browser contexts use synthetic identities and real
// board operations on a single disposable D1 database. Simulated GPS and routing, no real SMS.
import {createRequire} from "node:module"
import {readFileSync,readdirSync} from "node:fs"
import assert from "node:assert/strict"
import {Miniflare} from "miniflare"
import {position} from "../app/api/maps/position.js"
import {serveBoard} from "../app/api/board/store.js"
import {sync} from "../app/directory.js"
import {day} from "../app/model.js"
const {chromium}=createRequire(import.meta.url)("playwright")
const mf=new Miniflare({modules:true,script:"export default {}",d1Databases:["DB"]})
let browser
try{
  const db=await mf.getD1Database("DB")
  for(const f of readdirSync("drizzle").sort().filter(f=>f.endsWith(".sql")))
    for(const sql of readFileSync("drizzle/"+f,"utf8").split("--> statement-breakpoint"))
      if(sql.trim())await db.prepare(sql.trim()).run()
  const gateway=fixture(db)
  const s={users:{},dir:[],links:[],flags:[],rides:[]}
  for(const id of ["a","b","c","d","e"]){
    s.dir.push({id,co:id==="a"?"Gopalan School":"Club "+id,type:"School",area:"Whitefield",aliases:[],status:"Approved"})
    for(const user of ["driver","rider","outside"]){
      s.users[user]={name:"Test "+user}
      if(user==="outside"&&id==="a")continue
      s.links.push({id:user+id,user,gid:id,status:"Confirmed"})
    }
  }
  s.trust=Object.keys(s.users).map(user=>({id:"car-"+user,kind:"driver",user,vehicle:"Car",status:"Approved",revision:1,expires:Date.now()+320*86400000}))
 sync(s)
  await db.prepare("INSERT INTO board VALUES(1,?,1)").bind(JSON.stringify(s)).run()
  const api=(userId,body,headers={})=>serveBoard(new Request("https://example.test/api/board",{
    method:"POST",headers:{"x-wayfolk":"1",...headers},body}),db,{userId},false)
  const query={gid:"a",kind:"offer",date:day(1),time:"18:00",from:"Gopalan School",to:"HSR Layout"}
  const read=async(user,action)=> (await api(user,JSON.stringify(action))).json()
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
  const errors=[],lostKeys=[]
  let interrupt=false
  async function open(userId){
    const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:"block"})
    if(userId==="driver")await page.addInitScript(()=>{
      let current=null
      const registration={pushManager:{
        getSubscription:async()=>current,
        subscribe:async()=>current={endpoint:"https://web.push.apple.com/"+"a".repeat(32),unsubscribe:async()=>{current=null;return true}}
      }}
      Object.defineProperty(window,"Notification",{configurable:true,value:{requestPermission:async()=>"granted"}})
      Object.defineProperty(navigator,"serviceWorker",{value:{register:async()=>registration,ready:Promise.resolve(registration)}})
      Object.defineProperty(window,"PushManager",{value:class {}})
    })
    page.on("pageerror",e=>errors.push(e.message))
    page.setDefaultTimeout(14000)
    await page.route("**/api/mobile",r=>r.fulfill({json:{available:true,verified:true}}))
    await db.prepare("INSERT INTO mobile_verification(account,verified_until) VALUES(?,?)").bind(userId,Date.now()+7200000).run()
    await page.route("**/api/maps",async r=>{
      const input=r.request().postDataJSON()
      if(input.op==="route")return r.fulfill({json:{km:5,minutes:13,legs:[input.points]}})
      const result=input.op==="capabilities"?{places:false,tracking:true,phone:true,...(userId==="driver"?{pushKey:"simulated"}:{})}:
        input.op.startsWith("push")?await subscription(db,userId,input):
        ["deviceStatus","pair","disconnect"].includes(input.op)?await manageDevice(db,userId,input):await position(db,userId,input)
      await r.fulfill({json:result||{},status:result?200:403})
    })
    await page.route("**/api/board",async r=>{
      const req=r.request()
      if(req.headers()["x-wayfolk-test-settlement"]){
        const result=await settle(gateway.env,userId,req.postDataJSON(),gateway.send)
        return r.fulfill({json:result||{},status:result?200:403})
      }
      const res=await api(userId,req.postData(),req.headers())
      if(interrupt&&userId==="rider"&&req.postDataJSON().op==="join"&&res.ok){
        lostKeys.push(req.headers()["idempotency-key"])
        return r.abort("connectionreset")
      }
      if(!res.ok)errors.push([req.postDataJSON().op,res.status])
      await r.fulfill({status:res.status,json:await res.json()})
    })
    await page.goto("http://127.0.0.1:5173/")
    await page.getByPlaceholder("Destination",{exact:true}).waitFor()
    await page.getByLabel("Browse community").selectOption("a")
    return page
  }
  const click=(page,name)=>page.getByRole("button",{name,exact:true}).first().click()
  const driver=await open("driver")
  await click(driver,"Post ride")
  await driver.locator(".choice").first().click()
  await driver.getByPlaceholder("Pickup location").fill(query.from)
  await driver.getByPlaceholder("Destination",{exact:true}).fill(query.to)
  await driver.getByPlaceholder("e.g. Main gate, visitor pickup").fill("Secret gate")
  await click(driver,"Continue")
  await driver.getByLabel("Date",{exact:true}).fill(query.date)
  await driver.getByLabel("Time (IST)",{exact:true}).fill(query.time)
  await driver.getByLabel("Passenger seats").selectOption("3")
  await driver.getByLabel("Repeat").selectOption("2")
  await driver.getByLabel(/Contribution per seat/).fill("40")
  await driver.getByLabel("Room for a folded wheelchair").check()
  await click(driver,"Review ride")
  await driver.getByText(/2 separate trips/).waitFor()
  await click(driver,"Publish offer")
  await driver.locator(".trip").first().waitFor()
  console.log("Posted through offer editor")
  await click(driver,"Enable closed-app alerts")
  await driver.getByText("Closed-app alerts on for this device.").waitFor()
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM trip_push").first("n"),1)
  await click(driver,"Turn off closed-app alerts")
  await driver.getByText("Closed-app alerts off.").waitFor()
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM trip_push").first("n"),0)
  console.log("Simulated push subscription and removal passed")
  assert.deepEqual((await read("outside",{op:"read",query})).rides,[])
  assert.deepEqual((await read("rider",{op:"read",query:{...query,gid:"b"}})).rides,[])
  const rider=await open("rider")
  await rider.getByLabel("Departure date").fill(query.date)
  await rider.getByLabel("Pickup time (IST)").fill(query.time)
  await rider.getByPlaceholder("Pickup location").fill("Goplaan school")
  await rider.getByPlaceholder("Destination",{exact:true}).fill("HSR")
  await rider.keyboard.press("Escape")
  await click(rider,"Find rides")
  await click(rider,"Search Gopalan School → HSR Layout")
  await rider.locator(".trip").getByText(/Driver reports room/).first().waitFor()
  await rider.locator(".wf-match").getByText("Driver documents reviewed").waitFor()
  await rider.locator(".wf-match").getByText("At your time").waitFor()
  assert.doesNotMatch(await rider.locator(".wf-match").innerText(),/Secret gate|Test driver/)
  await click(rider,"Filters")
  await rider.getByLabel("Room for a folded wheelchair").check()
  await rider.getByLabel(/Maximum per seat/).fill("39")
  await rider.locator(".trip").waitFor({state:"hidden"})
  await rider.getByText("Your filters exclude the available matches.").waitFor()
  await click(rider,"Clear filters")
  await rider.locator(".trip").waitFor()
  await rider.getByLabel(/Maximum per seat/).fill("40")
  await click(rider,"Done")
  await rider.locator(".trip").waitFor()
  for(const op of ["savePlace","removePlace"]){
    const result=await read("rider",{op,label:query.to,query})
    assert.equal(result.rides.length,1)
    assert.doesNotMatch(JSON.stringify(result.rides),/Secret gate|Test driver/)
  }
  console.log("Spelling correction, group isolation and saving a place passed")
  await rider.locator(".trip").click()
  assert.doesNotMatch(await rider.locator('[role="dialog"]').innerText(),/Secret gate|Test driver/)
  await rider.getByLabel("Seats to reserve").selectOption("2")
  await rider.getByText(/₹80 total/).waitFor()
  await rider.getByText("2 seats · ₹80 requested").waitFor()
  await rider.getByText("The driver must approve before your trip is confirmed.").waitFor()
  interrupt=true
  await click(rider,"Request seat")
  const check=rider.getByRole("button",{name:"Check booking status"})
  await check.waitFor()
  assert.ok(lostKeys[0])
  assert.deepEqual(lostKeys,[lostKeys[0],lostKeys[0]])
  await rider.context().setOffline(true)
  await rider.getByText(/Reconnect to check your booking/).waitFor()
  assert.ok(await check.isDisabled())
  await rider.context().setOffline(false)
  await rider.reload()
  await check.click()
  await rider.getByText(/Update recorded/).waitFor()
  assert.equal(lostKeys.length,2)
  interrupt=false
  assert.equal((await read("rider",{op:"read"})).rides.filter(r=>r.status==="Pending").length,1)
  console.log("Lost both booking replies, recovered after offline reload with one booking")
  await rider.locator(".trip").filter({hasText:"Pending"}).waitFor()
  await driver.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await driver.locator(".trip").filter({hasText:"Pending"}).click()
  await driver.getByText("2 passenger seats · ₹80 total").waitFor()
  assert.equal(await driver.locator(".wf-steps [aria-current=step]").innerText(),"Pending")
  assert.doesNotMatch(await driver.locator(".wf-counterpart").innerText(),/Test rider/)
  await rider.evaluate(()=>{
    window.testAlerts=[]
    Object.defineProperty(window,"Notification",{value:class {
      static permission="granted"
      constructor(title,options){window.testAlerts.push([title,options.body])}
      close(){}
    }})
    Object.defineProperty(document,"hidden",{configurable:true,value:true})
  })
  await rider.getByLabel(/Trip alerts while/).check()
  await click(driver,"Accept response")
  await driver.locator(".trip").filter({hasText:"Confirmed"}).waitFor()
  await rider.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")))
  await rider.waitForFunction(()=>window.testAlerts.length===1)
  assert.deepEqual(await rider.evaluate(()=>window.testAlerts),[["Wayfolk","Open My rides to see an update."]])
  await rider.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await rider.getByLabel(/Trip alerts while/).uncheck()
  console.log("Hidden-tab approval alert delivered without booking details")
  await rider.locator(".trip").filter({hasText:"Confirmed"}).click()
  await rider.getByRole("dialog").getByText(/Secret gate/).first().waitFor()
  assert.equal(await rider.locator(".wf-steps [aria-current=step]").innerText(),"Confirmed")
  await rider.locator(".wf-counterpart").getByText("Driver · Test driver").waitFor()
  await click(rider,"Withdraw from ride")
  await click(rider,"Keep booking")
  assert.equal((await read("rider",{op:"read"})).rides.filter(r=>r.status==="Confirmed").length,1)
  await click(rider,"Withdraw from ride")
  await click(rider,"Confirm cancellation")
  await rider.getByRole("button",{name:"Review another search"}).waitFor()
  await rider.locator('[role="dialog"]').waitFor({state:"hidden"})
  assert.equal((await read("rider",{op:"read",query})).rides.filter(r=>!r.joined).length,1)
  assert.deepEqual(errors,[])
  console.log("Pending, approval, pickup disclosure, withdrawal and seat reopening passed")
  const pickup=new Date(Date.now()+19800000+9*60000).toISOString()
  const post={op:"post",kind:"request",start:query.from,end:query.to,point:"Public stop",instant:true,allowNearby:true,pins:[[12.971,77.594],[12.94,77.62]],
    date:pickup.slice(0,10),time:pickup.slice(11,16),vehicle:"Car",limit:0,cost:75}
  for(const [user,activeId] of [["rider","a"],["outside","b"]]){
    const res=await api(user,JSON.stringify({...post,activeId}))
    assert.equal(res.status,200)
  }
  // Simulate unavailable browser push. The in-app notice must still work.
  await driver.evaluate(()=>Object.defineProperty(window,"Notification",{value:undefined}))
  let notices=0
  driver.on("console",msg=>{
    if(msg.text().includes('"event":"wayfolk.dispatch","signal":"in_app"'))notices++
  })
  await click(driver,"Drive")
  await driver.context().grantPermissions(["geolocation"])
  await driver.context().setGeolocation({latitude:12.971,longitude:77.594,accuracy:30})
  await driver.getByLabel("Matching mode").selectOption("nearby")
  await driver.getByText(/rounded area .* to the server/).waitFor()
  await click(driver,"Share area and go online")
  await driver.locator(".drive-feed article").first().waitFor({timeout:15000})
  assert.equal(await driver.locator(".drive-feed article").count(),1)
  await driver.getByText(/Ready now · Car/).first().waitFor()
  await driver.getByText(/Within 1 km of your rounded area/).waitFor()
  await driver.locator(".drive-metrics").getByText("Session left").waitFor()
  await click(driver,"Ignore")
  await driver.locator(".drive-feed article").waitFor({state:"hidden"})
  await click(driver,"Show ignored requests")
  await driver.locator(".drive-feed article").waitFor()
  await click(driver,"Go offline")
  await driver.getByLabel("Matching mode").selectOption("route")
  console.log("Destination-free GPS matching isolated one community")
  const option=driver.getByRole("checkbox",{name:/Request alerts/})
  await option.check()
  await click(driver,"Explore")
  await driver.getByLabel("Browse community").selectOption("b")
  await click(driver,"Drive")
  assert.equal(await option.isChecked(),false)
  await click(driver,"Explore")
  await driver.getByLabel("Browse community").selectOption("a")
  await click(driver,"Drive")
  assert.equal(await option.isChecked(),true)
  await driver.getByLabel("Route start").fill(post.start)
  await driver.getByLabel("Route destination").fill(post.end)
  await driver.getByLabel("Pickup date").fill(post.date)
  await driver.getByLabel(/Pickup time/).fill(post.time)
  await click(driver,"Go online")
  await driver.getByText("Matches your full route").waitFor()
  await driver.getByText("1 new request",{exact:true}).waitFor()
  assert.equal(await driver.locator(".drive-feed article").count(),1)
  const refresh=driver.waitForResponse(r=>r.url().endsWith("/api/board"))
  await driver.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await refresh
  await driver.waitForTimeout(300)
  assert.equal(notices,1)
  await option.uncheck()
  await driver.locator(".drive-notice").waitFor({state:"hidden"})
  assert.deepEqual(errors,[])
  console.log("Five memberships, independent alert toggles, single delivery and mute passed")
  await click(driver,"Review request")
  await click(driver,"Offer a lift")
  await driver.locator(".trip").filter({hasText:"Pending"}).waitFor()
  await rider.reload()
  await rider.getByRole("navigation").getByText(/My rides/).click()
  await rider.locator(".trip").filter({hasText:"Pending"}).click()
  await click(rider,"Accept response")
  await rider.locator(".trip").filter({hasText:"Confirmed"}).click()
  await driver.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await driver.locator(".trip").filter({hasText:"Confirmed"}).click()
  assert.equal(await rider.getByRole("link",{name:/Dial 112/}).getAttribute("href"),"tel:112")
  await driver.locator(".wf-counterpart").getByText("Passenger · Test rider").waitFor()
  await driver.getByText("Coordinate pickup").click()
  await driver.getByRole("combobox",{name:"Private update",exact:true}).selectOption("Running five minutes late")
  await click(driver,"Send update")
  await driver.getByText("Update sent",{exact:true}).waitFor()
  await rider.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await rider.locator(".wf-pickup p").getByText("Running five minutes late").waitFor()
  await click(driver,"I’m at pickup")
  const pickupCode=await driver.getByTestId("pickup-code").innerText()
  assert.match(pickupCode,/^\d{6}$/)
  assert.equal(await rider.getByTestId("pickup-code").count(),0)
  await rider.getByLabel("Pickup code",{exact:true}).fill(pickupCode)
  await click(rider,"I’m on board")
  await driver.context().grantPermissions(["geolocation"])
  // Each new session needs a fresh browser sample. Pairing and the passenger
  // polling interval can otherwise age a fixed mock beyond the 15s limit.
  const freshFix=()=>driver.context().setGeolocation({latitude:12.971,longitude:77.594,accuracy:20})
  await driver.getByText("Share while the phone is locked").click()
  await click(driver,"Pair phone")
  await driver.getByText(/Enter in your companion/).waitFor()
  assert.equal(await rider.getByText(/Enter in your companion/).count(),0)
  await click(driver,"Disconnect phone")
  await driver.getByText("Disconnected.",{exact:true}).waitFor()
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM trip_fix").first("n"),0)
  console.log("Driver-only companion pairing and disconnect passed")
  await driver.getByLabel(/Allow passenger ETA/).check()
  await freshFix()
  await click(driver,"Share my location")
  await driver.getByText(/Sharing approximate location/).waitFor()
  await click(driver,"Estimate to destination")
  await driver.getByText(/about 13 min by car/).waitFor()
  await click(rider,"Watch driver")
  await rider.getByText(/Approximate driver location/).waitFor()
  await rider.getByText(/Estimated time to destination · 13 min/).waitFor()
  // Leaving the foreground withdraws consent, even if the passenger keeps watching.
  const stopped=driver.waitForResponse(r=>r.url().endsWith("/api/maps")&&r.request().postDataJSON().op==="stop")
  await driver.evaluate(()=>window.dispatchEvent(new Event("pagehide")))
  assert.equal((await stopped).status(),200)
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM trip_fix").first("n"),0)
  await rider.getByText(/Waiting for the driver/).waitFor()
  await freshFix()
  await click(driver,"Share my location")
  await driver.getByText(/Sharing approximate location/).waitFor()
  assert.equal(await rider.getByText(/Estimated time to destination/).count(),0)
  await click(driver,"Complete trip")
  for(const page of [driver,rider]){
    await page.locator(".wf-progress").getByText("Completed",{exact:true}).waitFor()
    assert.equal(await page.locator(".wf-share").count(),0)
    await page.getByLabel("Rate the other member").waitFor()
    await page.getByText("Cost breakdown and support").click()
    await page.getByText("Passenger budget · ₹75",{exact:true}).waitFor()
    await click(page,"Agree to ₹75 in sandbox")
    if(page===driver)await page.getByText(/Waiting for the other member/).waitFor()
    if(page===rider){
      await click(page,"Create test checkout")
      await page.getByText("Open Razorpay test checkout").waitFor()
      gateway.paid=true
      await click(page,"Refresh test status")
      await page.getByText("Test receipt · ₹75").waitFor()
      await page.getByText(/Passenger debit ₹75 · Driver earnings ₹75/).waitFor()
      await click(page,"Dispute contribution")
      await page.getByText("Cost breakdown and support").waitFor({state:"hidden"})
      await page.locator(".trip").filter({hasText:"Completed"}).first().click()
      await page.getByText("Cost breakdown and support").click()
      await page.getByText("Contribution dispute · Open",{exact:true}).waitFor()
    }
    await click(page,"Close")
    await page.locator(".trip").filter({hasText:"Completed"}).waitFor()
  }
  assert.deepEqual(errors,[])
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM trip_fix").first("n"),0)
  await rider.locator(".trip").filter({hasText:"Completed"}).first().click()
  await rider.getByLabel("Rate the other member").selectOption("5")
  await click(rider,"Submit rating")
  await rider.locator(".trip").filter({hasText:"Completed"}).first().click()
  await rider.getByText("Rating submitted",{exact:true}).last().waitFor()
  await click(rider,"Close")
  await rider.locator(".wf-safety > summary").first().click()
  await click(rider,"Get a 10-minute code")
  await rider.locator(".wf-safety code").filter({hasText:/^[a-f0-9]{16}$/}).waitFor()
  console.log("Completed trip rating and trusted contact code passed")
  await click(rider,"Explore")
  await rider.getByText("Recent trips in this community").click()
  await rider.locator(".saved-stops button").filter({hasText:query.from}).first().click()
  assert.equal(await rider.getByPlaceholder("Pickup location").inputValue(),query.from)
  console.log("Location shared, viewed and cleared")
  console.log("Reverse-role request, arrival, passenger boarding, completion and history passed")
}finally{
  await browser?.close()
  await mf.dispose()
}
