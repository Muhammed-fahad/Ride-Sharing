# Wayfolk acceptance matrix

## Phase 05 · Booking lifecycle · 1 January 2027

**Open for independent hosted and device verification.** See PHASE05.md for the local redacted state and notice counts. Phase 04 remains a release dependency.

| ID | Change and evidence | Remaining verification |
| --- | --- | --- |
| 05A | booking-orders.mjs exercises six journey shapes in both posting orders. lifecycle-d1.mjs rejects wrong vehicle, community, time and direction. Existing segment and routing checks cover capacity and detour limits. | Compare hosted board, search, real route result and alert delivery for each shape. |
| 05B | lifecycle-d1.mjs races approvals, checks duplicate responses, stale callbacks, expiry and overlap. parallel, recovery, upgrade and contention D1 tests cover competing writes, retries and rollback. | Hosted independent sessions, out-of-order delivery and real carrier failure. |
| 05C | Driver cancellation after arrival, missed pickup by either party, explicit replacement, wrong code, incorrect completion review, private resolution, one rating and closure history after dismissal in lifecycle-d1.mjs. Existing safety tests cover mismatches. | Staffed, witnessed resolution and appeal, policy for correcting disputed trip records and real notification receipts. |
| 05D | Local database reboot with an active booking. Two browser contexts, lost response and new passenger context. Mobile D1 checks expiry and revocation. | Physical phone changes, app kill, offline recovery in background, delayed reconciliation and escalation drills. |

## Phase 04 · Passenger and driver safety · 31 December 2026

**Open, blocks real rides.** GitHub dev baseline eb3645c. Evidence below is local with synthetic accounts on Node 24.24.0. See PHASE04.md for the no-call rehearsal.

| Control | Implementation and local evidence | Still required before sign-off |
| --- | --- | --- |
| Driver identity | In-person adult ID and name attestation, independent role, no document images. sprint15 and privacy-d1 | Witnessed document and forgery exercises, approved verification process |
| Driving licence | Class attestation, future calendar date and expiry checks in trust.ts | Confirm authenticity and class with authorized process |
| Vehicle registration | Authorization and registration date, private plate suffix on confirmed active bookings. safety-d1 | Validate actual vehicle, handle changed vehicles and legacy reviews lacking suffix |
| Insurance | Earliest of four IST cutoffs, server checks through trip end and again at pickup. sprint15 | Confirm scope and validity with insurer, operational renewal process |
| Pickup | Existing bounded driver code, passenger confirmation and version check. pilot and progress tests | Paired physical misuse and recovery drill |
| Wrong driver or vehicle | Mismatch closes an unstarted booking and removes code and share. sprint15 and mobile component check | Witness each mismatch and safe alternative pickup |
| Emergency | Existing tel link, accuracy, offline guidance. Chromium inspected URI and denied location fallback | Physical dialler handoff and offline recovery, no call |
| Trusted contact | One-use private status grants, cancellation and block. privacy-d1 and sprint15 | Paired device revocation including cached display |
| Route deviation | Existing local off-route and recovery detection, manual report. sprint15 | Field accuracy and offline behavior. Keep live tracking gated |
| Harassment | Concurrent categories, excludes peer and reporter from review. incidents and sprint15 | Confidential evidence, welfare follow-up and staffed channel |
| Fraud suspension | Assigned reviewer closes bookings, revokes driving, restricts board and hands off. Independent restoration does not revive rides. safety-d1 | Staff investigation, account-holder appeal, retention approval, cross-service enforcement and active-trip welfare drill |
| Lost belongings | Post-trip category with item type only. sprint15 and Chromium | Private ownership proof and supervised return exercise |
| Support escalation | Manual handoff, timestamped events and one reporter appeal. reviewers and assignment | Staffed hours, measured acknowledgement, backup delivery, non-ride support and follow-up |
| Investigation and resolution | Stored reviewer events, mandatory controlled outcome, private projection. pilot, safety-d1 and incidents | Witnessed investigation, evidence custody, audit access policy and independent sign-off |


## Phase 03 · Security and privacy · 31 December 2026

**Open.** Baseline dev 040e8286. This section applies to the commit introducing migration 0018. Keep Dev owner-only and tracking gated. Local tests use synthetic accounts and a simulated SMS provider. No independent security sign-off has been issued.

| Requirement | Acceptance and implementation | Evidence and remaining work |
|---|---|---|
| 03.01 OTP | Server enforces one-minute cooldown, five sends per account per fixed hour, five attempts per challenge, five-minute expiry and single consumption. Bound the request body before parsing. | mobile.test, mobile-d1 and browser-grants. Verify real delivery, resend and provider fraud/spending controls in hosted Dev. Per-account limits alone do not bound aggregate SMS spending. |
| 03.02 Recovery | Return with the same host identity and linked number. Reject a replacement number for an existing binding. | mobile-d1. Number loss, number reassignment, host recovery and key rotation need a separately verified process. No manual override. |
| 03.03 Lost phone | Sign out everywhere revokes browser grants and pending codes, removes push and route subscriptions, location sessions and call signaling. | mobile-d1. Verify across two physical devices. Secure the SIM and host account separately. Existing screens and established peer connections cannot be remotely erased. |
| 03.04 Sessions | Secure HttpOnly SameSite=Strict host cookie. Compare only digests in D1. Each grant expires after 24 hours. Reject missing, mismatched, expired or revoked grants. | mobile.test, browser-grants, hosted-gate. Check cookie forwarding, old-tab behavior and reauthentication on the deployed host. |
| 03.05 Devices | Profile lists expiry and current browser for at most five active grants. Evict oldest on sixth. | mobile.test and mobile-d1. Sessions represent browsers rather than hardware. Individual remote eviction and per-device push control need separate mapping. |
| 03.06 Fake communities | Pending proposals, normalized duplicate and alias checks, admin-only publication. | test-communities. Review actual organization evidence and dispute handling before public enrollment. |
| 03.07 Isolation | Deny access across groups and after membership revocation. | privacy-d1, pilot, hosted-qa/local, parallel. Local five-group fixture and outsider exclusion passed. Repeat with hosted identities before expanding access. |
| 03.08 Administration | Reject client privilege claims, separate reviewers from managers and enforce revocation. | test-communities, reviewers, wayfolk.test. Verify live assignments, privileged action logging, rotation and replacement of the fixed administrator email digest. |
| 03.09 Sensitive data | Reject extra response fields. Exclude phone, OTP and raw session tokens from persisted verification state. | mobile.test, mobile-d1, platform and telemetry. Check hosted log and provider retention separately. |
| 03.10 Location | Confirm participants, memberships and time windows before access. Remove paired locations on revocation. | location-d1 and mobile-d1. Keep live tracking off pending unattended cleanup evidence and physical-device checks. |
| 03.11 Erasure | Remove membership, profile, verification, pushes and related active records in guarded writes. | privacy-d1, trust and restore drill. Prove provider erasure, retention exceptions and deletion after backup restoration before claiming full erasure. |
| 03.12 Dependencies | Require no high or critical findings including build dependencies. | Root npm audit with dev dependencies found zero after upgrade. Repeat on the release revision and assess native and cloud components separately. |
| 03.13 Independent assessment | A separate qualified reviewer must assess access boundaries, recovery, isolation, deletion and service configuration and retest remediations. | Pending. Record reviewer, scope, revision, severity, disposition and retest evidence. Automated tests do not close this item. |

