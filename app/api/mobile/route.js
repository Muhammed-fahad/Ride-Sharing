import { observe } from "../telemetry.js";
import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { handleMobile } from "./service.js";

export async function POST(req) {
  return observe("mobile", span => serve(req,span));
}

async function serve(req,span) {
  const user=await span("identity",getChatGPTUser);
  return span("mobile",()=>handleMobile(req,env,user?.userId));
}
