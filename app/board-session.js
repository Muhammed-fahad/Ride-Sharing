import {versionHeader,boardVersion} from "./domain/contract.ts"
// The server verifies identity independently. This in-memory marker detects
// an account change between viewing a board and responding to a request.
export function boardSession(request=fetch){
  const nonce=crypto.randomUUID()
  let viewer
  return async (url,options)=>{
    const headers=new Headers(options.headers)
    headers.set(versionHeader,boardVersion)
    headers.set("X-Wayfolk-Session",nonce)
    if(viewer)headers.set("X-Wayfolk-Viewer",viewer)
    const response=await request(url,{...options,headers})
    if(response.ok){
      const current=response.headers.get("X-Wayfolk-Viewer")
      if(viewer&&current!==viewer)return new Response(null,{status:401})
      if(current)viewer=current
    }
    return response
  }
}
