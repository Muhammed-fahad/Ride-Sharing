# Engineering handover

## Phase 05 · Booking lifecycle · 1 January 2027

Started from the private Phase 04 checkpoint over GitHub dev eb3645c. Preserve both sets of changes. No promotion or new service. See PHASE05.md for evidence and open acceptance items. Real rides remain blocked.

New stored data is optional and lives on the private member profile. Up to 30 recent closure receipts contain a booking ID, schedule and outcome only. They are independent of normal notification dismissal. No migration or historical backfill. Before rollback, preserve the current records and review the older strict response schema for compatibility with closedBookings.

The local mobile-width check used a disposable React harness around RideDetails and the board client with two synthetic principals on local D1. The first successful join response was dropped. The client retried, the driver approved and arrived, the passenger verified pickup, a fresh passenger browser context recovered the active trip and both contexts displayed completion after refresh. A separate 375px component check verified offline cancellation lockout, cancellation after arrival, rejecting and accepting the finish prompt and selecting the completion report. This excludes the hosted login, background notifications and physical device lifecycle.

## Phase 04 · Private engineering checkpoint · 31 December 2026

Based on GitHub dev eb3645c. Keep Phase 04 open. See PHASE04.md and the acceptance matrix. No promotion or audience change. Keep live tracking and real rides on hold.

Local npm run verify passed across development, including D1, 12 and 36 account loads, build, restore, scheduled cleanup and browser grant enforcement. The original unit run covered 303 tests. After adding independent restoration and item classification, the final release scan, domain compilation and 304 unit tests passed. Re-ran the safety, reviewer and pilot D1 exercises. A separate 375px Chromium component harness exercised GPS denial, the dial link without a call, document inputs, mismatch confirmation, item selection and required resolution. No production credentials, external messages or real documents were used in these drills.

Review stored approvals created before this change. They retain the original single cutoff and lack the new plate hint. This is manual review, not registry validation. The suspension applies to board access. Check separately authorized services and review account deletion implications before use. An account hold is retained after profile deletion to prevent re-registration bypass. Approve retention and redress before collecting real information. Reviewers must use independent verification outside the case category before acting. No responder was contacted or assigned. The next gate is a private, staffed, independently witnessed exercise and remediation of all remaining matrix items.

### Verification record

Node 24.24.0 on Linux. All 300 unit checks passed. D1 ran migrations, malformed access and consent cases, concurrent booking, reviewer separation, account deletion and paired location revocation. The local 12 and 36 account loads preserved projection parity. The restore and scheduled cleanup drills ran locally. The built worker exercised a synthetic provider through the real mobile, board and maps routes. Missing and revoked cookies returned 403 on both protected routes. A valid browser returned 200. The upgraded runtime originally returned 503 during SMS dispatch until the redirect compatibility flag was enabled. Keep this regression in verification.

Chromium exercised rejected codes and recovery in English, Tamil and Kannada. A separate mobile-width component check exercised listing browsers, cancelling and confirming sign-out, then returning to verification. The full-tree npm audit returned zero findings. Repeat these checks against each release revision. Remote CI, hosted SMS, physical devices and external review require their own evidence.

## Phase 03 · Browser sessions and dependency update

Migration 0018 invalidates old grants and pending codes. It preserves phone tags from completed verifications with no outstanding challenge. A legacy pending row cannot prove its previous number. Review these cases before expanding enrollment. Preserve the phone-tag secret. Rotating it without a recovery plan can lock members out.

Verify with Node 24, npm ci, npm audit --audit=true --audit-level=high, npm run verify and node tests/browser-grants.mjs. The built worker needs fetch_redirect_error to fail closed on upstream redirects. The provider in the worker test is synthetic. Check the actual host accepts this runtime flag and forwards the secure cookie before relying on private Dev. Do not use a real phone number in fixtures.

After deployment, use two independent browsers under the same host identity. Confirm the second prompts for verification, both appear under Your profile → Signed-in browsers, then sign out everywhere. Check both require a new code on the next protected request and no previous alerts or paired location resume. Repeat with real phones in an approved private environment. Capture only status codes and redacted observations.

If the host cannot support the new gate, restrict access and roll forward with a compatible build. Keep the additive columns. Do not revert to an account-wide grant while sessions remain active. Never restore session, location or push data from backups. See the Phase 03 matrix for unresolved release conditions.

## Background maintenance · 31 December 2026

Keep tracking off. Verify unattended service executions separately from native ticks. Collect 24 hours of consecutive native completed timestamps with no unexplained gap of 150 seconds or longer. Require an automatic failure notification and recovery before reconsidering release. Repeat on Dev without injecting customer fixtures.

