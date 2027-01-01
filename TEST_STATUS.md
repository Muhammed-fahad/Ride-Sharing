# Architecture verification · 29 December 2026

## Background maintenance · 31 December 2026

Private Dev v43 and isolated QA v3 deployed with owner-only access. The Dev service run at 08:29:22 UTC wrote row 2 with zero queued events, zero recorded attempts in the queue and zero due pushes. Anonymous POST returned 401 on both hosts. Native row 1 remained absent. An hourly private backup was enabled, with its first automatic run still to verify. The incident monitor checks native gaps separately from a backup older than 90 minutes. The build passed npm run verify on Node 24, including the 720-ride local workload, restore and built-worker drills. QA also passed the seven isolated scenarios and its maintenance drill. No app UI changed.

297 unit tests passed. The built Worker drill covered duplicate ticks, lease contention, stale heartbeat, isolated fallback and seven expiry classes. In private QA on 31 December, service requests completed at 08:25:14 and 08:26:18 UTC. Locations, calls, messages, drafts, watches, subscriptions and event rows each went from two to one with the valid row intact. One concurrent request was suppressed. A simulated 503 left a retry due at 08:26:15 UTC. After recovery, pending and retry were both zero. No physical notification or native tick was tested by these requests.

## Isolated hosted QA · 31 December 2026

Hosted QA passed seven fixture checks. All 52 search requests succeeded in 13 rounds over 137 seconds. Browser p95 was 4084 ms and matching worker wall-time p95 was 232 ms. These cover a small fixture dataset and include different parts of the request path. The slower browser measurement merits investigation using a representative client network.

## Recovery during scheduler outages · 31 December 2026

A three-minute local D1 run with 36 synthetic accounts, three groups and 720 seeded rides completed 792 activity checks and 792 scoped searches. All 12 concurrent posts persisted once and replay preserved the board. Concurrent test suites shared this machine. These results establish local correctness only.

## Physical alert verification · 31 December 2026

A physical Android Chrome retest on the revised build confirmed receipt after closing. An earlier iPhone test also passed while closed. These are separate single-device checks of generic push delivery. They do not prove end-to-end matching or simultaneous delivery. Hosted cleanup still has no observed heartbeat. Tracking stays gated.

## Closed-app alert diagnostics · 31 December 2026

D1 tests cover pending, accepted, rejected, missing and expired test outcomes, fresh attempts and opt-out. The worker test checks the replacement tag, repeat alert request and fixed generic body. Physical delivery must be checked separately.

## API response checks and delayed alert testing · 31 December 2026

Local Node 24 verification passed with 297 tests, D1 scenarios, scale checks, build, restore and two scheduled cleanup runs. Chromium passed ride planning, mobile verification and community booking. Tests cover nested field rejection, delayed send and opt-out before dispatch. The architecture suite also checks the eight-option search limit. Browser push uses a simulation.

## Typed board operations and active alert recovery · 31 December 2026

295 local unit tests passed, including malformed request rejection before storage, denied quota before matching, architecture boundaries and theme token resolution. Local verification passed strict type checks, D1 upgrade and rollback, contention, concurrent match recovery, pending device retry, load, build, isolated restore and scheduled cleanup drills. Chromium passed planning, mobile sign-in and community booking, including both posting orders, offline replay, pickup, withdrawal and completion. A first integration run identified a missing quota dependency. The corrected gateway and matching interface passed the rerun.

Two minutes of local D1 traffic with 36 synthetic accounts, three communities and 720 initial rides produced 540 successful searches and 540 successful activity reads. Search p95 was 174.93 ms and activity p95 was 95.29 ms. These are handler and response decoding measurements on a local fixture.

## Booking and match delivery refactor · 30 December 2026

292 unit tests passed locally. Domain tests exercise expired approval, overlapping and adjacent legs, withdrawal and HTTP version negotiation. Query plans verify indexed lookups of both immediate and recovery jobs. Local D1 fault injection interrupts acknowledgement, checks rollback of watch and device writes, then races two workers and observes one queued notification. Synthetic timing includes local database overhead and excludes real device transport.

## Driver and passenger match alerts · 30 December 2026

289 unit tests passed. route-alerts-d1 checks both posting orders, matching explicit watches, replay, coalescing, vehicle compatibility, reversal, membership removal, mute and payload-free pushes. ride-planner checks driver search watch creation and opening both notification types as read-only searches. Physical notification checks remain open.

