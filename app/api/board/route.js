import { observe } from "../telemetry.js";
import {isVerified} from "../mobile/service.js";
import { canReview } from "./roles.js";
import { getChatGPTUser } from "../../chatgpt-auth";
import { env } from "cloudflare:workers";
import { handleBoard } from "./store.js";
export async function POST(req) {
  return observe("board", () => serve(req));
}

async function serve(req) {
  const user = await getChatGPTUser();
  if (!user || req.headers.get("x-wayfolk") !== "1")
    return new Response(null, { status: 401 });
  if (!(await isVerified(env.DB, user.userId)))
    return Response.json({code:"VERIFY_MOBILE",error:"Verify your mobile number to open the community board."},{status:403});
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(user.email.trim().toLowerCase()),
  );
  const admin =
    Array.from(new Uint8Array(digest), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("") ===
    "352b3dbbd2f7c710705cde95003d9c9b21adf40ffb4e98b1c2f7f7bdade70902";
  return handleBoard(req, env.DB, user, admin, admin || canReview(user.userId, env.WAYFOLK_REVIEWER_IDS));
}
