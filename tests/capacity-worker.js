// Test-only entry. The Miniflare service binding supplies synthetic identities.
import {serveBoard} from "../app/api/board/store.js"
export default {
  async fetch(request,env){
    const userId=request.headers.get("fixture")
    if(!/^fixture[0-9]+$/.test(userId))return new Response(null,{status:403})
    const start=Date.now()
    const response=await serveBoard(request,env.DB,{userId},false)
    // Includes the D1 wait. The isolate clock may not advance during CPU work.
    response.headers.set("X-Fixture-Elapsed",String(Date.now()-start))
    return response
  }
}
