export const versionHeader="X-Wayfolk-API-Version"
export const boardVersion="1"

export async function versionedBoard(request:Request,handle:()=>Promise<Response>){
  const version=request.headers.get(versionHeader)??boardVersion
  const response=version===boardVersion?await handle():
    Response.json({code:"UNSUPPORTED_VERSION",error:"Update Wayfolk and try again."},
      {status:400,headers:{"Cache-Control":"no-store"}})
  response.headers.set(versionHeader,boardVersion)
  return response
}