## Customer journey reliability · 30 December 2026

289 unit tests passed. Synthetic two-user browser coverage includes identity-bound tab alerts after navigation, a reconnect read, suspended and failed approval checks, explicit retry, Profile dial link, absent voice and tracking capabilities, and recovery. Test notifications, location and calls use local fixtures.

## P2 customer experience · 30 December 2026

289 unit tests passed. Planner browser checks cover explicitly opening maps, returning focus, deferred tiles, stale card suppression during a delayed search and location failure. Community booking checks cover duration, editing without losing pickup, and a repeat search from Explore.

## P1 customer usability · 30 December 2026

289 unit tests passed including real stop name suggestions and the 24 character storage limit. Chromium checks exercise theme synchronization, keyboard focus, language switching, map failure recovery, the pending approval prompt and favourite route naming. Synthetic screenshots covered light and dark layouts from 320 to 1280 CSS pixels.

## P0 booking usability · 30 December 2026

P0 usability checks in ride-planner.browser cover 320×568, 360×640, 375×667, 844×390 and 390×844 in English, Tamil and Kannada. Synthetic Chromium at 320×568 places the search button bottom at 453 CSS pixels and the navigation top at 497. Journey tests cover translated pickup roles, signal wording and placeholders.

## Customer interface · 30 December 2026

UI regression coverage includes both themes, contrast of trip alert copy and route controls, checkbox dimensions, text inset and primary button visibility. Inspected synthetic layouts from 320 to 1280 CSS pixels. At 390 pixels wide the search button ends at 604 pixels instead of 852.

## Customer P2 · 30 December 2026

P2 verification adds distinct-date recurrence, group isolation, role-separated expense totals, private favourite CRUD, rounded pins, feedback replacement and deletion, plus restore sanitization. Browser coverage includes theme switching and favourite reload and search. CI builds unsigned native companions. Physical checks remain separate.

## Customer P1 · 30 December 2026

Node 24 unit and D1 checks include the routing model and quiet-hour boundaries with invalid and cross-account preferences. The Dev browser scenario exercises automatic alternatives, pricing, subscription preferences, authorized reload and case search. Refer to the matching workflow for the final result.

## Customer P0 · 30 December 2026

route-alerts-d1 exercises pickup offsets, route redaction, reverse direction and a wrong time. settlement-d1 simulates lost provider responses on create and refund. location-d1 checks native device freshness and expiry. The browser scenario exercises emergency details with board failure, muting, local notification checks and a lost checkout response. See the corresponding Dev workflow for results.

## Search recovery and trip notices · 30 December 2026

The location D1 fixture covers draft isolation, invalid pins, deletion, expiry, private peeks, opt-in push recipient selection and duplicate suppression. The browser flow exercises saved stops after reload and collapsed chat alerts. The worker test checks the My rides destination. Device results must be recorded separately.

## Device alerts and voice · 30 December 2026

privacy-d1 checks Web Push device ownership, expiry, empty payloads and concurrent test requests. location-d1 covers interrupted pairing, relay credentials, caller exclusion, outsiders, expiry and call termination. The booking browser scenario uses synthetic media and push. Refer to the matching Dev workflow for browser and native build results.

## Trip chat and route matching · 30 December 2026

Node 24 passed 286 unit checks, D1, load, build, restore and cleanup drills. Synthetic D1 coverage includes sender replay, rate limits, outsider and blocked access, expiry and 24 eligible watches plus two exclusions. See Dev CI for browser validation. Local Chromium launcher lacks its executable.

## Route alerts and trip recovery

Node 24 passed 286 unit checks, D1 and recovery drills. route-alerts-d1.mjs covers a simulated push subscriber and an account without notifications, isolation, replay suppression, expiry and membership loss. The browser tests exercise the direct map shortcut, alert controls, driver options, replacement search and quick reply. Refer to the matching Dev workflow for the final result.

## First visit and repeat journeys

Node 24 passed 286 unit tests. Browser checks on the Dev revision cover the translated first-visit guide, invalid and formatted pasted codes, saved destinations, empty results and a return search after completing a trip. Use the workflow status for final evidence.

## Customer experience · Search and pickup

