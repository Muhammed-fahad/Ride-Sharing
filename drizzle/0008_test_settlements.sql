CREATE TABLE test_settlement (
 booking TEXT PRIMARY KEY NOT NULL,
 ref TEXT UNIQUE NOT NULL,
 amount INTEGER NOT NULL CHECK(amount BETWEEN 100 AND 399600),
 driver_ok INTEGER NOT NULL DEFAULT 0,
 rider_ok INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'proposed',
 link TEXT UNIQUE,
 checkout TEXT,
 payment TEXT UNIQUE,
 version INTEGER NOT NULL DEFAULT 0,
 updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE test_settlement_event (
 ref TEXT NOT NULL,
 version INTEGER NOT NULL,
 state TEXT NOT NULL,
 amount INTEGER NOT NULL,
 updated INTEGER NOT NULL,
 PRIMARY KEY(ref,version)
);
--> statement-breakpoint
CREATE TRIGGER test_settlement_transition AFTER UPDATE ON test_settlement
WHEN OLD.state <> NEW.state
BEGIN
 INSERT INTO test_settlement_event VALUES(NEW.ref, NEW.version, NEW.state, NEW.amount, NEW.updated);
END;
--> statement-breakpoint
CREATE VIEW test_settlement_summary AS
SELECT state, count(*) AS bookings,
 sum(CASE WHEN state IN ('paid','refunding') THEN amount ELSE 0 END) AS passenger_debit,
 sum(CASE WHEN state='paid' THEN amount ELSE 0 END) AS driver_earnings,
 sum(CASE WHEN state='refunding' THEN amount ELSE 0 END) AS held,
 sum(CASE WHEN state='refunded' THEN amount ELSE 0 END) AS reversed,
 min(updated) AS oldest_update
FROM test_settlement GROUP BY state;
