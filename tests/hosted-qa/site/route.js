import {env} from "cloudflare:workers"
import {getChatGPTUser} from "../../chatgpt-auth"
import {report,runStep,readProbe} from "../../../tests/hosted-qa/checks.mjs"
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}})
export async function GET(){
 if(!await getChatGPTUser()||!env.QA_DB||env.DB)return reply({},403)
 return reply(await report(env.QA_DB))
}
export async function POST(req){
 if(!await getChatGPTUser()||!env.QA_DB||env.DB||req.headers.get("X-QA")!=="1"||req.headers.get("sec-fetch-site")!=="same-origin")return reply({},403)
 const slot=new URL(req.url).searchParams.get("slot")
 if(slot!==null){
  if(!/^[0-3]$/.test(slot))return reply({},400)
  try{return reply(await readProbe({QA_DB:env.QA_DB},Number(slot)))}
  catch{return reply({ok:false},409)}
 }
 const step=new URL(req.url).searchParams.get("step")
 if(!/^[0-6]$/.test(step||""))return reply({},400)
 try{return reply(await runStep({QA_DB:env.QA_DB},Number(step)))}
 catch(e){
  const reason=/^(busy|missing|index|sequence|binding|race|response-\d+|subscribe|early|match|delivery|scope|count|seat|late)$/.test(e.message)?e.message:"worker"
  console.warn("QA step",step,reason)
  return reply({reason},409)
 }
}