## Background maintenance · 31 December 2026

01A–B · Native trigger declared, no row 1 observed. Host resolution open. Worker service fallback uses row 2. 01C · Seven synthetic pairs passed on hosted QA via direct service request. Unattended proof open. 01D · Local lease interruption, duplicate, quiet hours and provider tests plus hosted duplicate and simulated provider recovery. Automatic alert, uninterrupted 24-hour run and Dev confirmation remain open. See TEST_STATUS.md and OPERATIONS.md.

## Isolated hosted QA · 31 December 2026

Private hosted QA checked driver and passenger matches in both orders with one simulated alert per match, cross-community exclusion, four parallel posts with idempotent replay, and a contested seat. See tests/hosted-qa for the reproducible suite. Automatic cleanup remains unverified and independent of these checks.

## Recovery during scheduler outages · 31 December 2026

tests/route-alerts-d1.mjs covers driver-first and passenger-first posts through the actual worker notification handler with simulated providers. It also covers revoked consent, stale job recovery, competing drains, a 16-device queue, a temporary outage and provider backoff. tests/scheduled-drill.mjs checks that foreground recovery expires stale pushes and match receipts without advancing the independent clock. tests/scale.mjs supports customer-facing burst and sustained load modes.

## Physical alert verification · 31 December 2026

A physical Android Chrome retest on the revised build confirmed receipt after closing. An earlier iPhone test also passed while closed. These are separate single-device checks of generic push delivery. They do not prove end-to-end matching or simultaneous delivery. Hosted cleanup still has no observed heartbeat. Tracking stays gated.

## Closed-app alert diagnostics · 31 December 2026

Closed-app delivery diagnostics are covered by tests/privacy-d1.mjs and tests/push.test.mjs. Device confirmation remains required after changes to notification behavior.

## API response checks and delayed alert testing · 31 December 2026

Strict domain and provider checks run through tsconfig.domain.json. tests/architecture.test.mjs covers malformed responses and nested disclosure. tests/privacy-d1.mjs checks delayed test dispatch and cancellation. tests/community-booking.browser.mjs checks the test controls. tests/scheduled-drill.mjs verifies local cleanup only. Hosted timing and physical notification receipt remain separate checks.

## Typed board operations and active alert recovery · 31 December 2026

| Area | Evidence | Scope |
| --- | --- | --- |
| Typed booking and persistence | Strict domain configuration, booking and D1 suites | Command, query, match, seat and progress paths. Legacy feature modules remain |
| Request and response validation | 42 board operations and four read envelopes, architecture tests | Optional and nested details still checked by features |
| Discovery and composition | Five components, two state hooks and three browser suites | Page coordination retained |
| Design system | Shared sizing and light and dark palette, token tests, planner widths and contrast | Existing visual treatments preserved |
| Active retry | D1 rollback, two workers, pending push retry and consent | Unattended host and device receipt require evidence |
| Reliability | Two-minute local workload with 1,080 successful measured reads | Hosted pilot still open |

## Booking and match delivery refactor · 30 December 2026

| Low-level design area | Change and evidence | Remaining work |
| --- | --- | --- |
| UI isolation and design tokens | Four page extractions and shared sizing and selection tokens. Ride planner browser coverage | Split search and compose state, extend token coverage |
| Lifecycle and concurrency | Typed hold, confirm, release and centralized occupancy. Architecture, segment and D1 conflict suites | Migrate remaining progress and cancellation policies |
| Reliable alerts | Guarded post job and atomic watch, push and acknowledgement. D1 rollback and worker race | Hosted heartbeat and two-device proof |
| Matching and data access | Road, nearby and scheduled dispatch. Existing primary key verified by query plans | Measure backlog and contention before adding storage |
| Contracts | Strict TypeScript check for new domain files, delivery interfaces and v1 negotiation | Expand typed adapters and per-operation schemas |
| Reliability | Architecture guard, local load test and fault injection | Measure hosted targets and exercise recovery under sustained traffic |

## Driver and passenger match alerts · 30 December 2026

| Journey | Behavior | Checks |
| --- | --- | --- |
| Passenger posts after driver | Compatible open offer receives a request alert | route-alerts-d1 and ride-planner |
| Driver posts after passenger | Compatible request receives an offer alert | route-alerts-d1 and ride-planner |
| Search without posting | One optional direction-specific alert, replace or stop | route-alerts-d1 and ride-planner |
| Privacy and consent | Same community, generic push, category mute and quiet hours | Local D1 and push tests. Physical delivery pending |

## Customer journey reliability · 30 December 2026

| Customer risk | Safeguard | Evidence and remaining checks |
| --- | --- | --- |
| Stale approval or boarding | Lock on interruption and recheck on return | community-booking browser simulates suspension, 503 and retry |
| Lost alerts | Opt-in follows the tab across screens and checks on reconnect | Synthetic hidden notification has generic text. Physical closed-app delivery pending |
| No live GPS or call | Pickup update and trip chat links, call fallback | Simulated outage and recheck. Scheduled cleanup and live relay still required |
| Emergency without booking | Profile dial link and optional local coordinates | Browser checks the link without placing a call. No monitored dispatch |
| Money or duplicate booking | Preserve sandbox and check existing booking receipts | Synthetic lost response and single pending booking. No live settlement |

## P2 customer experience · 30 December 2026

| P2 opportunity | Customer change | Evidence |
| --- | --- | --- |
| Map-first booking | Map above search after explicit tap, optional manual entry | ride-planner browser |
| Type, icon size and spacing | Shared control sizes, card padding and type scale | Light and dark responsive review |
| Ride comparison | Consistent price, duration, stop times and trust footer | community-booking browser |
| Transitions | Short reveal with reduced motion and data saver handling | theme.css and browser review |
| Loading placeholders | Decorative placeholders with one status message and no stale cards | Delayed request in ride-planner |
| Personal home | Last completed trip in selected community, subject to preference | community-booking browser |
| One-handed use | Review stops and Edit search after content, both return focus to search | Both browsers, physical checks pending |

## P1 customer usability · 30 December 2026

| P1 issue | Change | Verification |
| --- | --- | --- |
| 1–2 Theme and language | Shared theme picker and language in Profile | ride-planner browser |
| 3–4 Scroll and duplicate map actions | Adjacent shortcuts and a single map entry with explicit tile loading | ride-planner browser, responsive review |
| 5–6 Explanations and button hierarchy | Expandable matching help and quieter secondary controls | Contrast checks and visual review |
| 7 Profile organization | Account, preferences and links to notifications and safety | ride-planner focus checks |
| 8 Empty screen | Compact My rides with Explore action, suppressed on errors or offline in live mode | ride-planner browser and visual review |
| 9 Approval clarity | Timer, deadline and role-specific guidance before trip details | community-booking browser |
| 10 Favourite names | Both actual stops with an optional custom label | journey unit tests and community-booking browser |

## P0 booking usability · 30 December 2026

