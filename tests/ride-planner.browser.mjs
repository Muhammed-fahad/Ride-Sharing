// Optional browser regression. Run against a fresh local dev server only.
// Playwright is supplied by the browser test environment, outside the app bundle.
import assert from "node:assert/strict"
import {createRequire} from "node:module"
const {chromium}=createRequire(import.meta.url)("playwright")
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
const group={co:"Example",area:"Whitefield",type:"Workplace",gid:"sample"}
const board={
  me:{name:"Local Member",groups:[group]},rides:[],flags:[],invites:[],incidents:[],
  directory:[{...group,id:group.gid,aliases:[],status:"Approved",own:true}],
  memberships:[{gid:group.gid,aliases:[],status:"Confirmed",mine:true,id:"member"}]
}
try{
  const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:"block"})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on("pageerror",error=>errors.push(error.message))
  const click=name=>page.getByRole("button",{name,exact:true}).first().click()
  await page.route("**/api/mobile",route=>route.fulfill({json:{available:true,verified:true}}))
  let queries=0
  await page.route("**/api/maps",route=>{
    if(route.request().postDataJSON().op==="capabilities")return route.fulfill({json:{places:true}})
    if(++queries===1)return route.fulfill({status:502,json:{}})
    return route.fulfill({json:{places:[{label:"Gopalan School, Bengaluru",name:"Gopalan School",point:[12.98,77.7]}]}})
  })
  await page.route("**/api/board",route=>{
    assert.equal(route.request().postDataJSON().op,"read")
    return route.fulfill({json:board})
  })
  await page.goto("http://127.0.0.1:5173/")
  const destination=page.getByPlaceholder("Destination",{exact:true})
  await destination.waitFor()
  for(const width of [320,768,1280,375]){
    await page.setViewportSize({width,height:812})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Overflow at "+width)
  }
  assert.equal(await page.locator(".empty").count(),0)
  await click("Pickup lookup")
  await page.getByPlaceholder("Landmark and city").fill("Gopalan")
  await click("Retry place search")
  await click("Gopalan School, Bengaluru")
  assert.equal(queries,2)
  await click("Find rides")
  await page.locator(".wf-validation").waitFor()
  await destination.fill("HSR Layout")
  await page.keyboard.press("Escape")
  await click("Filters")
  await click("Done")
  await page.context().setOffline(true)
  await page.locator(".wf-offline").waitFor()
  assert(await page.getByRole("button",{name:"Find rides"}).isDisabled())
  await page.context().setOffline(false)
  await click("Find rides")
  await page.getByText("No matches yet",{exact:true}).waitFor()
  await click("Clear search")
  for(const kind of ["Offer a ride","Request a ride"]){
    await click("Post ride")
    await page.getByRole("dialog").getByRole("button",{name:new RegExp(kind)}).click()
    await page.getByPlaceholder("e.g. Main gate, visitor pickup").fill("Gate 2")
    await click("Continue")
    await click("Review ride")
    await page.locator(".reviewing").waitFor()
    await click("Cancel")
  }
  await page.setViewportSize({width:320,height:740})
  await click("Your profile")
  await page.keyboard.press("Shift+Tab")
  assert(await page.evaluate(()=>document.activeElement.closest('[role="dialog"]')!==null))
  await page.keyboard.press("Escape")
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute("aria-label")),"Your profile")
  await click("Directory")
  await page.getByLabel("Search directory").fill("unlisted")
  await page.getByText("No listings found").waitFor()
  await click("Clear filters")
  await click("My groups")
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Directory overflow")
  await click("My rides")
  await page.getByText("No rides yet").waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Trips overflow")
  for(const lang of ["ta","kn","en"]){
    await click("Community board")
    await page.getByLabel("Language").selectOption(lang)
    await page.keyboard.press("Escape")
    await page.locator("nav button").first().click()
    assert.equal(await page.locator("nav").getAttribute("lang"),lang)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Language overflow "+lang)
  }
  await page.route("**/api/maps",route=>route.fulfill({status:503,json:{}}))
  await page.route("https://*.openstreetmap.org/**",route=>route.abort())
  await click("Open street map")
  await page.getByText(/Address lookup and road estimates are unavailable/).waitFor()
  await page.evaluate(()=>Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition:(_,fail)=>fail({code:1})}}))
  await click("Centre near me")
  await page.getByText(/Location unavailable/).waitFor()
  await click("Close map")
  await page.getByPlaceholder("Destination",{exact:true}).fill("Manual stop")
  await page.keyboard.press("Escape")
  await click("Find rides")
  await page.getByText("No matches yet",{exact:true}).waitFor()
  await page.route("**/api/board",route=>route.fulfill({status:401,json:{}}))
  await page.evaluate(()=>window.dispatchEvent(new Event("focus")))
  await page.getByText("Sign-in needs attention").waitFor()
  assert.equal(await page.locator(".trip").count(),0)
  console.log("Profile focus, directory, trips, language switching, map outage, GPS denial and session expiry passed")
  assert.deepEqual(errors,[])
  console.log("Ride planner widths, validation, offline recovery, empty results and both review flows passed")
}finally{
  await browser.close()
}
