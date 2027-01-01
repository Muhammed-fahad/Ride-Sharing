// Render a self-contained operator worksheet without a service or telemetry.
import {readFileSync,writeFileSync} from "node:fs"
const source=readFileSync(new URL("./free-pilot.mjs",import.meta.url),"utf8").replaceAll("export ","")
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Wayfolk · Free pilot review</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1120px;background:#f3f6f2;color:#162f2b;font:16px/1.5 system-ui,sans-serif;padding:22px}header{background:#113b35;color:white;padding:30px;border-radius:18px}h1{font-size:clamp(27px,5vw,43px);letter-spacing:-1px;margin:8px 0}h2{font-size:21px;margin:24px 0 10px}p{margin:8px 0}header small{letter-spacing:2px;color:#b6e8cc}strong{color:#8d3019}header b{color:#ffce96}
.row,.grid,.stats{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,222px),1fr))}
.stats article,details,.panel{background:white;border:1px solid #cfdbd4;padding:18px;border-radius:13px}
.stats article{display:flex;flex-direction:column;justify-content:space-between}.value{font-size:28px;font-weight:650;letter-spacing:-.6px;margin:10px 0}
button,input,select{font:inherit;max-width:100%;border:1px solid #849c93;background:white;color:inherit;padding:10px;border-radius:8px}input,select{display:block;width:100%;margin-top:6px}
button,summary{font-weight:600;cursor:pointer}button.primary{background:#174e42;color:white}button:disabled{opacity:.55;cursor:default}button:focus-visible,input:focus-visible,summary:focus-visible,select:focus-visible{outline:3px solid #2175ab;outline-offset:3px}
label{display:flex;flex-direction:column;justify-content:flex-end;font-size:15px}small,.note{color:#4b665d}details{margin:10px 0}summary{font-size:17px}details .grid{margin-top:16px}.bar{display:flex;gap:10px;flex-wrap:wrap;margin:15px 0}
#decision{padding:14px 17px;border-radius:10px;margin:15px 0;background:#ffe9cb;color:#733e0b;font-weight:600}#decision.stop{background:#8b2118;color:white}
.met{color:#12644e}.miss{color:#9f2716}.note{font-size:14px}.out{padding:7px 0;border-bottom:1px solid #dde6de}.out b{display:block;font-size:20px}
li{margin:7px 0}#daily label{flex-direction:row;align-items:flex-start;justify-content:flex-start;margin:12px 0;gap:10px}#daily input{width:18px;height:18px;flex:none;margin:3px}
@media(max-width:540px){body{padding:12px}header{padding:20px}.stats{grid-template-columns:1fr 1fr;gap:7px}.stats article{padding:10px;font-size:14px}.value{font-size:22px}}
@media print{body{max-width:none;padding:0;font-size:12px}.bar,#upload,button{display:none}.stats,.grid{grid-template-columns:repeat(4,1fr)}header{background:white;color:#163832;padding:0}header b,header small{color:#87321d}article,details{break-inside:avoid}}
</style>
<header><small>WAYFOLK　 /　 11　 /　 PRIVATE OPERATIONS</small>
<h1>Free pilot review</h1>
<b>Enrollment on hold · Separate release review required</b>
<p>One approved community, one corridor and one commute window. Proposed roster of 5–10 drivers and 10–20 passengers. No payment collection.</p></header>
<h2>Review window</h2>
<div class="panel"><div class="row">
<label>Scope reference (EV- plus 4–10 digits)<input id="scope" maxlength="13" placeholder="Private reference only"></label><label>From, local date<input id="from" type="date"></label><label>Through, local date<input id="to" type="date"></label>
<label>Review type<select id="mode"><option value="dry">Supervised rehearsal</option><option value="review">Authorized records review</option><option value="sample">Synthetic example</option></select></label></div>
<p class="note">Use the same day for a daily review. Enter reconciled counts for a longer window. Never add daily unique people or average daily percentages. Use one reference per build, community, corridor and commute slot across both periods. EV-9999 is reserved for the example.</p>
<div class="bar"><button id="demo">Load synthetic example</button><button id="reset">Clear form</button><button id="load">Open saved review</button><input type="file" id="upload" accept=".json" hidden style="display:none"><button class="primary" id="save" disabled>Save private review</button><button id="print">Print</button></div>
<p class="note">Offline only. No automatic saving. Keep exports private. This tool cannot authorize a ride, contact participants, stop dispatch or page responders.</p><p id="notice" role="alert"></p></div>
<h2>Business targets</h2><div id="decision" role="status"></div>
<div class="stats" id="cards"></div>
<h2>Aggregate inputs</h2><p>Enter zero only when verified. Leave unknown values blank. All amounts use paise. ₹1 equals 100 paise.</p>
<div id="sections"></div>
<details><summary>How to count each outcome</summary><ol>
<li>Count a valid request once, including all retries. A pending request does not reserve a seat. Accepted includes confirmations. Count seats matched at confirmation and measure subsequent completion separately.</li>
<li>Assign each unconfirmed intent one reason. Search errors are terminal technical failures. Other technical failures belong under other unmatched requests and in the technical tally. Exclude temporary errors that ultimately succeeded.</li>
<li>For each confirmed booking choose one final outcome or still open. Count only driver-initiated cancellations in the driver cancellation rate. Enter any additional duplicate confirmation separately and stop.</li>
<li>Count each active adult once in their agreed role. Compare overlapping people across equal previous and current windows. A rating is one final 1–5 response per active participant, including people who failed to find a match.</li>
<li>Compare passenger out-of-pocket cost to usual travel only for comparable completed trips. Include access and onward travel. Record costs even when rides are free. Do not store identities, routes, phone numbers, location data or incident narratives here.</li></ol></details>
<h2>Supply, repeat use and costs</h2><div class="panel grid" id="more"></div>
<h2>End-of-window review</h2><div class="panel" id="daily"></div>
<details><summary>Pause and escalation procedure</summary><p>Immediately pause new enrollment and affected dispatch on duplicate confirmations, disclosures, unauthorized access, critical incidents, unsafe controls, any collection attempt or loss of consent or staffing. Protect people already in transit. Contact the staffed lead and backup via approved channels. Preserve restricted evidence separately, reconcile active trips, isolate faulty features and obtain independent retesting and explicit restart approval.</p>
<p>Before any transport, verify legal and insurance scope, signed consent and withdrawal, reviewed adults and drivers, sufficient seat supply, safe meeting points, live support coverage, deployment and recovery evidence, and a supervised no-transport rehearsal. All release conditions must close. A completed worksheet cannot lift the hold.</p></details>
<script>
${source}
const el=id=>document.getElementById(id)
const entries=Object.values(fields).flat()
const names=Object.fromEntries(entries)
const reviews=["Reconcile requests, confirmations, cancellations and support cases.","Review every incident and confirm that urgent cases have a named responder.","Collect passenger and driver feedback separately, including unmatched requests.","Assign corrections and independent retests in the restricted incident register.","Recheck consent, support coverage, seat supply and operating limits before the next window."]
for(const [group,list] of Object.entries(fields)){
 const d=document.createElement("details")
 d.open=group==="Participation"
 d.innerHTML="<summary>"+group+"</summary><div class=grid>"+list.map(([k,label])=>'<label>'+label+'<input type=number inputmode=numeric min=0 step=1 max=1000000000000 id="'+k+'"></label>').join("")+"</div>"
 el("sections").append(d)
}
el("daily").innerHTML=reviews.map((v,i)=>'<label><input type=checkbox id="check'+i+'">'+v+'</label>').join("")
const info={unmatchedRequests:"Unmatched requests",unmatchedSeats:"Unmatched seats",seatUse:"Seat utilization",acceptance:"Acceptance",driverAvailability:"Driver availability",driverRetention:"Returning drivers",passengerRetention:"Returning passengers",ratings:"Ratings received",feedbackCoverage:"Feedback coverage",savingsPaise:"Reported savings",savingsCoverage:"Cost comparison coverage",totalCostPaise:"Operating cost",costPerTripPaise:"Cost per completion",supportPer100:"Cases per 100 completions",acquisitionPerNewPaise:"Cost per new participant",referralConversion:"Referral conversion",partnerActivity:"Active partners"}
const number=n=>n.toLocaleString("en-IN",{maximumFractionDigits:3})
const pct=n=>number(n*100)+"%"
function render(){
 const x=Object.fromEntries(keys.map(k=>[k,el(k).valueAsNumber]))
 const missing=keys.filter(k=>!Number.isFinite(x[k]))
 const stop=["duplicates","disclosures","critical","severe","unauthorized","unsafe","charges","gaps"].filter(k=>x[k]>0)
 let report,msg=""
 if(missing.length)msg=missing.length+" fields awaiting verified values"
 else try{report=score(x)}catch(e){msg=e.message}
 const scope=el("scope").value
 if(!/^EV-(?!0+$)[0-9]{4,10}$/.test(scope))msg+=" · Enter the approved scope reference"
 const mode=el("mode").value,from=el("from").value,to=el("to").value
 if(!from||!to||to<from)msg+=" · Check the dates"
 const checks=reviews.map((_,i)=>el("check"+i).checked)
 const prefix=mode==="sample"?"SYNTHETIC EXAMPLE":mode==="dry"?"REHEARSAL":"RECORDS REVIEW"
 const decision=stop.length?"STOP · "+stop.map(k=>names[k]).join(", "):report?.decision||"Incomplete"
 el("decision").className=stop.length?"stop":""
 el("decision").textContent=[prefix,decision,msg,...(report?.holds||[]),checks.filter(Boolean).length+"/5 daily checks"].filter(Boolean).join(" · ")
 el("save").disabled=!report||!!msg
 el("cards").innerHTML=targets.map((name,i)=>{
  const r=report?.results[i],v=r?.value
  return '<article><span>'+name+'</span><div class=value>'+(v==null?"—":i<4?pct(v):number(v))+'</div><small>'+limits[i]+' · <b class="'+(r?.status==="Met"?"met":r?.status==="Missed"?"miss":"")+'">'+(r?.status||"No data")+'</b></small></article>'
 }).join("")
 el("more").innerHTML=Object.entries(info).map(([k,label])=>{
  const v=report?.details[k]
  return '<div class=out>'+label+'<b>'+(v==null?"—":k.endsWith("Paise")?"₹"+number(v/100):["unmatchedRequests","unmatchedSeats","ratings","supportPer100"].includes(k)?number(v):pct(v))+'</b></div>'
 }).join("")
 return {version:2,scope,mode,from,to,checks,counts:x}
}
function fill(data){
 for(const k of keys)el(k).value=data?.counts[k]??""
 el("scope").value=data?.scope||""
 el("mode").value=data?.mode||"dry"
 el("from").value=data?.from||""
 el("to").value=data?.to||""
 reviews.forEach((_,i)=>el("check"+i).checked=data?.checks?.[i]||false)
 el("mode").disabled=data?.mode==="sample"
 el("notice").textContent=""
 render()
}
const replaceOK=()=>!keys.some(k=>el(k).value!=="")||confirm("Replace the current entries? Save your review first if needed.")
el("demo").onclick=()=>{if(replaceOK())fill({scope:"EV-9999",mode:"sample",from:"2027-01-01",to:"2027-01-01",counts:{...Object.fromEntries(keys.map(k=>[k,0])),drivers:6,passengers:14,available:5,activeDrivers:5,activePassengers:12,attempts:12,requested:14,offered:12,accepted:10,confirmed:10,matched:11,completed:9,driverCancels:1,shortage:2,stars4:6,stars5:4,baseline:80000,actual:15000,savingsTrips:8,cost:120000}})}
el("reset").onclick=()=>{if(replaceOK())fill()}
el("save").onclick=()=>{
 const data=render()
 if(el("save").disabled)return
 const a=document.createElement("a")
 a.download="wayfolk-"+data.mode+"-"+data.from+"-"+data.to+".json"
 a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}))
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
el("load").onclick=()=>el("upload").click()
el("upload").onchange=async e=>{
 try{
  const file=e.target.files[0]
  if(!file||file.size>16000)throw Error()
  const d=JSON.parse(await file.text())
  if(Object.keys(d).sort().join()!=="checks,counts,from,mode,scope,to,version"||d.version!==2||typeof d.scope!=="string"||!/^EV-(?!0+$)[0-9]{4,10}$/.test(d.scope)||!["dry","sample","review"].includes(d.mode)||!Array.isArray(d.checks)||d.checks.length!==5||d.checks.some(x=>typeof x!=="boolean")||![d.from,d.to].every(s=>typeof s==="string"&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s)&&new Date(s).toISOString().slice(0,10)===s)||d.from>d.to)throw Error()
  score(d.counts)
  if(replaceOK())fill(d)
 }catch{el("notice").textContent="Import rejected. Use a valid aggregate export from this worksheet."}
 e.target.value=""
}
el("print").onclick=()=>{document.querySelectorAll("details").forEach(d=>d.open=true);window.print()}
document.addEventListener("input",render)
render()
</script></html>`
writeFileSync(process.argv[2]||"Wayfolk-Phase-11.html",page)
