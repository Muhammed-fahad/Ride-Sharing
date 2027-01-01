import assert from "node:assert/strict"
import {createRequire} from "node:module"
const {chromium}=createRequire(import.meta.url)("playwright")
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
const group={co:"Example",area:"Whitefield",type:"Workplace",gid:"sample"}
const board={
  me:{name:"Local Member",groups:[group],savedPlaces:["Lake View"]},rides:[],flags:[],invites:[],incidents:[],
  directory:[{...group,id:group.gid,aliases:[],status:"Approved",own:true}],
  memberships:[{gid:group.gid,aliases:[],status:"Confirmed",mine:true,manager:true,id:"member"}]
}
try{
// Renderer regression only. This local fixture excludes service and network latency.
  const {budget}=await import("../app/domain/experience.ts")
  const {translate}=await import("../app/journey.js")
  for(const lang of ["en","ta","kn"]){
    const page=await browser.newPage({viewport:{width:360,height:740},reducedMotion:"reduce",serviceWorkers:"block"})
    const t=k=>translate(lang,k)
    const errors=[]
    page.on("pageerror",err=>errors.push(err.message))
    await page.addInitScript(language=>localStorage.setItem("wayfolk-language",language),lang)
    await page.route("**/api/mobile",r=>r.fulfill({json:{available:true,verified:true}}))
    await page.route("**/api/maps",r=>r.fulfill({json:{places:false,routes:[],matches:[],saved:false}}))
    let reads=0
    await page.route("**/api/board",r=>{
      const {op,query:q}=r.request().postDataJSON()
      assert.equal(op,"read")
      if(q)reads++
      return r.fulfill({json:{...board,rides:q?[{id:"example",p:group,limit:0,vehicle:"Car",cost:10,kind:"offer",
        start:q.from,end:q.to,date:q.date,time:q.time,durationMinutes:30,available:1}]:[]}})
    })
    await page.goto("http://127.0.0.1:5173/",{timeout:120000})
    const from=page.getByPlaceholder(t("Pickup location"),{exact:true})
    const to=page.getByPlaceholder(t("Destination"),{exact:true})
    await from.fill("Public gate")
    await from.press("Enter")
    assert(await to.evaluate(input=>document.activeElement===input))
    await to.fill("Station road")
    await to.press("Enter")
    await page.locator(".wf-match").waitFor()
    const count=lang==="en"?100:1
    for(let index=1;index<=count;index++){
      if(index>1)await page.locator(".wf-submit .primary").click()
      await page.waitForFunction(n=>performance.getEntriesByName("wayfolk.search.rendered").length>=n,index,{timeout:5000})
      assert.equal(await page.locator(".wf-match").count(),1)
    }
    assert.equal(reads,count)
    if(lang==="en"){
      const times=await page.evaluate(()=>performance.getEntriesByName("wayfolk.search.rendered").map(e=>e.duration))
      const result=budget("browser",times)
      console.log("100 local search renders",result)
      assert(result.pass)
    }
    await page.addStyleTag({content:"html{font-size:150%!important}"})
    const check=async screen=>{
      const wide=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth])
      assert(wide[0]<=wide[1],JSON.stringify({lang,screen,wide}))
    }
    await check("results")
    await page.getByRole("button",{name:t("Post ride"),exact:true}).click()
    await page.getByRole("dialog").getByRole("button",{name:new RegExp(t("Request a ride"))}).click()
    await page.locator(".ride-editor").waitFor()
    await check("editor")
    await page.getByRole("button",{name:t("Continue"),exact:true}).waitFor()
    assert.deepEqual(errors,[])
    console.log(lang,"keyboard, results and editor zoom passed")
    await page.close()
  }
}finally{await browser.close()}
