// Aggregate operational signals only. No ride, device, account, money or
// community identifier leaves its source table. An optional publisher must
// deduplicate by event id because transport acknowledgement may be lost.
export async function drain(db,now=Date.now(),publish){
  const lease=crypto.randomUUID()
  const {results}=await db.prepare(`UPDATE event_outbox SET lease=?1,
    attempts=attempts+1,due=?2+60000 WHERE id IN (
    SELECT id FROM event_outbox WHERE due<=?2 AND attempts<5 ORDER BY due,created LIMIT 50)
    RETURNING id,kind,created`).bind(lease,now).all()
  if(!results.length)return 0
  if(publish)await publish(results.map(({id,kind,created})=>({id,kind,created,version:1})))
  // The same lease guards both statements. A late worker can never increment
  // counters for a row reclaimed by a different delivery attempt.
  const [,ack]=await db.batch([
    db.prepare(`INSERT INTO event_totals(bucket,count)
      SELECT date(created/1000,'unixepoch')||'/'||kind AS b,count(*)
      FROM event_outbox WHERE lease=? GROUP BY b
      ON CONFLICT(bucket) DO UPDATE SET count=count+excluded.count`).bind(lease),
    db.prepare("DELETE FROM event_outbox WHERE lease=?").bind(lease)
  ])
  return ack.meta.changes
}

export async function operationalReview(db,now=Date.now()){
  const row=await db.prepare(`SELECT
    (SELECT count(*) FROM event_outbox WHERE attempts>=5 AND due<=?1) quarantined,
    (SELECT count(*) FROM event_outbox WHERE created<?1-300000) late,
    (SELECT count(*) FROM test_settlement t WHERE
      (state IN ('checking','refunding') AND updated<?1-900000)
      OR (state IN ('paid','refunded','refunding') AND
      (payment IS NULL OR driver_ok=0 OR rider_ok=0 OR NOT EXISTS
      (SELECT 1 FROM test_settlement_event e WHERE e.ref=t.ref AND e.state=t.state AND e.amount=t.amount)))) ledgerReview,
    (SELECT count(*) FROM trip_push WHERE pending>0 AND pending<?1-300000) expiredPush`).bind(now).first()
  return row
}
