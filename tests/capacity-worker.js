// Test-only entry. The Miniflare service binding supplies synthetic identities.
import {serveBoard} from "../app/api/board/store.js"
export default {
  async fetch(request,env){
    const userId=request.headers.get("fixture")
    if(!/^fixture[0-9]+$/.test(userId))return new Response(null,{status:403})
    return serveBoard(request,env.DB,{userId},false)
  }
}