Node 24 passed 286 unit tests, including early arrival in both ride directions, attempt limits, renewal, and missed pickups after an arrival marker. Dev browser checks exercise scoped destination recovery, departure choice, approval timing and pickup assistance. Consult the corresponding workflow for browser results.

## Booking stream checkpoint

Node 24 ran 283 unit tests successfully. Targeted stream checks cover loss of membership or verification, completion, cancellation and the 13-pulse bound. Local D1 checks cover the device expiry response and conflicting payment captures. The scheduled drill simulates a stopped scheduler and concurrent fallback requests. Check the GitHub run for browser, native build and final revision results. No physical locked-screen or live payment verification is claimed.

Node 24, synthetic accounts and local Miniflare D1. No live personal records, SMS, charges or remote location collection.

- 273 unit tests passed. The new cases cover independent background contexts, one-time fallback delivery, multibyte and oversized streams, source boundaries, session continuity and correlated spans.
- D1 checks passed for migration and rollback, community isolation, signed empty push, delayed delivery, stale lease invalidation, conflict handling, concurrent joins and approval, recovery, revocation, location expiry and simulated settlements.
- Load scenarios preserved expected visible results and final booking counts. Build and isolated restore passed.
- Local preview failed to start within the managed preview deadline twice. Check the remote workflow for browser and native verification. Local scheduled invocation and actual hosted scheduling are separate checks.

## Local D1 measurements

| Workload | Accounts | Starting rides | Attempts | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Burst read | 12 | 120 | 48 | 932 |
| Burst write | 12 | 120 | 24 | 1717 |
| Replay | 12 | 120 | 24 | 4216 |
| Search | 36 | 720 | 100 | 415 |
| Alert read | 36 | 720 | 100 | 304 |
| Burst read | 36 | 720 | 12 | 2525 |
| Burst write | 36 | 720 | 12 | 6494 |
| Replay | 36 | 720 | 12 | 3379 |

All listed attempts completed without conflicts. The larger scenario used 36 fixtures and a single mixed burst of 12 reads and 12 writes. The p95 of 12 samples is the maximum. Results include emulator and response decoding overhead. They establish neither a production SLO nor a before-and-after speedup. Profile full-board hydration, write contention and response projections before expanding traffic. Repeat on comparable hardware with multiple sustained windows.

## Architecture continuation · local results

278 application unit tests and four cloud contract tests passed. Database suites exercised rollback, simultaneous driver responses, account-bound retry, pickup expiry, access revocation and simulated settlement transitions. The 36-account, 720-ride local workload produced 150 ms search p95, 84 ms alert p95, 1562 ms burst read p95, 4177 ms burst write p95 and 1527 ms post replay p95. The mixed burst contained 12 reads and 12 writes. All completed. The write result remains above the proposed two-second target. Emulator timing varies substantially between runs.

The standalone regional experiment used node tests/regional-load.mjs. Of 10,000 synthetic requests in one group, the regional query returned 81 records and kept all 69 exact matches inside five kilometres. The upper middle time of ten SQLite and distance-check passes was 244.56 ms for the baseline and 40.90 ms for the indexed path. The experiment excludes transport, real GPS, scheduling, provider availability and physical-device latency.

The Google provider downloaded successfully. Local Terraform formatting passed. The sandbox denied provider startup on a Unix socket, so verify the Dev workflow for provider validation and mock plans. No live cloud project has been configured.

The two-account browser fixture now invokes the real trip-watch handler with a shortened timer. Browser integration caught a D1 compound-select limit that plain SQLite did not enforce. The corrected query uses an indexed subquery and retained all 69 results from 81 candidates. Repeating the regional experiment after this change measured 107.96 ms baseline and 13.31 ms regional upper medians. The privacy D1 suite now sends a nearby request as an outsider as well.

## Explore shortcut and interrupted approvals

Local npm run verify passed with 281 unit tests, the D1 and load suites, framework build and recovery drills. Focused tests checked community and participant filtering, trip priority, multilingual labels and exclusion of private details. Two concurrent foreground expiry checks claimed one sweep, preserved a live fix and trust record and left the stale heartbeat unchanged. An early repeat could not claim another sweep. The managed preview timed out during startup. Use the exact Dev workflow revision for browser assertions, Terraform checks and simulator builds. Real device checks and a hosted scheduler heartbeat remain separate.
