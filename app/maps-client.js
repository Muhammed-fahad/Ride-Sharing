export async function mapsCall(request,input,signal){
  const res=await request("/api/maps",{method:"POST",headers:{"x-wayfolk":"1","Content-Type":"application/json"},
    body:JSON.stringify(input),cache:"no-store",keepalive:input.op==="stop",
    signal:signal?AbortSignal.any([signal,AbortSignal.timeout(8500)]):AbortSignal.timeout(8500)})
  if(!res.ok)throw Error(res.status===429?"Try again in a minute.":"Map service unavailable. Check your session or use manual entry.")
  return res.json()
}

export function navigationUrl(pin,vehicle){
  if(!Array.isArray(pin)||pin.length!==2||!pin.every(Number.isFinite)||
     Math.abs(pin[0])>90||Math.abs(pin[1])>180)return null
  const params=new URLSearchParams({api:"1",destination:pin.map(x=>x.toFixed(3)).join(","),
    travelmode:vehicle==="Walk"?"walking":vehicle==="Bike"?"two-wheeler":"driving",dir_action:"navigate"})
  return "https://www.google.com/maps/dir/?"+params
}
