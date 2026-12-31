// Synthetic mobile provider. Never sends SMS or contacts a real account.
import {createRequire} from "node:module"
import assert from "node:assert/strict"
import {translate} from "../app/journey.js"
const {chromium,webkit}=createRequire(import.meta.url)("playwright")
const browser=process.env.WAYFOLK_BROWSER==="webkit"?await webkit.launch():await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined})
try{
  for(const language of ["en","ta","kn"]){
    const page=await browser.newPage({viewport:{width:320,height:740},serviceWorkers:"block"})
    page.setDefaultTimeout(15000)
    await page.addInitScript(()=>{
      const now=Date.now
      window.advanceClock=()=>{Date.now=()=>now()+61000;document.dispatchEvent(new Event("visibilitychange"))}
    })
    await page.addInitScript(lang=>localStorage.setItem("wayfolk-language",lang),language)
    let attempts=0,sends=0,reads=0
    await page.route("**/api/board",r=>{reads++;return r.abort()})
    await page.route("**/api/mobile",r=>{
      const {op}=r.request().postDataJSON()
      if(op==="status")return ++attempts===1?r.abort():r.fulfill({json:{available:true,verified:false}})
      if(op==="send"){sends++;return r.fulfill({json:{sent:true}})}
      return r.fulfill({status:400,json:{error:"Check your code and number. If the code expired, request another."}})
    })
    const button=label=>page.getByRole("button",{name:translate(language,label),exact:true})
    await page.goto("http://127.0.0.1:5173/",{timeout:120000})
    await page.locator("#mobile-error[role=alert]").waitFor({timeout:120000})
    await page.locator(".wf-intro > summary").click()
    assert.equal(await page.locator(".wf-intro li").count(),3)
    for(const label of ["My first ride","My first offer"]){
      const guide=page.locator(".wf-intro > details").filter({hasText:translate(language,label)})
      await guide.locator("summary").click()
      await guide.locator("p").waitFor()
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),language+" guide overflow")
      await guide.locator("summary").click()
    }
    assert.equal(sends+reads,0)
    await page.locator(".wf-intro > summary").click()
    await button("Try again").click()
    await page.locator('input[type="tel"]').fill("9000000000")
    await button("Send code").click()
    const paste=code=>page.locator('input[autocomplete="one-time-code"]').evaluate((el,code)=>{
      const event=new Event("paste",{bubbles:true,cancelable:true})
      Object.defineProperty(event,"clipboardData",{value:{getData:()=>code}})
      el.dispatchEvent(event)
    },code)
    await paste("1234567")
    await page.locator("#mobile-error[role=alert]").waitFor()
    await paste("123 456")
    await page.locator("#mobile-error[role=alert]").waitFor({state:"hidden"})
    assert.equal(await page.locator(".mobile-check button:disabled").count(),1)
    const picker=page.getByRole("combobox",{name:"Language"})
    await picker.selectOption(language==="en"?"kn":"en")
    assert.equal(await page.locator('input[autocomplete="one-time-code"]').inputValue(),"123456")
    await picker.selectOption(language)
    await button("Verify code").click()
    await page.locator("#mobile-error[role=alert]").waitFor()
    assert.equal(await page.locator("#mobile-error[role=alert]").textContent(),translate(language,"Check your code and number. If the code expired, request another."))
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),language+" overflow")
    const otp=page.locator('input[autocomplete="one-time-code"]')
    assert.equal(await otp.inputValue(),"")
    assert.equal(await otp.getAttribute("aria-describedby"),"mobile-error")
    await page.evaluate(()=>window.advanceClock())
    await button("Resend code").waitFor()
    assert.ok(await button("Resend code").isEnabled())
    await page.setViewportSize({width:740,height:320})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await button("Change number").click()
    assert.equal(await page.locator('input[autocomplete="one-time-code"]').count(),0)
    assert.equal(reads,0)
    assert.equal(sends,1)
    await page.close()
    console.log(language,"mobile recovery, cooldown and rejected code passed")
  }
}finally{await browser.close()}
