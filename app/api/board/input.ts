// Allow UTF-8 and escaped input for the existing 4096-character JSON policy.
// Bound allocations even for chunked requests without a Content-Length header.
const limit = 32 * 1024

export async function readAction(request: Request) {
  if(!request.body)throw RangeError()
  if (Number(request.headers.get("content-length")) > limit) throw RangeError()
  const reader = request.body.getReader()
  const decoder = new TextDecoder("utf-8", {fatal:true})
  let bytes=0, text=""
  try {
    while (true) {
      const {done,value}=await reader.read()
      if (done) break
      bytes+=value.byteLength
      if (bytes>limit) throw RangeError()
      text+=decoder.decode(value,{stream:true})
    }
    return JSON.parse(text+decoder.decode())
  } catch (err) {
    reader.cancel().catch(()=>{})
    throw err
  } finally {
    reader.releaseLock()
  }
}
