# Backend dependency map

| Entry | Direct dependencies | Contract tests |
| --- | --- | --- |
| worker/index.ts | Request lifetime, Vinext, scheduled maintenance | architecture.test.mjs, scheduled-drill.mjs |
| app/api/board/route.js | Hosted identity, mobile verification, session, roles, settlement, store | hosted-gate.test.mjs, settlement-d1.mjs |
| app/api/board/store.js | Input limit, protocol, matching, queries, execute | architecture.test.mjs, privacy-d1.mjs |
| matching.js | Scoped repository, quota, detours and injected provider | privacy-d1.mjs, matching-parity.test.mjs |
| queries.js | Read projections, alternatives and receipts | scoped.test.mjs, recovery-d1.mjs |
| execute.js | Private update, domain model, guarded repository and background delivery | retry.test.mjs, privacy-d1.mjs, contention.mjs |
| repository.js | Snapshot hydration, SQL, parallel reservations and command selection | d1.mjs, parallel.mjs, snapshot.mjs |
| maps/route.js | Shared session, independent quota, provider, position and pairing | maps.test.mjs, location-d1.mjs |
| telemetry.js | Fixed stage names consumed by scripts/metrics.mjs and dashboard.mjs | telemetry.test.mjs, architecture.test.mjs |

Board filenames are relative to app/api/board. The store exports legacy test and migration interfaces. Hosted routes must use serveBoard for projection. Matching and query code must never commit booking changes. Only the worker owns request lifetime extension.
