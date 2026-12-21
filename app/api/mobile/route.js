import { observe } from "../telemetry.js";
import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { handleMobile } from "./service.js";

export async function POST(req) {
  return observe("mobile", () => serve(req));
}

async function serve(req) {
  return handleMobile(req, env, (await getChatGPTUser())?.userId);
}
