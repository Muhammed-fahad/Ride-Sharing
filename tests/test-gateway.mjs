import assert from "node:assert/strict"
export function fixture(DB){
  const env={DB,WAYFOLK_ENV:"dev",WAYFOLK_TEST_KEY_ID:"rzp_test_fixture",
    WAYFOLK_TEST_KEY_SECRET:crypto.randomUUID(),WAYFOLK_TEST_WEBHOOK_SECRET:crypto.randomUUID(),
    WAYFOLK_TEST_MEMBERS:"driver,rider,outside"}
  const f={env,creates:0,refunds:0,paid:false,lost:false}
  f.send=async(url,options)=>{
    assert.equal(new URL(url).origin,"https://api.razorpay.com")
    const path=new URL(url).pathname.slice(4)
    const body=options.body&&JSON.parse(options.body)
    if(body&&path==="payment_links"){
      f.creates++
      f.link={...body,id:"plink_demo",short_url:"https://rzp.io/i/fixture",order_id:"order_demo"}
      if(f.lost)throw Error("lost response")
      return Response.json(f.link)
    }
    if(path==="payment_links")return Response.json({payment_links:[f.link]})
    if(path==="payment_links/plink_demo")return Response.json({...f.link,
      amount_paid:f.paid?f.link.amount:0,status:f.paid?"paid":"created",
      payments:f.paid?[{payment_id:"pay_demo",status:"captured"}]:[]})
    if(path==="payments/pay_demo/refund"){
      assert.equal(body.amount,f.link.amount)
      f.refunds++
      if(f.refundLost)throw Error("lost refund response")
      return Response.json({status:"pending",payment_id:"pay_demo",amount:f.link.amount,currency:"INR"})
    }
    assert.equal(path,"payments/pay_demo")
    return Response.json({id:"pay_demo",currency:"INR",amount:f.link.amount,order_id:"order_demo",
      status:f.reversed?"refunded":"captured",amount_refunded:f.reversed?f.link.amount:0,captured:true})
  }
  return f
}
