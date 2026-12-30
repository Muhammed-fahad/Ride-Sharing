// Offline fixtures only. Never accept callbacks or initiate a transfer here.
// One agreed INR amount per booking, full capture and optional full reversal.
export function simulate({booking,agreedPaise,cancelled=false},events) {
  if(!booking || !Number.isSafeInteger(agreedPaise)||agreedPaise<0)throw Error("Invalid test agreement")
  const seen=new Map()
  let paid=false, refunded=false, failures=0
  for(const {id,ref,type,paise,currency} of events){
    if(!id||ref!==booking||currency!=="INR"||paise!==agreedPaise||!paise)
      throw Error("Unmatched transaction")
    if(seen.has(id)){
      if(seen.get(id)!==type)throw Error("Conflicting event")
      continue
    }
    if(type==="failed"&&!paid)failures++
    else if(type==="captured"&&!paid)paid=true
    else if(type==="refunded"&&paid&&!refunded)refunded=true
    else throw Error("Investigate transaction sequence")
    seen.set(id,type)
  }
  const net=paid&&!refunded?agreedPaise:0
  const refundDue=cancelled?net:0
  return {booking,failures,passengerDebit:net,driverCredit:net-refundDue,refundDue,
    status:refunded?"reversed":refundDue?"refund required":cancelled?"cancelled":
      paid?"captured":!agreedPaise?"free":failures?"failed":"unpaid"}
}
