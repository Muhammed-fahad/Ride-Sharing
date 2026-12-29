import {withBackground} from "../app/api/background.js"
import {pushConfig,flushPush} from "../app/api/board/push.js"
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async scheduled(_event: ScheduledController, env: Cloudflare.Env) {
    if (!env.DB) throw new Error("Missing maintenance database")
    const now = Date.now()
    try {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind') IN ('contact','signal','share') AND json_extract(payload,'$.expires')<=?").bind(now),
        env.DB.prepare("DELETE FROM trip_push WHERE expires<=?").bind(now),
        env.DB.prepare("DELETE FROM trip_fix WHERE expires<=?").bind(now),
        env.DB.prepare("INSERT INTO trip_cleanup(id,completed) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET completed=max(completed,excluded.completed)").bind(now),
      ])
      await flushPush(env.DB,pushConfig(env),now).catch(()=>console.warn("Wayfolk push retry unavailable"))
      console.info(JSON.stringify({event:"wayfolk.cleanup",signal:"ok"}))
    } catch {
      console.error(JSON.stringify({event:"wayfolk.cleanup",signal:"failed"}))
      throw new Error("Trip cleanup failed")
    }
  },
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    if ((request.method === "GET" || request.method === "HEAD") &&
        new URL(request.url).pathname === "/favicon.ico") {
      return new Response(null, { status: 302, headers: { Location: "/favicon.svg" } });
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return withBackground(ctx, () => runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx)));
  },
};

export default worker;
