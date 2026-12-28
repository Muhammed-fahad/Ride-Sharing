// One missed minute tick plus 30 seconds of scheduling jitter.
export async function cleanupReady(db,now=Date.now()){
  try{
    const completed=await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first("completed")
    return Number.isSafeInteger(completed)&&completed<=now&&now-completed<150000
  }catch{
    return false
  }
}
