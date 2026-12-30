import {digest} from "./protocol.js"
// One short-lived counter per account. The receipt namespace already has
// expiry cleanup and is excluded from all board snapshots. Store no queries.
export async function allowSearch(db,userId,scope="search") {
  const id="receipt/search-"+await digest([scope,userId])
  const now=Date.now()
  const hit=await db.prepare(`INSERT INTO community_records(id,payload)
    VALUES(?1,json_object('until',?2+60000,'count',1))
    ON CONFLICT(id) DO UPDATE SET payload=CASE
      WHEN json_extract(payload,'$.until')<=?2 THEN excluded.payload
      ELSE json_set(payload,'$.count',json_extract(payload,'$.count')+1) END
    WHERE json_extract(payload,'$.until')<=?2 OR json_extract(payload,'$.count')<24
    RETURNING id`).bind(id,now).first()
  return !!hit
}