## Isolated hosted QA · 31 December 2026

The isolated hosted run completed all seven steps. Results persisted after redeployment. No automatic cleanup was observed on either site. Retain the independent heartbeat requirement. A larger hosted pilot needs separate scope and a reasonable workload budget.

## Recovery during scheduler outages · 31 December 2026

Observe consecutive increases in trip_cleanup.completed while no client is active before relying on unattended cleanup. Test matched rides in both posting orders with separately authorized, verified accounts and closed devices. Run the projected API burst against an isolated test database before any hosted performance claims. Keep the owner-only audience unchanged.

## Physical alert verification · 31 December 2026

A physical Android Chrome retest on the revised build confirmed receipt after closing. An earlier iPhone test also passed while closed. These are separate single-device checks of generic push delivery. They do not prove end-to-end matching or simultaneous delivery. Hosted cleanup still has no observed heartbeat. Tracking stays gated.

## Closed-app alert diagnostics · 31 December 2026

Retest after closing all older tabs so the revised service worker can activate. Check the notification shade after 30 seconds and reopen My rides for the service result. Only a received notification while closed qualifies as a pass.

## API response checks and delayed alert testing · 31 December 2026

Check the hosted cleanup heartbeat across multiple one-minute intervals without a foreground request. Keep tracking gated until independent ticks are observed. Run the delayed test on each physical platform separately. Record whether each alert arrived after closing. No new service, secrets or database migration required.

## Typed board operations and active alert recovery · 31 December 2026

Use Node 24 and run npm run verify and the three browser suites. Run WAYFOLK_SOAK_MINUTES=2 node tests/scale.mjs to reproduce the extended local load check. Verify the hosted cleanup heartbeat independently of active-session recovery. During an authorized pilot, test both posting orders with separate accounts and a closed app on each OS, including opt-out, duplicate suppression and expiry. Keep the current audience private until a separate pilot decision. Existing entry points and data formats support rollback to the preceding revision.

## Booking and match delivery refactor · 30 December 2026

Verify a missed callback by running tests/route-alerts-d1.mjs. The injected trigger intentionally emits one deferred job warning. Inspect only aggregate pending counts and delivery age. Verify scheduled recovery and browser push on authorized devices before relying on unattended delivery. Continue with smaller search and compose components, typed booking persistence and per-action request and response schemas. A rollback to the previous reader ignores match receipts until expiry. It cannot recover queued matches.

## Driver and passenger match alerts · 30 December 2026

To verify delivery on hardware, use two authorized accounts in a pilot community. Enable closed-app alerts and Route matches, post matching trips in each order, verify one generic device notice, then review without booking. Check quiet hours, category mute and membership removal. Keep Dev owner-only until separately authorized.

## Customer journey reliability · 30 December 2026

Verify two consecutive hosted cleanup ticks and expired fix removal before enabling tracking. Run the mobile pilot only with approved participants, including lock, background push, missed approval, reconnection and termination. Check translated emergency and connection copy with native speakers. Keep payment sandbox, Dev privacy and release gates unchanged.

## P2 customer experience · 30 December 2026

Check one-handed stop selection on physical phones with native keyboards, including long translated names. Verify real tiles and centring separately on devices. Review the new Tamil and Kannada labels with native speakers. Keep Dev owner-only.

## P1 customer usability · 30 December 2026

Check large text and platform picker behavior on physical Android and iOS devices. Review Tamil and Kannada with native speakers. Keep Dev owner-only. Test and production remain gated.

## P0 booking usability · 30 December 2026

Test short landscape and portrait with real mobile keyboards, text scaling and safe areas. Review Tamil and Kannada booking copy with native speakers. Keep private deployment and payment gates.

## Customer interface · 30 December 2026

Check large text, native date and time pickers, on-screen keyboards, notification permission states and sticky navigation on both phones. Keep the primary search above optional map and saved-route controls.

## Customer P2 · 30 December 2026

Verify dark mode, large type, vibration, downloads and translated support on both phones. Check favourite reversal with public pins and delete a saved route. Test native browser handoff with a configured build. Keep location heartbeat, payment and release gates. For feedback trend review use only grouped results with a sufficient sample, for example SELECT topic,COUNT(*),AVG(score) FROM app_feedback GROUP BY topic HAVING COUNT(*) >= 5. Counts reflect current responses, not a historical time series.

## Customer P1 · 30 December 2026

Keep migration 0016 on rollback. Verify cancellation and replacement consent with a real pilot, quiet hours across midnight on a subscribed phone, and offline recovery without replay. Validate large text, screen readers and Tamil and Kannada wording on real devices. Check support staffing before promising a response time. Road estimates need a live traffic source for real-time delays.

