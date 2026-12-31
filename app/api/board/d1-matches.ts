import type {MatchJob} from "../../domain/delivery.ts"
// The receipt keyspace is excluded from board reads and indexed by id.
// Store only an opaque post id and a short delivery deadline.
const prefix="receipt/match-"
export function enqueueMatches(db:D1Database,posts:{id:string}[],now:number,guard:string,token:string){
  return db.prepare(`INSERT INTO community_records(id,payload)
    SELECT 'receipt/match-'||value,json_object('until',?) FROM json_each(?) WHERE ${guard}`)
    .bind(now+300000,JSON.stringify(posts.map(p=>p.id)),token)
}

export async function pendingMatches(db:D1Database,posts:{id:string}[]|null,now:number){
  const filter=posts?"j.id IN (SELECT value FROM json_each(?))":"j.id GLOB 'receipt/match-*'"
  const query=db.prepare(`SELECT j.id,h.payload AS head,r.payload AS ride
    FROM community_records j JOIN community_records h ON h.id='head'
    LEFT JOIN community_records r ON r.id='rides/'||substr(j.id,${prefix.length+1})
    WHERE ${filter} AND json_extract(j.payload,'$.until')>?
    ORDER BY j.rowid LIMIT 8`)
  return (await query.bind(...(posts?[JSON.stringify(posts.map(p=>prefix+p.id))]:[]),now).all<MatchJob>()).results
}

// Optimistic fence on both the board snapshot and job. Two workers may
// calculate a match, but only one batch can claim it and queue the push.
export const currentJob=(param:string)=>`EXISTS(SELECT 1 FROM community_records j
  JOIN community_records h ON h.id='head'
  WHERE j.id=${param} AND h.payload=?${Number(param.slice(1))+1}
  AND json_extract(j.payload,'$.until')>ROUND((julianday('now')-2440587.5)*86400000))`

export function acknowledge(db:D1Database,job:MatchJob){
  return db.prepare(`DELETE FROM community_records WHERE id=?1 AND ${currentJob("?1")}`).bind(job.id,job.head)
}
