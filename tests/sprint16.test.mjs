import test from "node:test"
import assert from "node:assert/strict"
import {contribution,referenceText} from "../app/contribution.js"
import {simulate} from "../scripts/settlement-simulation.mjs"

test("Posted totals distinguish budgets, party size, missed pickups and invalid prices",()=>{
  const ride={kind:"offer",cost:999,seats:4}
  assert.equal(contribution(ride).total,3996)
  assert.equal(contribution({...ride,kind:"request"}).total,999)
  assert.match(referenceText(contribution({...ride,noShowAt:1})),/No charge/)
  for(const cost of [null,-1,1.2,1000,"0"])assert.equal(contribution({...ride,cost}),null)
  assert.equal(contribution({...ride,seats:5}),null)
})

const order={booking:"synthetic",agreedPaise:15000}
const capture={id:"c",ref:order.booking,currency:"INR",paise:15000,type:"captured"}
const refund={...capture,id:"r",type:"refunded"}
const failure={...capture,id:"f",type:"failed"}
test("Offline ledger reconciles retries, cancellation, late capture and full refund",()=>{
  const events=[failure,failure,capture,capture]
  assert.equal(simulate(order,[failure]).status,"failed")
  const paid=simulate(order,events)
  assert.equal(paid.failures,1)
  assert.equal(paid.driverCredit,15000)
  const cancelled={...order,cancelled:true}
  assert.equal(simulate(cancelled,[]).passengerDebit,0)
  assert.equal(simulate(cancelled,events).refundDue,15000)
  assert.equal(simulate({...order,agreedPaise:0},[]).status,"free")
  for(const history of [events,[...events,refund,refund]]){
    const row=simulate(cancelled,history)
    assert.equal(row.passengerDebit,row.driverCredit+row.refundDue)
    assert.equal(row.driverCredit,0)
  }
  assert.equal(simulate(cancelled,[capture,refund]).passengerDebit,0)
})
test("Offline ledger rejects mismatches, double captures and unexpected reversals",()=>{
  for(const patch of [{currency:"USD"},{ref:"other"},{paise:10},{type:"failed"},{id:"second"}])
    assert.throws(()=>simulate(order,[capture,{...capture,...patch}]))
  assert.throws(()=>simulate(order,[refund]))
})