| Customer issue | Change | Verification |
| --- | --- | --- |
| Search covered by navigation | Compact and landscape layouts with an unobstructed search action | ride-planner.browser checks geometry and hit testing |
| Too many choices | Time shortcuts, saved stops, drafts and repeats below the form | ride-planner and community-booking browsers |
| No matches | One primary next step with automatic alternate rides and expandable time and alert options | Both browser journeys, including filters and spelling recovery |
| Pickup confusion | Driver shows a code in person. Passenger enters it after boarding. Sign-in codes stay private | journey.test and community-booking browser |
| Booking language | Tamil and Kannada search, cost, approval, pickup and cancellation text | journey.test, mobile and ride-planner browser. Physical and linguistic review still needed |

## Customer interface · 30 December 2026

| Customer UI | Implementation | Evidence |
| --- | --- | --- |
| Route field spacing and discoverability | Unified stop surfaces, earlier primary action, separate map and saved controls | ride-planner.browser and synthetic mobile layouts |
| Notification readability | Paired surfaces and text, compact native checkboxes, separated alert controls | community-booking.browser and visual-checks |
| Shared navigation and forms | Component color roles across both themes | Chromium review of Directory, Drive and Profile. Physical sign-off outstanding |

## Customer P2 · 30 December 2026

| P2 | Change and coverage | Remaining validation |
| --- | --- | --- |
| 23–25 Personalisation and commute | Passenger history, opt-out, forward and return searches, repeated travel days. journey.test and community-booking browser | Pilot usefulness of time suggestions |
| 26–28 Guidance and interaction | Role guides, reduced-motion-aware transitions, optional supported search vibration | Physical device UX and haptics |
| 29–30 Appearance and favourites | System, dark and light settings. Private saved routes. ride-planner browser and location-d1 | Manual visual review on phones |
| 31 Costs and receipts | Trip and monthly downloads by role with separate budgets and shares. journey.test | Live receipts depend on payment processing |
| 32 Trust | Explain existing document review and minimum rating sample | No inferred on-time guarantee. Reliability metrics require evidence |
| 33 Languages | Tamil and Kannada preferences, guidance and report controls. journey.test | Remaining English surfaces and native speaker review |
| 34 Resource use | Optional slower idle refresh and reduced decoration, unchanged active polling | Measure battery and network usage on phones |
| 35 Feedback | One editable topic and score per verified account. location-d1 | Pilot samples and trend evaluation |
| 36 Native | My rides links and stop haptics in companions, Android night theme. Native CI | Full native booking clients, signing, distribution and device testing |

## Customer P1 · 30 December 2026

| P1 | Change and coverage | Remaining validation |
| --- | --- | --- |
| 09–11 Booking and search | Direct result stage followed by automatic alternatives on empty searches. Slow-search feedback. community-booking browser | Measure real search latency and local supply |
| 12–13 Pending and cancellation | Countdown warning and per-ride opt-in replacement lookup. No automatic booking | Pilot remote cancellation |
| 14 Pickup | Entrance question alongside meeting point, existing directions and signals | On-site landmark accuracy |
| 15 ETA | Estimated traffic model and in-view warning at five minutes late. maps.test | Live traffic and device validation |
| 16 Pricing | Total arithmetic, zero platform and cancellation fees before confirmation. community-booking browser | Live collections disabled |
| 17–18 Recovery | Failed search retry on reconnect and tab-only booking reference checked on reload | Physical interruption checks |
| 19 Notifications | Per-subscription categories and quiet hours. privacy-d1 and community-booking browser | Device delivery |
| 20–21 Language and access | Expanded Tamil and Kannada, focus support, forced colors, touch targets, reduced motion | Full screen coverage, native review, assistive devices |
| 22 Support | Filter authorized complaints, track status and find trip help. community-booking browser | Operational staffing |

## Customer P0 · 30 December 2026

| P0 | Implementation and evidence | Still required |
| --- | --- | --- |
| 1 Background GPS | Device status rechecks authorized segment and reports first fix. location-d1 | Independent hosted cleanup and locked phone validation |
| 2 Number privacy | Relay-only voice, mute and microphone release. community-booking browser | TURN service and real audio |
| 3 Notifications | Expiry and active notification inspection. push.test and synthetic browser | Real closed-app delivery on both platforms |
| 4 Payments | Dev-only checkout with existing reference recovery. settlement-d1 | Approved merchant integration and payout operations |
| 5 Refunds | Verify refund acknowledgement, recover without repeating debit or refund. settlement-d1 | Provider and settlement reconciliation sign-off |
| 6 Two parties | Two isolated browser contexts on disposable D1 | Authorized separate physical participants |
| 7 Driver availability | Alerts now include scheduled intermediate stops. route-alerts-d1 | Measure real driver coverage and acceptance |
| 8 Emergency help | Local on-demand location, planned trip details and dialler link during board outage. community-booking browser | Physical workflow and support drill without calling emergency services |

## Search recovery and trip notices · 30 December 2026

| Customer issue | Change | Evidence |
| --- | --- | --- |
| Lost search | Save and restore one private draft including rounded stops | location-d1, community-booking browser |
| Re-entering map pins | Repeat and return preserve ordered endpoints | community-booking browser |
| Missed pickup conversation | Closed chat indicator, My rides badge and generic opt-in push | location-d1, push.test, community-booking browser. Physical push pending |
| Language gaps | Tamil and Kannada labels for drafts, chat and voice | journey.test. Native speaker review pending |

## Device alerts and voice · 30 December 2026

| Requirement | Implementation | Evidence and remaining check |
| --- | --- | --- |
| Closed-app alerts | Authenticated device test and opt-in subscription | privacy-d1, community-booking browser, real delivery pending |
| Number privacy | Foreground audio call with relay-only ICE | location-d1, synthetic browser media, actual TURN and audio pending |
| Locked-screen tracking | Fail closed on missing cleanup and invalidate interrupted pairing | location-d1, scheduled-drill, hosted ticks and devices pending |
| Physical verification | Android and iPhone steps in SPRINT_HANDOVER | Requires physical devices |

## Trip chat and route matching · 30 December 2026

| Request | Implementation | Evidence or remaining gate |
| --- | --- | --- |
| Private messages | Confirmed segment chat with expiry and retry protection | location-d1.mjs, community-booking.browser.mjs, scheduled-drill.mjs, restore-drill.mjs |
| Remove ten-person cutoff | Set-based route matching with a fresh visibility check on read | route-alerts-d1.mjs, physical push delivery checks pending |
| Mask phone numbers | Personal numbers remain hidden | Voice relay unavailable |

## Route alerts and trip recovery

| Request | Implementation | Evidence or remaining gate |
| --- | --- | --- |
| Map | Direct entry and first missing stop selection | ride-planner.browser.mjs |
| Availability after leaving Explore | Persistent route watch and optional payload-free push | route-alerts-d1.mjs, physical device delivery pending |
| Driver workflow | Reverse stops and select destination-free mode without going online | ride-planner.browser.mjs |
| Pickup coordination | One-tap status and acknowledgement | community-booking.browser.mjs |
| Cancellation | Preview another eligible ride in My rides, then run a fresh search | community-booking.browser.mjs |
| Tracking | Respect the server deadline for a driver update | Live scheduler and physical devices outstanding |

## First visit and repeat journeys

