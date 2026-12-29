// Continuity only. Both endpoints must independently authenticate and verify.
export async function viewerFor(nonce, account) {
  if (!/^[a-f0-9-]{36}$/.test(nonce)) return null
  const data=new TextEncoder().encode(JSON.stringify(["wayfolk.viewer",nonce,account]))
  const hash=await crypto.subtle.digest("SHA-256",data)
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("")
}