## Customer P0 · 30 December 2026

For device sign-off, test a notification on Android and an iPhone Home Screen installation, then close the app and confirm delivery and the My rides link. The active notification check can also see other recent Wayfolk alerts. On a staging relay verify bidirectional audio, mute, hang-up and phone lock. With independent cleanup ticks verified, check fresh, stale, revoked and stopped location updates using both native apps. Use simulated coordinates and inspect the emergency link without dialling. No emergency call is part of QA.

Keep live collections disabled. Require merchant onboarding, approved handling of driver payouts, reconciliation and refund operations before any live rollout. No environment promotion or invitations are implied.

## Search recovery and trip notices · 30 December 2026

Keep 0015 on rollback. Check saving in one group, refreshing, restoring and deleting. Check a return trip with pins. With physical phones, verify generic alerts open My rides after sign-in, permission revocation prevents delivery and active trip indicators clear on read. Maintain owner-only access and independent cleanup gating.

## Device alerts and voice · 30 December 2026

Keep migration 0014 during a code rollback. Store WAYFOLK_PUSH_JWK and WAYFOLK_PUSH_CONTACT outside source. Use a P-256 private JWK and an HTTPS contact URL or mailto URI. For voice, provision a reviewed coturn service with TLS, access limits, private network exclusions and a shared secret of at least 32 characters. Set WAYFOLK_TURN_URL (turns:hostname:port?transport=tcp) and WAYFOLK_TURN_SECRET only after review.

On Android Chrome and an iPhone Home Screen installation open My rides, enable alerts and send a test. Check the notification centre for a generic notice, then verify delivery of a real update with Wayfolk closed and disable alerts. With authorized separate accounts and a relay, open the same confirmed Trip chat, test answer, decline, microphone release, network loss and expiry. Keep GPS disabled until independent cleanup ticks are established. After that, check pairing, lock, freshness, stop and revocation on each native device. No production sign-off from simulations.

## Trip chat and route matching · 30 December 2026

Keep migration 0013 in place during rollback. Test Trip chat on both sides of a confirmed booking, then close the trip and verify access loss. Use synthetic participants until a separate device pilot is approved. Validate scheduled cleanup independently of requests.

## Route alerts and trip recovery

Keep the 0012 table during code rollback. Verify the in-app alert after leaving Explore. Real device notifications require configured push credentials and explicit subscription. Inspect independent scheduled cleanup before enabling location sharing. Do not treat the foreground expiry fallback as scheduler evidence.

## First visit and repeat journeys

Check the current workflow before private release. On devices, test switching languages before sign-in and searching back from a completed commute. Verify the time shown, keyboard position and compact layouts. No schema change.

## Customer experience · Search and pickup

Check the Dev workflow, then verify switching between communities, rescheduling after a missed time, and an early arrival followed by on-time boarding. A missed pickup closes the booking without assigning fault. The existing reporting path remains separate. This change adds no schema migration.

Start with PROJECT_STATE.md. Check the current Dev head, latest private site source and live version independently. Apply migration 0011 before the streaming Worker. Keep the additive index on application rollback. Preserve the existing Worker bindings and all notification receipts.

1. Verify the Dev workflow on the exact revision. Check Chromium booking, ride planning, mobile sign-in and WebKit sign-in results, dependency audit and native builds individually.
2. In an approved isolated environment verify Worker lifetime extension with delayed delivery, monitor timing for query, matching and command stages, and inspect heartbeat freshness. Do not include location, phone or notification endpoints in logs.
3. Before splitting dispatch, compare proposed candidates against the existing eligibility decisions. Require zero unauthorized results across the five-group fixture and zero duplicate reservations during cancel, retry and last-seat races. Test provider timeouts and loss of connectivity.
4. Keep device, privacy, payment, operational and scale gates open until their own evidence is captured. See ARCHITECTURE.md for release reversal and the migration sequence.

For the architecture continuation, keep migration 0010 in place when rolling back application code. The older Worker does not drain event_outbox, so monitor queue growth and restore a compatible consumer promptly. Verify the real scheduler separately. Neither a successful foreground drain nor a local drill proves that hosted cleanup runs. For cloud integration refer to cloud/google/README.md. No paid resources or public access are authorized.

Booking continuity release checks include switching from community A to B and back, reopening a pending response from Explore, simulating a failed refresh, retrying before approval and verifying the card disappears after completion. No new migration, provider or paid infrastructure is required. Verify the scheduled-only heartbeat separately. Do not change the audience or permit live tracking to compensate for missing scheduled execution.