| Need | Implementation | Browser coverage |
| --- | --- | --- |
| Understand the service before sign-in | Optional localized guide without sending an SMS | mobile.browser.mjs |
| Paste a formatted verification code | Validate all six digits after removing spaces or hyphens | mobile.browser.mjs |
| Fewer repeated inputs | Saved destinations and same-community return search | ride-planner.browser.mjs and community-booking.browser.mjs |
| Understand an empty search | Route, group, time window and next action above alternative times | ride-planner.browser.mjs and community-booking.browser.mjs |

## Customer experience · Search and pickup

| Customer issue | Change | Evidence |
| --- | --- | --- |
| Search lost on community switch | Restore the group's own stops, selected public pins, filters and schedule in memory | community-booking.browser.mjs checks destination isolation |
| Departure silently moved | Ask for a new time before opening the editor | ride-planner.browser.mjs |
| Uncertainty during approval | Countdown to the actual deadline and role-specific prompt | community-booking.browser.mjs |
| Early or missed pickup | Preserve early codes at departure and permit either person to close a failed meetup after the applicable wait | sprint14.test.mjs and journey.test.mjs |
| Cannot locate the other member | Meeting point reminder, quick message and additional presets | community-booking.browser.mjs checks visibility |
| Overconfident travel times | Label estimates in results and details and distinguish default, entered and road times in the editor | Visual review on phones pending |

## Current priority review

| Priority | Change and evidence | Remaining gate |
| --- | --- | --- |
| Explore | Localized stop fields, three IST departure shortcuts, distinct map control. ride-planner.browser.mjs | Physical usability review across languages and full product design review |
| Expiry | Initial board access and map fallback share a lease. scheduled-drill.mjs | Independent hosted ticks and idle expiry proof |
| Native | Both drivers see the expiry of the acknowledged sample. location-d1.mjs | Full native booking flows, signing and device trials |
| Updates and scale | Bounded authenticated stream and active-trip index. platform.test.mjs | Hosted timing, sustained load, shared cache or fan-out service if needed |
| Settlement and safety | Ambiguous captures halt credit, returned checkouts refresh, access changes end watches. settlement-d1.mjs and platform.test.mjs | Provider onboarding, operational incident response and end-to-end review |
| Verification | Browser automation and native build jobs on Dev | Two consenting roles, real phones, loss of signal and screen lock |

Master Sprint 13 remains open. This checkpoint combines 13.3 service work and 13.4 product review. Local means a controlled test, partial means unfinished and open means the acceptance evidence is outstanding. A later milestone extends the baseline. It cannot excuse a failing current requirement. Keep IDs stable and record each new defect, test, revision and remaining blocker before closing a row.

## Current work and evidence

| ID | Requirement and acceptance test | Implementation and evidence | Status and remaining gate |
|---|---|---|---|
| 13-01 | A fresh visitor sees no fictional rides or sample destination. A verified member returns to the correct board. | app/page.jsx, app/Mobile.jsx, mobile browser scenario below | Hosted OTP followed by authenticated board access confirmed. Recheck account changes on phones. |
| 13-02 | SMS reaches the correct account. Wrong, stale, mismatched and repeated approvals fail. | app/api/mobile/service.js and twilio.js, tests/mobile.test.mjs, tests/mobile-d1.mjs | The owner confirmed live Twilio delivery and verification on 27 December. Resend and limits still need handset trials. |
| 13-03 | Search, offer and request support current location, autocomplete, geocoding, draggable public pins, manual fallback and road ETA. | app/StreetMap.jsx, app/RideEditor.jsx, tests/maps.test.mjs | Partial. Private Dev v6 returned live addresses, street tiles and a driving estimate from Gopalan International School to HSR Layout Sector 2. Chromium passed simulated GPS centring, rejected invalid fixes, and closed a route preview without errors. Owner confirmed physical phone centring with selected stops preserved on private Dev v7. Field accuracy during travel still needs measurement. Pin labels still drive ride matching. |
| 13-04 | A Gopalan School to HSR Layout ride appears in its authorized community and eligible searches, including spelling variants. | app/feed.js, tests/discovery.test.mjs, tests/matching-parity.test.mjs | Local. Two browser contexts and local D1 verified correction, approval and isolation in tests/community-booking.browser.mjs. Confirm on devices. |
| 13-05 | Five memberships produce only relevant alerts, without duplicates or private ride leaks. | tests/privacy-d1.mjs, tests/dispatch.test.mjs | Partial. Session preferences, mute and foreground deduplication verified locally. Test OS notification delivery and reconnect on devices. |
| 13-06 | Audit home, offer, request, trips, profile and directory for one-handed use, accessible labels, typography, gestures, focus, translations and uncluttered navigation. | app/page.jsx, app/ride-planner.css, app/RideEditor.jsx, tests/ride-planner.browser.mjs | Partial. Chromium covers planner, profile keyboard focus, directory, history and navigation language changes. Full translation, screen reader and device review remain open. |
| 13-07 | Every action handles waiting, empty, denied, disconnected and retry states. No fabricated production data, placeholder controls or duplicate writes. | tests/recovery-d1.mjs, tests/retry.test.mjs, tests/ride-planner.browser.mjs | Partial. Tested offline search, reconnect, empty results, simulated map outage, denied GPS and expired session. Check cold offline restart and account changes on phones. |
| 13-08 | Two users request, match, book, approve, arrive, start, finish or cancel and see consistent status, seat count and history. | tests/d1.mjs, tests/contention.mjs, tests/driver-d1.mjs | Partial. Local two-account coverage includes seat reopening, driver arrival, passenger boarding, completion and both histories. Verify timing and reconnect on phones. |
| 13-09 | Only authorized participants receive live positions. Withdraw consent, revoke access, expire fixes and verify deletion. | app/TripSharing.jsx, tests/location-d1.mjs | Partial. Foreground only. Two local browser sessions shared and viewed a simulated location. Completing the trip removed the stored fix. D1 regression verifies immediate removal on revocation, stale writer protection and isolation of other rides. Hosted scheduled deletion and physical two-person tracking remain release blockers within Sprint 13. Background GPS needs explicit permission, stop controls and battery testing. |
| 13-10 | An operator can see real errors, latency and alerts without exposing personal data. | scripts/operations.mjs, tests/dashboard.test.mjs, tests/operations.test.mjs | Parsed 76 sanitized hosted events with 18 correlated requests. Authenticated local outage and recovery drill passed. Hourly owner alerts configured in ChatGPT. Continuous collection, retention, actual incident delivery and response coverage remain unverified. |
| 13-11 | Verify release, source review, independent QA, readiness and rollback. | npm run verify, AGENTS.md, ENVIRONMENTS.md | Independent QA accepted owner-only Dev with sharing disabled. Real-service checks remain open for wider release. Only private dev publication authorized. |

### 28 December 2026 verification

All unresolved acceptance checks stay in Sprint 13. No promotion or audience change. Hosted Dev v7 has one authorized account and four application tables. Migration 0005 and the changes below belong to GitHub dev only.

