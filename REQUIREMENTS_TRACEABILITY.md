# Wayfolk acceptance matrix

Master Sprint 13 remains open. This checkpoint combines 13.3 service work and 13.4 product review. Local means a controlled test, partial means unfinished and open means the acceptance evidence is outstanding. A later milestone extends the baseline. It cannot excuse a failing current requirement. Keep IDs stable and record each new defect, test, revision and remaining blocker before closing a row.

## Current work and evidence

| ID | Requirement and acceptance test | Implementation and evidence | Status and remaining gate |
|---|---|---|---|
| 13-01 | A fresh visitor sees no fictional rides or sample destination. A verified member returns to the correct board. | app/page.jsx, app/Mobile.jsx, mobile browser scenario below | Local. Validate hosted identity and session changes. |
| 13-02 | SMS reaches the correct account. Wrong, stale, mismatched and repeated approvals fail. | app/api/mobile/service.js and twilio.js, tests/mobile.test.mjs, tests/mobile-d1.mjs | Partial. Require configured Twilio Verify delivery, resend and limits on a real handset. |
| 13-03 | Search, offer and request support current location, autocomplete, geocoding, draggable public pins, manual fallback and road ETA. | app/StreetMap.jsx, app/RideEditor.jsx, tests/maps.test.mjs | Partial. Check Geoapify, tiles, GPS denial and road accuracy outdoors. Pin labels still drive ride matching. |
| 13-04 | A Gopalan School to HSR Layout ride appears in its authorized community and eligible searches, including spelling variants. | app/feed.js, tests/discovery.test.mjs, tests/matching-parity.test.mjs | Open. Reproduce with distinct accounts and verify fuzzy matching, scope and empty results. |
| 13-05 | Five memberships produce only relevant alerts, without duplicates or private ride leaks. | tests/privacy-d1.mjs, tests/dispatch.test.mjs | Partial. Check per-community preferences, muted groups and notification delivery on devices. |
| 13-06 | Audit home, offer, request, trips, profile and directory for one-handed use, accessible labels, typography, gestures, focus, translations and uncluttered navigation. | app/page.jsx, app/ride-planner.css, app/RideEditor.jsx, tests/ride-planner.browser.mjs | Partial. Home, search and both review flows tested in Chromium. Profile, directory, trips, keyboard, translations and real devices remain open. |
| 13-07 | Every action handles waiting, empty, denied, disconnected and retry states. No fabricated production data, placeholder controls or duplicate writes. | tests/recovery-d1.mjs, tests/retry.test.mjs, tests/ride-planner.browser.mjs | Partial. Offline search, empty results and reconnect tested. Exercise offline restart, failed providers and account switching throughout the UI. |
| 13-08 | Two users request, match, book, approve, arrive, start, finish or cancel and see consistent status, seat count and history. | tests/d1.mjs, tests/contention.mjs, tests/driver-d1.mjs | Partial. Run full two-phone journey, including lost responses and interrupted updates. |
| 13-09 | Only authorized participants receive live positions. Withdraw consent, revoke access, expire fixes and verify deletion. | app/TripSharing.jsx, tests/location-d1.mjs | Partial. Foreground only. Verify hosted cleanup and two-device tracking. Background GPS needs explicit permission, stop controls and battery testing. |
| 13-10 | An operator can see real errors, latency and alerts without exposing personal data. | scripts/operations.mjs, tests/dashboard.test.mjs, tests/operations.test.mjs | Partial. Validate private hosted stream, alert delivery, retention and response ownership. |
| 13-11 | Verify release, source review, independent QA, readiness and rollback. | npm run verify, AGENTS.md, ENVIRONMENTS.md | Open until independent review and real-service gates pass. No hosted promotion included. |

### Sprint 13, batch 2 checkpoint

Based on dev b669dbe. Search now places community, ride type, stops, date and pickup time before submission. A blank form no longer reports zero matches. The map loads on demand to preserve location privacy. In both posting flows the meeting point precedes optional pin controls. A lost connection disables live search and final publication. Drafts remain in memory only.

