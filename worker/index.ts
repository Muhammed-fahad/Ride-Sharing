import {timedNotices} from "../app/api/board/timed.js"
import {notifyRoutes} from "../app/api/board/route-alerts.js"
import {drain,operationalReview} from "../app/api/events.js"
import {withBackground} from "../app/api/background.js"
import {pushConfig,flushPush} from "../app/api/board/push.js"
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

async function maintain(env: Cloudflare.Env, scheduledTime?: number) {
    if (!env.DB) throw new Error("Missing maintenance database")
    const now = Date.now()
    const db = env.DB
    const native = scheduledTime !== undefined
    // Delayed or invalid deliveries must never renew location readiness.
    if (scheduledTime !== undefined && (!Number.isSafeInteger(scheduledTime) ||
        scheduledTime > now + 5000 || now - scheduledTime >= 150000)) {
      console.error(JSON.stringify({event:"wayfolk.cleanup",signal:"invalid-time"}))
      return {state:"invalid-time"}
    }
    const slot = Math.floor((scheduledTime ?? now) / 60000)
    const event = native ? "wayfolk.cleanup" : "wayfolk.fallback"
    const previous = await db.prepare("SELECT completed FROM trip_cleanup WHERE id=1").first<number>("completed")
    const gap = previous === null ? null : now - previous
    if (!native && gap !== null && gap >= 0 && gap < 150000) return {state:"native",previous}
    const owner = crypto.randomUUID()
    // A single persistent receipt fences replayed slots and concurrent isolates.
    // An interrupted run cannot hold the next minute indefinitely.
    try {
      const claimed = await db.prepare(`INSERT INTO community_records(id,payload)
        VALUES('receipt/scheduled-maintenance',json_object('slot',?1,'owner',?2,'until',?3+55000,'native',?4,'committed',0))
        ON CONFLICT(id) DO UPDATE SET payload=excluded.payload
        WHERE json_extract(payload,'$.until')<=?3 AND (
          json_extract(payload,'$.slot')<?1 OR
          (json_extract(payload,'$.slot')=?1 AND (json_extract(payload,'$.committed')=0 OR (json_extract(payload,'$.native')=0 AND ?4=1))))
        RETURNING id`).bind(slot,owner,now,native ? 1 : 0).first()
      if (!claimed) return {state:"duplicate"}
      if (native && gap !== null && (gap >= 150000 || gap < 0))
        console.error(JSON.stringify({event,signal:"gap",gapMs:gap}))
      const batch = await db.batch([
        db.prepare("DELETE FROM community_records WHERE id GLOB 'trust/*' AND json_extract(payload,'$.kind') IN ('contact','signal','share') AND json_extract(payload,'$.expires')<=?").bind(now),
        db.prepare("DELETE FROM trip_call WHERE expires<=?").bind(now),
        db.prepare("DELETE FROM search_draft WHERE expires<=?").bind(now),
        db.prepare("DELETE FROM trip_message WHERE expires<=?").bind(now),
        db.prepare("DELETE FROM route_watch WHERE expires<=?").bind(now),
        db.prepare("DELETE FROM trip_push WHERE expires<=?").bind(now),
        db.prepare("DELETE FROM trip_fix WHERE expires<=?").bind(now),
        db.prepare("DELETE FROM community_records WHERE id GLOB 'receipt/match-*' AND json_extract(payload,'$.until')<=?").bind(now),
        db.prepare("DELETE FROM community_records WHERE id GLOB 'receipt/nearby-*' AND json_extract(payload,'$.until')<=?").bind(now),
        db.prepare("DELETE FROM event_totals WHERE bucket < date(?/1000,'unixepoch','-30 days')").bind(now),
        db.prepare("DELETE FROM event_outbox WHERE attempts>=5 AND created<=?").bind(now-604800000),
        db.prepare("UPDATE trip_push SET pending=0,retry=0 WHERE pending>0 AND pending<=?").bind(now-300000),
        // Do not clear active challenges, in-flight sends, account links or throttle windows.
        db.prepare("UPDATE mobile_verification SET challenge=NULL,expires=0 WHERE challenge IS NOT NULL AND expires<=?1 AND next_send<=?1").bind(now),
        db.prepare("UPDATE mobile_verification SET sessions='[]' WHERE verified_until<=? AND sessions<>'[]'").bind(now),
        db.prepare("DELETE FROM community_records WHERE id GLOB 'receipt/search-*' AND json_extract(payload,'$.until')<=?").bind(now),
        db.prepare(`UPDATE community_records SET payload=json_set(payload,'$.committed',1)
          WHERE id='receipt/scheduled-maintenance' AND json_extract(payload,'$.owner')=?`).bind(owner),
        db.prepare(`INSERT INTO trip_cleanup(id,completed)
          SELECT ?3,?1 FROM community_records WHERE id='receipt/scheduled-maintenance'
          AND json_extract(payload,'$.owner')=?2
          ON CONFLICT(id) DO UPDATE SET completed=max(completed,excluded.completed)`).bind(now,owner,native ? 1 : 2),
      ])
      if (!batch.at(-1)?.meta.changes) throw new Error("Superseded maintenance")
      console.info(JSON.stringify({event,signal:"ok",slot,at:now,
        expiredFixes:batch[6].meta.changes,expiredMessages:batch[3].meta.changes}))
      let degraded = false
      try {
        const delivered = await drain(db,now)
        const health = await operationalReview(db,now)
        const line = JSON.stringify({event:"wayfolk.operations",delivered,...health})
        if (Object.values(health).some(v=>Number(v)>0)) console.warn(line)
        else console.info(line)
      } catch { degraded = true }
      try { await timedNotices(db) } catch { degraded=true }
      const push = pushConfig(env)
      try {
        const queued = await notifyRoutes(db,null,push,Date.now(),()=>{ degraded=true })
        if (!queued) await flushPush(db,push,Date.now())
      } catch { degraded = true }
      if (degraded) console.error(JSON.stringify({event:"wayfolk.delivery",signal:"deferred"}))
      const stats = await db.prepare(`SELECT count(*) queued,
        coalesce(max(?1-created),0) oldestMs, coalesce(sum(attempts),0) attempts,
        (SELECT count(*) FROM trip_push WHERE pending>0 AND retry<=?1) duePush
        FROM event_outbox`).bind(now).first()
      await db.prepare(`UPDATE community_records SET payload=json_set(payload,'$.until',0)
        WHERE id='receipt/scheduled-maintenance' AND json_extract(payload,'$.owner')=?`).bind(owner).run()
      return {state:degraded?"deferred":"completed",completed:now,stats}
    } catch {
      // Only undo our own uncommitted claim. A lost response after commit
      // must not let a retry deliver the same minute twice.
      await db.prepare(`UPDATE community_records SET payload=json_set(payload,'$.until',0) WHERE id='receipt/scheduled-maintenance'
        AND json_extract(payload,'$.owner')=? AND json_extract(payload,'$.committed')=0`)
        .bind(owner).run().catch(()=>{})
      console.error(JSON.stringify({event,signal:"failed"}))
      throw new Error("Trip maintenance failed")
    }
}

const worker = {
  async scheduled(controller: ScheduledController, env: Cloudflare.Env) {
    await maintain(env,controller.scheduledTime)
  },
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    // Owner-private Sites dispatch authenticates the service token and consumes it.
    // Disable this route before changing the audience. Never accept browser calls.
    if (new URL(request.url).pathname === "/internal/maintenance") {
      if (request.method !== "POST" || request.headers.has("origin") ||
          request.headers.has("sec-fetch-site") || request.headers.has("oai-authenticated-user-id") ||
          request.headers.get("X-Wayfolk-Maintenance") !== "1") return new Response(null,{status:403})
      const result = await maintain(env)
      return Response.json(result,{headers:{"Cache-Control":"no-store"}})
    }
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