- 13-01, 13-02, 13-06 and 13-07. Run node tests/mobile.browser.mjs with the same local setup as the planner test. At 320 pixels English, Tamil and Kannada sign-in recovered from a failed status request, disabled immediate resend, rejected an invalid code, and returned to phone entry without opening the board. This uses simulated responses. Other screens still contain English copy.
- 13-09. Location refresh now accounts for the age of a stationary sample. D1 verifies transactional cleanup on cancellation, membership loss, community suspension and removal, including stale-write isolation. The built Worker passed two local sweeps. Migration 0005 records the last successful sweep. A missing or stale sweep blocks sharing even when enabled. Run tests/maps.test.mjs to check that stopping remains available. Restore clears the completion timestamp.
- 13-10. The hourly incident watch is active. The latest run recorded no update. A ten-hour Worker log query returned zero events. This establishes neither service health nor incident delivery.
- 13-11. Node 24 verification passed 221 unit tests, D1 concurrency, load, production build, restore and scheduled cleanup locally. The larger local load case started with 720 rides and retained read parity. Revalidate a hosted candidate separately.

### Sprint 13 follow-up checks

The current follow-up started from GitHub dev 65791e4. Earlier verification passed with 218 unit tests, the local D1 and load suites and a production build. The separate browser checks use a fresh local dev server on 127.0.0.1 port 5173 with Playwright available to Node. Set CHROMIUM_PATH if the browser is installed separately.

| Check | Evidence and boundaries |
|---|---|
| node tests/ride-planner.browser.mjs | Synthetic board. Widths 320, 375, 768 and 1280. Filters, offline validation, empty results both posting reviews, profile focus, directory, history, language switching, GPS denial, map outage and session loss. |
| node tests/community-booking.browser.mjs | Two isolated Chromium contexts. Synthetic identity and mobile verification, actual serveBoard operations on disposable D1. Checks unauthorized reads, correction, saved places, pending anonymity, approval, withdrawal and reopening. Five memberships, selected-group alert consent, fallback and repeat suppression. Passenger request through driver arrival, boarding, completion and history. |
| node scripts/dashboard.mjs --drills | Eight synthetic panels. No production alerts delivered. Verify hosted requests, spans, retention, outage notification and recovery on an approved deployment. |

A failed exact search can offer a locally ranked correction. The member explicitly resubmits. No nearby or unapproved route lookup is enabled. Changing saved places preserves the same private projection. Driver alerts start disabled and require the active Drive screen, group, route and time window. Reload, loss of membership or an account switch clears the relevant preference. Transactional booking updates are separate.

### Private Dev verification on 27 December 2026

The owner confirmed an SMS and the protected board returned HTTP 200. The trial is restricted to verified recipients. Dev remains owner-only. A second participant needs a distinct authorized identity and trial-verified phone. No access expansion has been made.

Five earlier map calls included one 502. The old logs cannot distinguish a capability check from a provider lookup. Inspect wayfolk.maps after selecting Pickup lookup and Destination lookup, then preview a driving route. Check both suggest and route for an ok outcome and visually confirm the stops. Access denial requires checking the key and restrictions. Rate limits require checking quota. A network failure or rejected geometry does not establish a bad key. Never record query text, credentials or coordinates in the handover.

A sampled log export included 17 board calls, one mobile call and five other calls. The board p95 was 214 ms. These counts are below the alert threshold and cannot establish a service level. Review the previous private version before rolling back and preserve database migrations and the active secrets. Hosting currently exposes no verified minute timer or restore drill, so trip sharing stays disabled.

Before closure, independently review a deployed candidate and run a consenting two-phone pilot with real login, SMS failures and resend, GPS permission changes, tile delivery, autocomplete, ETA, confirmed-trip tracking, location withdrawal and cleanup. Recheck 13-06 to 13-10. The web client stops sharing when hidden. Do not claim background tracking or real-world validation based on the browser test.

### Reproduce the mobile browser checks

At 375 by 812, use a clean tab and simulated account, board, tiles and map responses. Confirm the phone field appears before any sample board. Choose Explore sample rides. Clear the tab session and return as a verified member. Check that Destination is empty. Choose Gopalan School and HSR through lookup, open the map and preview the route. Move pickup to a new pin and name it Gate 3. Confirm the previous ETA disappears and there is no horizontal overflow. Respond to a board read with VERIFY_MOBILE and confirm sign-in recovery without demo content.

## Sprint 14 development evidence

GitHub dev only. The Sprint 13 release gates still apply. The local scenarios below use synthetic accounts, coordinates and provider responses. Field acceptance remains in Sprint 14.

| ID | Implementation and local evidence | Remaining acceptance |
|---|---|---|
| 14-01 | app/nearby.js, app/api/board/detours.js and app/Driver.jsx. tests/sprint14.test.mjs checks consent, radius, stale fixes, stop order, reversed intercity stops and the detour limit to the second. tests/privacy-d1.mjs rechecks the route at response time. tests/community-booking.browser.mjs checks nearby isolation. | Verify pickup accuracy, nearby buildings and intercity travel time with real phones and routing. Road comparisons are limited to cars and three candidates per refresh. |
| 14-02 | app/schedule.js, app/capacity.js and app/RideEditor.jsx. tests/privacy-d1.mjs covers atomic series, approval races, cancellation and seat restoration. tests/community-booking.browser.mjs covers a two-seat party, ₹80 total, immediate discovery and recent trips. tests/sprint14.test.mjs checks invalid capacities, short dispatch windows and car space declarations. | Review accessibility and real-world pickup timing on devices. The folded wheelchair declaration is self-reported. A party shares one booking. |
| 14-03 | app/model.js, app/trip-progress.js, app/TripSharing.jsx and app/TripAlerts.jsx. tests/sprint14.test.mjs covers pickup codes, lockout, replay and missed pickup. tests/location-d1.mjs checks opt-in expiry and revocation. tests/community-booking.browser.mjs exercises a generic hidden-tab approval alert, simulated car ETA and removal. tests/scheduled-drill.mjs checks local scheduled deletion. | Requires two consenting phones, reconnect and locked-screen trials, and hosted cleanup evidence. Android and iPhone companions plus closed-app Web Push implemented in source. Physical lock, battery, real delivery, private-host reachability and hosted deletion remain unverified. Hosted sharing stays disabled. |

### Sprint 14 device evidence for 14-03