Run npm run dev locally on 127.0.0.1 port 5173. With Playwright and Chromium available in the test environment, run node tests/ride-planner.browser.mjs in another terminal. CHROMIUM_PATH can select an existing executable. This separate check uses synthetic account and board responses. It stops before posting. Browser widths are 320, 375, 768 and 1280 pixels. Confirm real SMS, live addresses, tile and route responses, device GPS and two-party booking separately.

Next, test 13-04 and 13-05 with separate members. Keep the authorization boundary intact when adding fuzzy suggestions. Review record visibility and alert deduplication together. Continue 13-06 and 13-07 on remaining screens. No hosted rollout is included.

### Reproduce the mobile browser checks

At 375 by 812, use a clean tab and simulated account, board, tiles and map responses. Confirm the phone field appears before any sample board. Choose Explore sample rides. Clear the tab session and return as a verified member. Check that Destination is empty. Choose Gopalan School and HSR through lookup, open the map and preview the route. Move pickup to a new pin and name it Gate 3. Confirm the previous ETA disappears and there is no horizontal overflow. Respond to a board read with VERIFY_MOBILE and confirm sign-in recovery without demo content.

## Follow-up scope and acceptance

These items remain open. Each row identifies the milestone responsible for extending and rechecking the current work.

| ID | Deliverable | Required proof and dependency |
|---|---|---|
| 14-01 | Active routes, passive GPS drivers without destinations, accept or ignore, detours, overlap, pickup proximity, expanding radius and nearby buildings | Compare eligible riders, real availability and stale drivers after location consent. |
| 14-02 | Instant, scheduled and recurring car and bike pools, city and intercity journeys, saved places, recent trips | Test route, time, vehicle, price, seat and accessibility choices with no supply and concurrent bookings. |
| 14-03 | Arrival, pickup OTP distinct from login, live ETA, expiry, no-shows, recovery, notifications and background updates | Run locked-screen and reconnect trials after the two-device baseline. |
| 15-01 | Office, apartment, school and college governance, duplicates, verified membership, optional work sign-in, admin review and eligibility | Test impersonation, moderation, revocation, age controls and cross-group isolation. |
| 15-02 | Profiles, driver licence and vehicle review, ratings, fraud controls, masked contact, report and block | Verify access, document handling, escalation and abuse cases. |
| 15-03 | Trusted trip sharing, SOS, deviation alerts, consent, location privacy, retention and account deletion | Drill incidents and verify access expires. Resolve safety blockers before any real pilot. |
| 16-01 | Transparent cost sharing, fare breakdown, UPI, receipts, earnings, cancellations, refunds, disputes and reconciliation | Exercise payment sandbox, failures, duplicate callbacks and ledger totals after model review. |
| 16-02 | Support tickets, moderation tools, transaction monitoring and commercial model | Resolve a trip-specific case and reconcile driver and passenger records. |
| 16-03 | Transport, insurance, tax, permitted fees, eligibility, terms, consent and privacy | Obtain jurisdiction-specific review before paid use or a pilot. |
| 17-01 | Indexes, spatial queries, caching, queues, real-time scaling, low-end devices, battery and network use | Measure cold start, p95 search and API latency, throughput and contention under stated load. |
| 17-02 | Authorization, encryption, secrets, threat review, dependency scans, abuse controls and rate limits | Review access boundaries and resolve critical findings before release. |
| 17-03 | Isolated environments, CI/CD, infrastructure configuration, backups, disaster recovery, rollback and costs | Restore a backup and rehearse rollback in isolation. |
| 17-04 | Logs, metrics, traces, crash reports, SLAs, SLOs, on-call and incident runbooks | Test redaction, alert routing, availability and recovery against agreed targets. |
| 18-01 | Independent regression, security, device compatibility, poor connectivity and controlled beta | Record consent, pilot feedback, booking success, cancellations, device evidence and blocker resolution. |
| 18-02 | Store distribution, legal, support and operational readiness | Require release sign-off, promotion approval and rollback rehearsal. |
| 19-01 | Progressive launch, driver supply, demand, retention, referrals and partnerships | Monitor safety, support load, satisfaction and unit economics before geographic expansion. |
