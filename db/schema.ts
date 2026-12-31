import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
export const board = sqliteTable("board", {
  id: integer("id").primaryKey(),
  data: text("data").notNull(),
  version: integer("version").notNull(),
});

// Each entity is independent. A revision record protects atomic multi-record updates.
export const records = sqliteTable("community_records", {
  id: text("id").primaryKey(),
  payload: text("payload").notNull(),
});

// Kept separate from all community data and board responses.
export const mobileVerification = sqliteTable("mobile_verification", {
  account: text("account").primaryKey(),
  challenge: text("challenge"),
  phoneHash: text("phone_hash"),
  linkedHash: text("linked_hash"),
  sessions: text("sessions").notNull().default("[]"),
  sendWindow: integer("send_window").notNull().default(0),
  sendCount: integer("send_count").notNull().default(0),
  expires: integer("expires").notNull().default(0),
  nextSend: integer("next_send").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  verifiedUntil: integer("verified_until").notNull().default(0),
}, table => [index("mobile_phone_cooldown").on(table.phoneHash, table.nextSend)]);

// One expiring fix per confirmed segment, never part of the board projection.
export const tripFix = sqliteTable("trip_fix", {
  ride: text("ride").primaryKey(),
  session: text("session").notNull(),
  driver: text("driver").notNull(),
  rider: text("rider").notNull(),
  lat: integer("lat"),
  lng: integer("lng"),
  sampled: integer("sampled").notNull(),
  routeConsent: integer("route_consent").notNull().default(0),
  expires: integer("expires").notNull(),
}, table => [index("trip_fix_expiry").on(table.expires), index("trip_session").on(table.session)]);

// Only the last successful scheduled sweep. No trip or account identifiers.
export const tripCleanup = sqliteTable("trip_cleanup", {
  id: integer("id").primaryKey(),
  completed: integer("completed").notNull(),
});

// One current device per account. The endpoint never enters a board projection.
export const tripPush = sqliteTable("trip_push", {
  categories: integer("categories").notNull().default(15),
  quietStart: integer("quiet_start").notNull().default(0),
  quietEnd: integer("quiet_end").notNull().default(0),
  account: text("account").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  expires: integer("expires").notNull(),
  pending: integer("pending").notNull().default(0),
  retry: integer("retry").notNull().default(0),
}, table => [index("push_due").on(table.retry,table.pending)]);

export const routeWatch = sqliteTable("route_watch", {
  account: text("account").primaryKey(),
  watchRoute: text("watch_route").notNull(),
  watchAt: integer("watch_at").notNull(),
  watchHit: text("watch_hit"),
  expires: integer("expires").notNull(),
}, table => [index("route_alerts").on(table.watchRoute,table.watchAt),index("route_expiry").on(table.expires)]);

// Anonymous operational events are committed with domain writes.
export const eventOutbox = sqliteTable("event_outbox", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  created: integer("created").notNull(),
  due: integer("due").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lease: text("lease"),
},table=>[index("wf_event_due").on(table.due,table.created)])
export const eventTotals = sqliteTable("event_totals", {
  bucket: text("bucket").primaryKey(),
  count: integer("count").notNull(),
})

export const tripMessage=sqliteTable("trip_message",{
  id:text("id").primaryKey(),
  ride:text("ride").notNull(),
  sender:text("sender").notNull(),
  body:text("body").notNull(),
  created:integer("created").notNull(),
  expires:integer("expires").notNull()
},t=>[index("chat_ride").on(t.ride,t.created),index("chat_expiry").on(t.expires)])

export const tripCall=sqliteTable("trip_call",{
  ride:text("ride").primaryKey(),
  token:text("token").notNull(),
  caller:text("caller").notNull(),
  offer:text("offer").notNull(),
  answer:text("answer"),
  expires:integer("expires").notNull()
},t=>[index("call_expiry").on(t.expires)])

export const searchDraft=sqliteTable("search_draft",{
  account:text("account").primaryKey(),
  gid:text("gid").notNull(),
  data:text("data").notNull(),
  expires:integer("expires").notNull()
},t=>[index("draft_expiry").on(t.expires)])

export const favouriteRoute=sqliteTable("favourite_route",{
  id:text("id").primaryKey(),
  account:text("account").notNull(),
  gid:text("gid").notNull(),
  details:text("details").notNull()
},t=>[index("route_owner").on(t.account,t.gid)])

export const appFeedback=sqliteTable("app_feedback",{
  account:text("account").primaryKey(),
  score:integer("score").notNull(),
  topic:text("topic").notNull(),
  updated:integer("updated").notNull()
})
