// Optional browser regression. Run against a fresh local dev server only.
// Playwright is supplied by the browser test environment, outside the app bundle.
import assert from "node:assert/strict"
import {createRequire} from "node:module"
const {chromium}=createRequire(import.meta.url)("playwright")
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
const group={co:"Example",area:"Whitefield",type:"Workplace",gid:"sample"}
const board={
  me:{name:"Local Member",groups:[group]},rides:[],flags:[],invites:[],incidents:[],
  directory:[{...group,id:group.gid,status:"Approved",own:true}],
  memberships:[{gid:group.gid,status:"Confirmed",mine:true,id:"member"}]
}
try{
  const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:"block"})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on("pageerror",error=>errors.push(error.message))
  const click=name=>page.getByRole("button",{name,exact:true}).first().click()
  await page.route("**/api/mobile",route=>route.fulfill({json:{available:true,verified:true}}))
  await page.route("**/api/maps",route=>route.fulfill({json:{places:false}}))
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
  assert.deepEqual(errors,[])
  console.log("Ride planner widths, validation, offline recovery, empty results and both review flows passed")
}finally{
  await browser.close()
}
