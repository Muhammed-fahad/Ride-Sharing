// Early browser demos predate the fictional road network. Only repair the
// original two synthetic requests. Never infer pins for a posted trip.
export function restoreDemoPins(ride,origin,destination){
  if(!["5","6"].includes(ride.id)||ride.owner!==ride.id||ride.kind!=="request"||
    ride.start!==origin||ride.end!==destination||ride.status||ride.guest||ride.archived||
    ride.via||ride.via2||ride.pins?.some?.(Boolean))return ride
  return {...ride,pins:[ride.id==="5"?[.01,.005]:[.012,.006],[.012,.016]]}
}
