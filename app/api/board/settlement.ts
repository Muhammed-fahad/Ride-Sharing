interface Sandbox {
 DB:D1Database
 WAYFOLK_ENV?:string
 WAYFOLK_TEST_KEY_ID?:string
 WAYFOLK_TEST_KEY_SECRET?:string
 WAYFOLK_TEST_WEBHOOK_SECRET?:string
 WAYFOLK_TEST_MEMBERS?:string
}
interface Ledger {
 booking:string;ref:string;state:string;amount:number;version:number;updated:number
 driver_ok:number;rider_ok:number;link:string|null;checkout:string|null;payment:string|null
}
type Update=Partial<Pick<Ledger,"link"|"checkout"|"payment">>
interface Payment {id:string;status:string;amount:number;currency:string;order_id:string;captured:boolean;amount_refunded:number}
interface Link {
 id:string;status:string;amount:number;currency:string;order_id:string;reference_id:string;amount_paid:number
 short_url:string;payments?:{payment_id:string;status:string}[]
}
interface Refund {payment_id:string;amount:number;currency:string;status:string}
type SandboxInput={op:string;id:string;amount?:number}
type Gateway=ReturnType<typeof gateway>
import {contribution} from "../../contribution.js"
import {readView} from "./store.js"

export function configured(env:Sandbox){
  return env.WAYFOLK_ENV==="dev" && /^rzp_test_[a-zA-Z0-9]+$/.test(env.WAYFOLK_TEST_KEY_ID||"") &&
    Boolean(env.WAYFOLK_TEST_KEY_SECRET && env.WAYFOLK_TEST_WEBHOOK_SECRET)
}

function requireMatch(ok:unknown):asserts ok{
  if(!ok)throw Error("Settlement requires review")
}

function gateway(env:Sandbox,send:typeof fetch){
  requireMatch(configured(env))
  return async <T>(path:string,body?:Record<string,unknown>):Promise<T>=>{
    const result=await send("https://api.razorpay.com/v1/"+path,{
      method:body?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(7000),
      headers:{"Content-Type":"application/json",Authorization:"Basic "+btoa(env.WAYFOLK_TEST_KEY_ID+":"+env.WAYFOLK_TEST_KEY_SECRET)},
      body:body?JSON.stringify(body):undefined
    })
    requireMatch(result.ok)
    return result.json<T>()
  }
}

const find=(db:D1Database,id:string)=>db.prepare("SELECT * FROM test_settlement WHERE booking=?").bind(id).first<Ledger>()
async function change(db:D1Database,row:Ledger,state:string,extra:Update={}){
  if(row.state===state && Object.entries(extra).every(([k,v])=>row[k as keyof Update]===v))return row
  const updated=await db.prepare(`UPDATE test_settlement SET state=?,link=?,checkout=?,payment=?,
    updated=?,version=version+1 WHERE booking=? AND version=? RETURNING *`)
    .bind(state,extra.link??row.link,state==="ready"?extra.checkout??row.checkout:null,
      extra.payment??row.payment,Date.now(),row.booking,row.version).first<Ledger>()
  requireMatch(updated)
  return updated
}

function validateLink(row:Ledger,link:Link){
  requireMatch(link.reference_id===row.ref && link.amount===row.amount && link.currency==="INR" &&
    /^plink_[A-Za-z0-9]+$/.test(link.id) && (!row.link||link.id===row.link))
}

async function reconcile(db:D1Database,row:Ledger,api:Gateway){
  if(!row.link){
    const results=await api<{payment_links:Link[]}>("payment_links?reference_id="+encodeURIComponent(row.ref))
    const matches=results.payment_links.filter(l=>l.reference_id===row.ref)
    requireMatch(matches.length===1)
    validateLink(row,matches[0])
    row=await change(db,row,"checking",{link:matches[0].id})
  }
  const link=await api<Link>("payment_links/"+row.link)
  validateLink(row,link)
  if(!row.payment && link.status==="created" && link.amount_paid===0){
    requireMatch(/^https:\/\/(rzp\.io|rzp\.co)\/[a-zA-Z0-9/_-]+$/.test(link.short_url))
    return change(db,row,"ready",{checkout:link.short_url})
  }
  if(!row.payment && ["cancelled","expired"].includes(link.status) && link.amount_paid===0)
    return change(db,row,link.status)
  // Partial checkout is disabled. Multiple successful charges need review.
  const charges=link.payments?.filter(p=>p.status==="captured"||p.status==="refunded")??[]
  requireMatch(charges.length<=1)
  if(row.payment&&charges.length)requireMatch(row.payment===charges[0].payment_id)
  const payment=row.payment||charges[0]?.payment_id
  requireMatch(/^pay_[a-zA-Z0-9]+$/.test(payment) && link.status==="paid" && link.amount_paid===row.amount)
  const p=await api<Payment>("payments/"+payment)
  requireMatch(p.id===payment && link.order_id && p.order_id===link.order_id &&
    p.amount===row.amount && p.currency==="INR" && p.captured===true)
  if(p.status==="refunded" && p.amount_refunded===row.amount)
    return change(db,row,"refunded",{payment})
  requireMatch(p.status==="captured" && p.amount_refunded===0 && row.state!=="refunded")
  return change(db,row,row.state==="refunding"?"refunding":"paid",{payment})
}