- native/android and native/ios share a single-purpose API in app/api/tracker. tests/location-d1.mjs checks the single-use pairing race, expiry, access, rounded fixes, replay, completion and disconnect. tests/community-booking.browser.mjs checks driver-only pairing controls, cancellation and a simulated push subscription and removal. [GitHub Actions](https://github.com/Muhammed-fahad/Ride-Sharing/actions/runs/52234162881) built the Android debug and unsigned iPhone simulator targets at a15465a. No physical devices participated.
- app/api/board/push.js, app/DeviceControls.jsx and public/trip-worker.js implement opt-in closed-app alerts. tests/privacy-d1.mjs checks simulated signed delivery, no payload, retry, invalidation and receipt replay. tests/push.test.mjs checks notification content and endpoint restrictions. tests/restore-drill.mjs purges subscriptions on restore.
- The [phone checks](START-HERE.md#sprint-14-phone-companions-and-web-push) require deployment approval and two consenting testers. They remain part of Sprint 14.

## Sprint 15 development evidence

GitHub dev only. Local tests use synthetic accounts and simulated providers. The acceptance gates below remain open.

| ID | Implementation and local evidence | Remaining acceptance |
|---|---|---|
| 15-01 | app/directory.js, app/private-board.js and app/trust.js enforce independent approval, exact workplace domain matching and adult membership checks. test-communities.mjs and tests/sprint15.test.mjs cover governance, spoofing and revocation. tests/privacy-d1.mjs checks five-group isolation. | Configure a real workplace domain, check host identity provenance and audit pre-existing memberships. Manual verification requires trained reviewers. |
| 15-02 | app/Safety.jsx and app/trust.js add driver review, private preset updates, reciprocal blocking, shared-leg checks and completed-trip ratings. tests/sprint15.test.mjs and tests/privacy-d1.mjs exercise role separation, expiry, revocation, blocking and account cleanup. tests/reviewers.mjs covers escalation. | Conduct an in-person review drill. Vehicle type alone cannot prevent substitution. Assess repeat registration abuse and operating procedures for appeals. No telephone relay is provided. |
| 15-03 | app/TripSharing.jsx and app/deviation.js implement consent-based car route checks. tests/community-booking.browser.mjs checks the dialler link, ratings and contact code. tests/privacy-d1.mjs exercises limited sharing, revocation and deletion. tests/scheduled-drill.mjs and tests/restore-drill.mjs check cleanup and restore. | Test real road thresholds, physical phones, consent withdrawal and end-to-end deletion including backup reconciliation. Run a supervised safety exercise without calling emergency services. No background deviation monitor. |

## Sprint 16 development evidence · 28 December 2026

Partial on dev. Node 24 verification passed 246 unit tests, local D1, load, build, restore and cleanup checks. tests/community-booking.browser.mjs passed in Chromium with two synthetic participants viewing a completed trip budget and a passenger reopening the saved dispute. All Sprint 13–15 acceptance gates remain in force. The application collects no money. A passenger budget and a listed seat price are proposals. Neither establishes an agreed charge or proves payment.

| ID | Implementation and local evidence | Remaining acceptance |
|---|---|---|
| 16-01 | app/contribution.js and app/Reports.jsx distinguish seat totals, budgets and missed pickups. tests/sprint16.test.mjs exercises offline INR fixtures in scripts/settlement-simulation.mjs, including duplicate delivery, failure, retry, late capture, cancellation and full reversal. | See the sandbox checkpoint below. External verification, pricing policy and disbursements remain open. |
| 16-02 | app/incidents.js stores a server-derived dispute amount independently of safety reports. tests/incidents.test.mjs covers authorization, concurrent categories, duplicate prevention and independent resolution. | Existing eligible reviewers handle disputes. Validate dedicated support access, cancelled-trip intake, resolution reasons, service levels and transaction monitoring. Closing a case cannot transfer money. |
| 16-03 | No payment endpoints, credentials or payment links added. | Obtain operating-area review of transport, insurance, tax, eligibility, fee model, terms, consent and record retention. Record decisions and verify enforcement before a pilot. |

### Sprint 16 payment sandbox checkpoint

- 16-01. app/api/board/settlement.js, app/api/payment-events/route.js, drizzle/0008_test_settlements.sql and app/Settlement.jsx add two-party amount confirmation, a dev-only Razorpay standard link, signed notifications, authenticated status checks, receipts, driver earnings and full refund accounting. tests/settlement-d1.mjs verifies access, competing writes, missing responses, tampering, duplicate events and reversal against a simulated gateway. tests/community-booking.browser.mjs exercises the two-account ₹75 checkout, receipt and dispute with a local D1 database. The browser fixture bypasses hosted authentication and provider networking.
- 16-02. The private summary and transition log support monitoring and reconciliation. PAYMENT_SANDBOX.md documents investigation and recovery. No direct payout, external statement match, production monitoring or live support drill is claimed.
- 16-03. Development account restrictions and test-key checks are active in code. Real provider exercise, UPI validation, approved commercial terms, legal review and paid use remain open. No hosted migration or release performed.

## Sprint 17 development checkpoint

Dev only. Earlier acceptance gates remain open. Node 24 verification passed 248 unit tests, D1, load, build, recovery and cleanup. Chromium passed community booking, ride planner and mobile sign-in checks using synthetic accounts and simulated providers.

| ID | Change and measured evidence | Open checks |
|---|---|---|
| 17-01 | Migration 0009 indexes pending owners and guests. app/api/board/store.js reads alert IDs directly when no pending trip can generate an expiry event. Private discovery selects the requested community while preserving participant and trusted trips. tests/privacy-d1.mjs checks isolation and pending fallback. | Hosted cold starts, spatial workload, cache and queue sizing, sustained concurrent traffic, device battery and network profiling. No shared cache of personal results. |
| 17-02 | Separate settlement limit of 24 requests per account per minute. tests/hosted-gate.test.mjs and tests/privacy-d1.mjs check session binding, rejection and separation from search limits. Development workflow includes a production dependency audit. | Confirm online audit outcome, native dependency review, key management, infrastructure permissions and independent security review. |
| 17-03 | tests/restore-drill.mjs restores a disposable SQLite backup, clears transient sessions and test checkout data, then rolls back a deliberately failed schema change and checks retained rows. | Hosted recovery, deletion reconciliation, application rollback, recovery objectives, provider costs and environment sign-off. |
| 17-04 | Tracker and payment callbacks emit bounded HTTP telemetry. tests/telemetry.test.mjs verifies redaction and single-error escalation in the local dashboard. OPERATIONS.md documents response and rollback. | External alert delivery, staffing, agreed objectives, production crash collection and witnessed incident response. |

### Local performance sample

tests/scale.mjs ran 36 synthetic accounts across three groups with 720 initial rides. Each run used 100 sequential activity polls without pending trips and 100 sequential matching searches. A separate burst combined 12 reads and 12 writes. The final run retained all 12 writes without conflicts and verified replay and visibility parity. The first search measures a local handler after seeding, not an infrastructure cold start.

| Measurement | Before | Verification run |
|---|---:|---:|
| Alert p95, ms | 17.02 | 6.42 |
| Alert requests per second | 82.1 | 195.3 |
| Matching search p95, ms | 28.77 | 26.41 |
| Matching searches per second | 52.5 | 51.4 |
| First search, ms | 37.39 | 45.07 |
| Burst write p95, ms | 452.80 | 411.88 |

Local timing varies with other workloads. These samples support faster alert polling. Search throughput and first-request timing did not improve. Repeat under controlled hosted conditions before setting capacity targets.

## Sprint 18 development checkpoint

Hold enrollment and distribution. Existing acceptance gates remain open. Development changes start from GitHub dev 42263b0. The previous production dependency audit reported zero vulnerabilities after the lockfile update. Repeat it for every release candidate.

| ID | Evidence | Open acceptance |
|---|---|---|
| 18-01 | tests/community-booking.browser.mjs drops both replies after a committed seat request, checks the repeated key, disables status checks offline, reloads after reconnect and verifies exactly one booking. tests/mobile.browser.mjs exercises 320 px portrait and 740 px landscape, rejected codes, a simulated suspended timer and recovery in three languages. The dev workflow runs mobile sign-in in Chromium and WebKit. | Independent QA, physical device and accessibility trials, real carrier behavior, witnessed safety drills, consent, approved cohort and measured pilot outcomes. |
| 18-02 | BETA_REVIEW.md separates pilot entry from release review. scripts/beta-review.mjs checks private evidence references and aggregate totals offline. tests/beta-review.test.mjs rejects stale candidates, missing evidence, open blockers and inconsistent totals. | Verify actual evidence, store and legal approval, support staffing, test sign-off and separate production authorization. No enrollment or promotion occurred. |

## Sprint 19 development checkpoint

Launch remains on hold. Preserve every earlier release requirement. This checkpoint starts from dev abd74a1 and makes no change to deployment or enrollment.

| ID | Local evidence | Remaining acceptance |
|---|---|---|
| 19-01a | app/Directory.jsx and app/directory.js add exact IST expiry, replacement checks and manager revocation for single-use applications. test-communities.mjs, tests/pilot.mjs and tests/ride-planner.browser.mjs exercise authorization, stale changes, replay, invalidated codes and narrow-screen controls. | Verify manager training, independent approval and support handling in the approved cohort. |
| 19-01b | scripts/launch-review.mjs consumes a private release summary and cohort totals. tests/launch-review.test.mjs checks seat demand, supply, bookings, retention, referral and partner activation, feedback, support load and economics. The report blocks missing approvals, safety cases, overdue support and missed operator targets. | Reconcile real records and obtain approved targets. Synthetic fixtures provide no business performance evidence. |
| 19-01c | LAUNCH_REVIEW.md defines review stages, stop conditions and partner onboarding. | Earlier acceptance, witnessed pilot, approved budget, regional review and explicit authorization for each expansion. |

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

## Readiness remediation checkpoint

| Area | Reproducible evidence | Still required before external use |
|---|---|---|
| 17-03 | tests/upgrade-d1.mjs and tests/restore-drill.mjs cover upgrade, abort and recovery | Verify hosted migration ledger, protected restore and deletion reconciliation |
| 14 and 18-01 | tests/beta-review.test.mjs and tests/community-booking.browser.mjs cover consent, rounded search area disclosure and withdrawal | Two physical phones, accessibility, lock and reconnect, independent safety review |
| 17-04 | tests/operations.test.mjs and tests/scheduled-drill.mjs cover cleanup failures, silence and expiry | Recurring hosted sweep, real alert acknowledgement and staffed escalation |
| 18-02 and 19-01 | BETA_REVIEW.md and scripts/launch-review.mjs govern separate reviews | Hold pending verified evidence, consent, operating approvals and explicit cohort authorization. Payments remain sandbox only. |

## Sprint 20 — Explore and request handoff

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Search near departure | Explore starts 15 minutes ahead in IST and offers a quick reset alongside editable scheduling | ride-planner.browser.mjs checks the initial time and narrow layouts. community-booking.browser.mjs explicitly schedules tomorrow's trip. | Time is a search preference, never a guaranteed arrival. |
| Explore to post | A selected public pin follows its stop into the editor. Review and remove pins before publishing. Changing a stop invalidates its pin. GPS centering never selects a stop. | ride-planner.browser.mjs checks both pins, the immediate request option, editing and loss of eligibility | Community approval and consent still apply. Hosted sharing stays disabled pending reliable expiry. |
| Mobile hierarchy | Community switcher, stacked stops, optional map tools, one primary search action and secondary posting controls | Synthetic previews and browser scenarios at 320, 375, 768 and 1280 pixels | Physical devices pending. Unified suggestions, estimated trip duration and pricing remain future work. |

## Sprint 21 · From public stops to a ride plan

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Choose stops | Opt-in Indian place lookup beside local suggestions in Explore and the editor. Selecting an online result sets a public pin. GPS remains separate. | ride-planner.browser.mjs selects an inline result and checks ordered route pins with a stub provider | Live provider and physical keyboard checks remain separate. |
| Estimate and post | Explicit car preview or estimate uses the existing maps endpoint. Ordered public pins bind the result to the draft. Manual time takes priority. | roads.test.mjs and ride-planner.browser.mjs cover bounds, edits, bike exclusion, and preview handoff | No live traffic. Bike travel time, stop offsets and detour remain manual. |
| Cost share | Optional ₹3/km car planning assumption rounded to ₹5, minimum ₹5. Suppress amounts above ₹999. Defaults to zero until chosen. | Browser fixture 12.3 km, 28 minutes, ₹35. Removing the pickup clears automatic values. | Provisional assumption for private evaluation. No payment or market pricing. |

## Sprint 22 · Ride discovery and approvals

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Match an exact route | Rank eligible legs by pickup difference before keeping 20. Prefer a full route, smaller reported detour and shorter duration on ties. | ranking.test.mjs checks order independence, hidden stops, capacity, reviews, group boundaries and a connecting leg. | Same community, exact ordered stops and same IST pickup date within 30 minutes. Driver mode is unchanged. Price and duration sorts apply to returned matches. |
| Compare results | Cards show planned pickup and arrival, time difference, seat share or passenger budget, and driver document review when supplied. | community-booking.browser.mjs checks document label and redaction before approval. Synthetic card review at narrow widths. | A document review is not a safety guarantee. No live traffic. A detour on the full route can extend beyond the displayed leg. |
| Recover from no matches | Clear filters or explicitly search an adjacent hour with the same stops. | ranking.test.mjs checks date rollover. ride-planner.browser.mjs exercises a retry and pin handoff. | No background expansion or invented availability. |
| Confirm a booking | The review shows party cost and required approver. Pending and confirmed states remain separate. | community-booking.browser.mjs covers two seats, lost-response recovery, approval and cancellation. | Hosted handset trials pending. Sharing stays disabled until reliable cleanup is proven. |

## Sprint 23 · Bookings and pickup

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Find a trip | My rides groups active pickups, pending approvals, upcoming trips, listings and history. Pending requests sort by deadline. | journey-summary.test.mjs checks roles, ordering, missed pickups and expired requests. | The active group follows scheduled times and booking events. No GPS is implied. |
| Know who is coming | Both booking roles see the other member after approval. The meeting point, timeline and progress actions appear together. | community-booking.browser.mjs covers private pending views, confirmed roles and pickup code ownership. | No new access to identity, ratings or coordinates. |
| Coordinate pickup | Preset updates are tied to the booking ID in the recipient's activity. Open pending and confirmed details refresh. | sprint15.test.mjs checks throttling and scope. Browser scenario exercises message delivery. | Requires network access. Notifications remain generic. |
| Change plans | Review before withdrawal, decline or cancellation. Passengers can reuse public stop names after a successful withdrawal without resending a booking. | Browser scenario checks keep, withdraw, recovery control and released availability. | No automatic booking. Hosted two-person and handset trials are pending. |

## Sprint 24 · Driver matching

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Plan a drive | Selected pickup window and vehicle filter. Full and intermediate routes identified. | sprint14.test.mjs covers tomorrow, vehicle mismatch and pickup window. | Named stops require travel order. |
| Find nearby riders | Rank opted-in requests by 1, 2 or 5 km band before limiting results. Hide expired responses. | sprint14.test.mjs covers ranking, scope, expiry and privacy. community-booking.browser.mjs checks dashboard, ignore, restore and alerts. | Rounded area only. Foreground sessions end after 30 minutes. |
| Assess a car detour | Estimated first leg from route start and additional minutes. | maps.test.mjs and sprint14.test.mjs exercise leg validation, rounding and consent. | Optional provider metrics. No live ETA. Real-device two-person verification and scheduled cleanup remain open. |

## Sprint 25 · Trip coordination and safety

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Recover booking updates | Foreground polling every six seconds, last successful check, retry without resubmission. Stale pickup codes hidden and progress paused on refresh failure. | community-booking.browser.mjs simulates a 503 and retry. | No delivery guarantee in the background. |
| Coordinate privately | Three recent incoming presets per booking, acknowledgement, stop request and sender cooldown. | sprint15.test.mjs checks scope and throttling. Browser flow checks two-way updates. | Presets only. An acknowledgement is manually sent. |
| Get help and stop GPS | Dialler link above progress, explicit unavailable state, stop browser sharing on disconnect. | Browser scenarios check the link during failure, simulated GPS, offline event and revocation. | No automatic emergency dispatch. Failed revocations rely on server expiry. Hosted cleanup heartbeat absent, sharing stays disabled. Two-person physical trial pending. |

## Sprint 26 · After the trip

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Review a completed ride | Recorded boarding and finish times, seat amount or passenger budget, zero fees, missed pickup and rating status. | community-booking.browser.mjs exercises both roles and a private rating. | Recorded duration depends on the members' actions. A booking summary does not confirm payment. |
| Check a test settlement | Version-bounded event history, debit, earnings, hold, reversal and downloadable plain text test receipt. | settlement-d1.mjs checks role isolation and reversal history. Browser test inspects the receipt with a synthetic gateway. | Sandbox only. Real provider webhook, refunds, live collection and payouts remain unverified. |
| Dispute an amount | Preset issue, case number, escalation and reviewer outcome alongside the booking. | incidents.test.mjs covers validation and conflicts. Browser scenario checks the selected issue. | Review does not alter settlement. Older clients can close a case without a reason. |

Live GPS remains disabled pending hosted cleanup. Physical two-person verification remains open.

## Sprint 27 · Mobile navigation and accessibility

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Navigate on a phone | Centre post action, active destination, separate update count, safe-area padding and consistent touch targets. | ride-planner.browser.mjs checks navigation geometry, current destination, narrow Drive, Directory and My rides, and three languages. | Primary navigation and key actions translated. Full localization and physical-device visual QA remain open. |
| Review a booking | My rides puts updates and bookings ahead of settings. Update links resolve only against pending or confirmed bookings on the current member's board. Persistent close control and Drive offline action. | community-booking.browser.mjs opens a completed trip from updates and checks the close control after scrolling. | Older updates without a booking reference stay informational. |
| Change sign-in language | Language picker preserves the current verification step. | mobile.browser.mjs checks a synthetic code survives language changes with one SMS request in Chromium and WebKit. | No real SMS sent. Hosted cleanup and physical two-person verification still pending. |

## Sprint 28 · Customer journey audit

| Friction | Change | Verification | Boundary |
|---|---|---|---|
| Failed search retried a generic read. Returning to Explore discarded the submitted route. | Retry the exact search, refresh a returning search against the current community, and rerun after stop disambiguation. | ride-planner.browser.mjs compares the failed, retried and resumed queries and verifies pins still reach post review. | Read only. Changing the route or community invalidates the previous search. |
| Switching driver modes erased stop names and forced Car after leaving road mode. | Separate planned and mapped stops, restore preferred vehicle, offer explicit route reuse from Explore. | ride-planner.browser.mjs checks mode changes and tab returns. community-booking.browser.mjs checks community isolation. | Named drafts stay in memory within one membership. Mapped pins survive mode changes only. No GPS session or consent restored. |
| Expired pickup windows looked like an empty market. | Validate the last eligible minute in IST and offer quick time selection. | calendar.test.mjs covers invalid and expired slots and midnight. | No automatic booking, posting or matching session. |

The audit used code review and synthetic rider and driver flows. Physical two-person usability, hosted cleanup and live payment verification remain open.

## Sprint 29 · Ride discovery

| Journey | Implementation | Verification | Boundary |
|---|---|---|---|
| Find another time | Check up to two adjacent windows and the next three weekly dates in one authorized snapshot. Return one matching time per window and recheck before review. | sprint14.test.mjs covers membership, seats, driver review, price, vehicle, direction and date. community-booking.browser.mjs checks the D1 response and selecting a replacement. | Same destination and community. Weekly results are separate departures. No reservation until approval. |
| Try another pickup | Compare a selected public pin locally with up to three stop names within 1.5 km from community landmarks and the viewer's own completed bookings. | sprint14.test.mjs checks missing pins, scope, distance and trip state. | Straight-line distance to a known stop, no walking guidance. No other member's coordinates are returned. |
| Watch an empty search | Opt in to a one-time in-app notice using the visible Explore refresh. Reset for changed searches, filters or screen exits. | ride-planner.browser.mjs simulates an offer appearing and disappearing. | Foreground only. Normally 30 seconds between refreshes. No closed-app notification. |

Hosted location cleanup, physical two-person verification and live payment verification remain open.

## Architecture revision after Sprint 29

| ID | Implementation | Evidence | Remaining acceptance |
| --- | --- | --- | --- |
| A01 | Board queries, matching, commands and D1 adapter separated. Shared account continuity and bounded board input. | architecture.test.mjs, privacy-d1.mjs, hosted-gate.test.mjs | Browser and real-device journeys |
| A02 | Notification delivery uses request lifetime extension after durable pending state. Guard stale lease invalidation. | privacy-d1.mjs, architecture.test.mjs | Hosted retry, slow provider and closed-app checks |
| A03 | Fixed matching, query and command spans and aggregate reporting | telemetry.test.mjs, architecture.test.mjs, TEST_STATUS.md | Hosted timing, incident routing and sustained capacity |
| A04 | Target service ownership, data handling, overload and recovery design | ARCHITECTURE.md and DEPENDENCY_MAP.md | Distributed dispatch, regional recovery and production operations remain open |

## Architecture continuation

| ID | Implemented | Verification | Remaining boundary |
| --- | --- | --- | --- |
| A05 | Bounded account-scoped trip watch and fresh receipt projection | platform.test.mjs, privacy-d1.mjs | Cross-device latency and large persistent fan-out |
| A06 | Server-side geographic filtering with indexed latitude and final exact eligibility | platform.test.mjs, driver-d1.mjs | Fleet-scale presence and cross-region matching |
| A07 | Transactional operational outbox, guarded drain, retry quarantine and settlement review | platform.test.mjs, scheduled-drill.mjs, settlement-d1.mjs | Hosted scheduler, alert delivery, real provider reconciliation |
| A08 | Internal Google Cloud event consumer, Terraform, IAM, dead letters, monitoring and recovery configuration | consumer.test.mjs and credential-free Terraform checks | No project apply, cross-cloud bridge or production traffic |
| A09 | Companion access to the configured browser and masked Android pairing | Android and iOS build jobs | Full native rider and driver journeys, signing, physical lock and reconnect checks |

| ID | Booking continuity change | Test | Remaining acceptance |
| --- | --- | --- | --- |
| C01 | Scoped Explore shortcut, trip priority and multilingual status | next-trip.test.mjs, community-booking.browser.mjs | Physical usability review |
| C02 | Pending refresh failure and approval lock until retry | community-booking.browser.mjs | Real carrier interruption |
| C03 | Authenticated expiry fallback and capability recheck | maps.test.mjs, scheduled-drill.mjs | Independent hosted scheduler evidence |
| C04 | Alternate macOS runner for iPhone simulator compilation | Dev workflow iphone job | Device execution and signing |
