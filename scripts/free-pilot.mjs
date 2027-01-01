// One private, non-overlapping review window. No automatic approval, network or storage.
export const fields={
  "Participation":[["drivers","Reviewed drivers on roster"],["passengers","Consenting passengers on roster"],["available","Drivers available for this window"],["activeDrivers","Drivers who offered seats"],["activePassengers","Passengers making valid requests"],["priorDrivers","Prior active drivers"],["returnDrivers","Returning drivers"],["priorPassengers","Prior active passengers"],["returnPassengers","Returning passengers"]],
  "Booking funnel":[["attempts","Distinct valid booking intents"],["requested","Seats requested"],["offered","Seats offered"],["matched","Requested seats confirmed"],["accepted","Accepted intents"],["confirmed","Confirmed bookings"],["failures","Terminal technical failures"],["shortage","Unmatched due to supply"],["searchErrors","Unmatched due to search errors"],["other","Other unmatched requests"]],
  "Trip outcomes":[["completed","Completed"],["driverCancels","Driver cancellations"],["riderCancels","Passenger cancellations"],["otherCancels","Other cancellations"],["noShows","No-shows"],["pickupFailures","Other failed pickups"],["outstanding","Still open"]],
  "Safety and operations":[["duplicates","Duplicate confirmed bookings"],["disclosures","Unauthorized community disclosures"],["critical","Unresolved critical incidents"],["severe","New critical incidents, including resolved"],["unauthorized","Other unauthorized access events"],["unsafe","Unsafe controls observed"],["charges","Charges or payment attempts"],["gaps","Staffing or consent gaps"],["complaints","Complaints"],["cases","Support cases"],["overdue","Overdue support cases"]],
  "Feedback and economics":[["stars1","1-star responses"],["stars2","2-star responses"],["stars3","3-star responses"],["stars4","4-star responses"],["stars5","5-star responses"],["savingsTrips","Completed trips with comparable costs"],["baseline","Usual costs for those trips (paise)"],["actual","Actual passenger costs (paise)"],["cost","Total operating costs (paise)"],["acquisition","Acquisition cost within total (paise)"],["newUsers","New participants"],["referrals","Referrals"],["activated","Referral activations"],["partners","Partner organizations"],["engaged","Active partner organizations"]]
}
export const keys=Object.values(fields).flat().map(([k])=>k)
export const targets=["Seat matching","Confirmed trip completion","Driver cancellation","Technical booking failure","Duplicate confirmations","Unauthorized disclosures","Mean satisfaction","Unresolved critical incidents"]
export const limits=["≥ 70%","≥ 90%","< 10%","< 1%","0","0","≥ 4.3 / 5","0"]
export function score(x){
  const bad=msg=>{throw Error(msg)}
  if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).length!==keys.length||
    !keys.every(k=>Object.hasOwn(x,k)&&Number.isSafeInteger(x[k])&&x[k]>=0&&x[k]<=1e12))
    bad("Use all aggregate fields and whole, nonnegative counts. No extra fields.")
  const {drivers,passengers,activeDrivers,activePassengers,attempts,confirmed,completed,matched,requested,offered}=x
  if(drivers<5||drivers>10||passengers<10||passengers>20)bad("Roster outside the proposed range.")
  if(activeDrivers>x.available||x.available>drivers||activePassengers>passengers||
    x.returnPassengers>Math.min(activePassengers,x.priorPassengers)||x.returnDrivers>Math.min(activeDrivers,x.priorDrivers)||
    activePassengers>attempts||activeDrivers>offered||!!activeDrivers!==!!offered||!!activePassengers!==!!attempts)
    bad("Check roster, active and returning participants.")
  if(requested<attempts||!!requested!==!!attempts||matched>Math.min(offered,requested)||
    matched<confirmed||!!matched!==!!confirmed||requested-matched<attempts-confirmed||
    confirmed>x.accepted||x.accepted>attempts||confirmed+x.shortage+x.searchErrors+x.other!==attempts||
    x.failures>x.other+x.searchErrors||x.failures<x.searchErrors)
    bad("Reconcile requested seats, bookings and unmatched reasons.")
  if(completed+x.driverCancels+x.riderCancels+x.otherCancels+x.noShows+x.pickupFailures+x.outstanding!==confirmed)
    bad("Assign one outcome to every confirmed booking.")
  const stars=[x.stars1,x.stars2,x.stars3,x.stars4,x.stars5]
  const ratings=stars.reduce((s,n)=>s+n,0),points=stars.reduce((s,n,i)=>s+n*(i+1),0)
  if(ratings>activeDrivers+activePassengers||x.overdue>x.cases||x.savingsTrips>completed||
    (!x.savingsTrips&&(x.baseline||x.actual))||x.acquisition>x.cost||x.activated>Math.min(x.newUsers,x.referrals)||
    x.engaged>x.partners||x.newUsers>drivers+passengers)bad("Check responses, support counts, savings and costs.")
  const ratio=(a,b)=>b?a/b:null
  const values=[ratio(matched,requested),ratio(completed,confirmed),ratio(x.driverCancels,confirmed),
    ratio(x.failures,attempts),x.duplicates,x.disclosures,ratio(points,ratings),x.critical]
  const meets=[10*matched>=7*requested,10*completed>=9*confirmed,10*x.driverCancels<confirmed,
    100*x.failures<attempts,!x.duplicates,!x.disclosures,10*points>=43*ratings,!x.critical]
  const results=targets.map((name,i)=>({name,target:limits[i],value:values[i],status:values[i]===null?"No data":meets[i]?"Met":"Missed"}))
  const stop=["duplicates","disclosures","critical","severe","unauthorized","unsafe","charges","gaps"].filter(k=>x[k]>0)
  const holds=[]
  if(x.outstanding)holds.push("Trips still open")
  if(x.overdue)holds.push("Overdue support")
  if(results.some(r=>r.status!=="Met"))holds.push("Missing or missed targets")
  return {enrollment:"HOLD",decision:stop.length?"STOP":holds.length?"REVIEW":"Targets met in sample only",
    stop,holds,results,details:{
      unmatchedRequests:attempts-confirmed,unmatchedSeats:requested-matched,seatUse:ratio(matched,offered),
      acceptance:ratio(x.accepted,attempts),driverAvailability:ratio(x.available,drivers),
      driverRetention:ratio(x.returnDrivers,x.priorDrivers),passengerRetention:ratio(x.returnPassengers,x.priorPassengers),
      ratings,feedbackCoverage:ratio(ratings,activePassengers+activeDrivers),
      savingsPaise:x.savingsTrips?x.baseline-x.actual:null,savingsCoverage:ratio(x.savingsTrips,completed),
      totalCostPaise:x.cost,costPerTripPaise:ratio(x.cost,completed),supportPer100:ratio(100*x.cases,completed),
      acquisitionPerNewPaise:ratio(x.acquisition,x.newUsers),referralConversion:ratio(x.activated,x.referrals),
      partnerActivity:ratio(x.engaged,x.partners)}}
}