async function statement(db:D1Database,row:Ledger,driver:boolean){
  // Bound events to the version we read, even during concurrent reconciliation.
  const {results:history}=await db.prepare(
    "SELECT state,updated FROM test_settlement_event WHERE ref=? AND version<=? ORDER BY version DESC LIMIT 12"
  ).bind(row.ref,row.version).all<{state:string;updated:number}>()
  const paid=row.state==="paid"
  const pending=row.state==="refunding"
  return {history:history.reverse(),state:row.state,ref:row.ref,amount:row.amount,updated:row.updated,driver,
    agreed:Boolean(driver?row.driver_ok:row.rider_ok),both:Boolean(row.driver_ok&&row.rider_ok),
    checkout:!driver&&row.state==="ready"?row.checkout:undefined,
    debit:paid||pending?row.amount:0,earnings:paid?row.amount:0,held:pending?row.amount:0}
}

export async function settle(env:Sandbox,account:string,input:SandboxInput,send=fetch){
  const {DB:db}=env
  if(!configured(env)||!env.WAYFOLK_TEST_MEMBERS?.split(",").map(x=>x.trim()).includes(account))return {disabled:true}
  const {id,op}=input
  if(typeof id!=="string"||id.length>64)return null
  const board=await readView(db,account,false,false)
  const ride=board.rides.find((r:{id:string})=>r.id===id)
  if(!ride?.parentRide||ride.status!=="Confirmed"||!ride.finishedAt||!ride.boardedAt||
    ride.noShowAt||!(ride.mine||ride.joined))return null
  const driver=ride.kind==="offer"?ride.mine:ride.joined
  const amount=(contribution(ride)?.total??0)*100
  if(!amount)return {state:"free"}
  let row=await find(db,id)
  if(row)requireMatch(row.amount===amount)
  // After a timeout or a reopened trip, re-read the authoritative payment.
  // A recovery must never resend a checkout or refund request.
  if(op==="recover"&&row&&["checking","ready","paid","refunding"].includes(row.state)){
    const latest=await reconcile(db,row,gateway(env,send))
    return statement(db,latest,driver)
  }
  if(op==="status"||op==="recover")return row?statement(db,row,driver):{state:"proposed",amount,driver}
  if(input.amount!==amount)return null
  if(op==="agree"){
    const field=driver?"driver_ok":"rider_ok"
    row=await db.prepare(`INSERT INTO test_settlement(booking,ref,amount,updated,${field}) VALUES(?,?,?,?,1)
      ON CONFLICT(booking) DO UPDATE SET ${field}=1,updated=excluded.updated,version=version+1
      WHERE amount=excluded.amount AND state='proposed' RETURNING *`)
      .bind(id,crypto.randomUUID(),amount,Date.now()).first<Ledger>()
    return row?statement(db,row,driver):null
  }
  if(!row?.driver_ok||!row.rider_ok)return null
  const api=gateway(env,send)
  if(op==="create"&&!driver&&row.state==="proposed"){
    // Claim before network I/O. An ambiguous response is recovered by reference only.
    row=await change(db,row,"checking")
    const link=await api<Link>("payment_links",{reference_id:row.ref,amount,currency:"INR",
      accept_partial:false,description:"Wayfolk sandbox",notify:{email:false,sms:false},
      reminder_enable:false,expire_by:Math.floor(Date.now()/1000)+3600})
    validateLink(row,link)
    row=await change(db,row,"checking",{link:link.id})
  }else if(op==="refund"&&driver&&row.state==="paid"){
    row=await change(db,row,"refunding")
    const refund=await api<Refund>("payments/"+row.payment+"/refund",{amount,speed:"normal"})
    requireMatch(refund.payment_id===row.payment&&refund.amount===amount&&refund.currency==="INR"&&
      ["pending","processed"].includes(refund.status))
  }else if(op!=="refresh"||row.state==="proposed")return null
  return statement(db,await reconcile(db,row,api),driver)
}

export async function event(env:Sandbox,raw:ArrayBuffer,signature:string|null,send=fetch){
  if(!configured(env)||!signature||!/^([a-f0-9]{2}){32}$/.test(signature||""))return false
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.WAYFOLK_TEST_WEBHOOK_SECRET),
    {name:"HMAC",hash:"SHA-256"},false,["verify"])
  if(!await crypto.subtle.verify("HMAC",key,Uint8Array.from(signature.match(/../g)!,x=>parseInt(x,16)),raw))return false
  const data:{payload?:{payment_link?:{entity?:Partial<Link>};refund?:{entity?:Partial<Refund>}}}=JSON.parse(new TextDecoder().decode(raw))
  const link=data.payload?.payment_link?.entity
  const payment=data.payload?.refund?.entity?.payment_id
  if(!link?.reference_id&&!payment)return true
  const row=link?.reference_id?
    await env.DB.prepare("SELECT * FROM test_settlement WHERE ref=?").bind(link.reference_id).first<Ledger>():
    await env.DB.prepare("SELECT * FROM test_settlement WHERE payment=?").bind(payment).first<Ledger>()
  if(row && row.state!=="proposed" && row.state!=="refunded" && (!link||!row.link||link.id===row.link))
    await reconcile(env.DB,row,gateway(env,send))
  return true
}
