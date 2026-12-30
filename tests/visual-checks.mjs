import assert from "node:assert/strict"

// Solid surfaces only. Resolve transparent labels and inputs against their painted parent.
export async function checkContrast(page,selectors){
  await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
  for(const selector of selectors){
    const ratios=await page.locator(selector).evaluateAll(nodes=>{
      const luminance=css=>{
        const [r,g,b]=css.match(/[\d.]+/g).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
        return .2126*r+.7152*g+.0722*b
      }
      return nodes.filter(el=>el.getClientRects().length).map(el=>{
        let bg=el
        while(bg&&getComputedStyle(bg).backgroundColor==="rgba(0, 0, 0, 0)")bg=bg.parentElement
        const a=luminance(getComputedStyle(el).color),b=luminance(getComputedStyle(bg).backgroundColor)
        return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
      })
    })
    assert(ratios.length>0&&ratios.every(v=>v>=4.5),selector+" contrast "+ratios.join(", "))
  }
}
