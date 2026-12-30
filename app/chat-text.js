export function chatText(raw){
  if(typeof raw!=="string")return ""
  const text=raw.normalize("NFKC").trim()
  if([...text].length>160||/[\p{Cc}\p{Cf}]/u.test(text)||/https?:|www\.|@|[\p{L}\d]\.[\p{L}]{2,}/iu.test(text)||
    (text.match(/\p{N}/gu)||[]).length>=4)return ""
  return text
}
