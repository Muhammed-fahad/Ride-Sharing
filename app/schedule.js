// Weekly slots use the same IST clock time, including across month boundaries.
export function datesFor(date,weeks=1) {
  if(!Number.isInteger(weeks)||weeks<1||weeks>4||typeof date!=="string"||!/^\d{4}-\d\d-\d\d$/.test(date))throw Error("Choose one to four weekly departures.")
  const first=Date.parse(date+"T00:00:00Z")
  if(!Number.isFinite(first)||new Date(first).toISOString().slice(0,10)!==date)throw Error("Choose a valid date.")
  return Array.from({length:weeks},(_,i)=>new Date(first+i*604800000).toISOString().slice(0,10))
}
export function soon(now=Date.now(),minutes=15) {
  const local=new Date(now+19800000+minutes*60000).toISOString()
  return {date:local.slice(0,10),time:local.slice(11,16)}
}
