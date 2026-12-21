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
  expires: integer("expires").notNull().default(0),
  nextSend: integer("next_send").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  verifiedUntil: integer("verified_until").notNull().default(0),
}, table => [index("mobile_phone_cooldown").on(table.phoneHash, table.nextSend)]);
