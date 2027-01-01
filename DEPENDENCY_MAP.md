# Backend dependency map

## Background maintenance · 31 December 2026

worker/index.ts uses the private host authentication boundary, D1 receipts, expiry queries, event drain, route matching and push leases. tests/scheduled-drill.mjs checks the built worker. The QA-only transport and fixture code live under tests/hosted-qa.

## Isolated hosted QA · 31 December 2026

tests/hosted-qa/checks.mjs exercises the board, matching and notification adapters. local.mjs runs the same sequence on Miniflare. The files in tests/hosted-qa/site belong exclusively to the private QA deployment. The main application does not expose the test endpoint.

## Recovery during scheduler outages · 31 December 2026

Verified board requests invoke recoverMatches on session start and during a stale cleanup heartbeat. Match recovery and expiry run independently. route-alerts.js reloads stale jobs through pendingMatches. push.ts uses the request-scoped background context and D1 claims. The scheduled worker and verified sessions share the durable queue.

## Closed-app alert diagnostics · 31 December 2026

push.ts adds an optional test result to pushStatus. responses.ts checks its enum and start time. DeviceControls displays it on re-entry. trip-worker.js asks the OS to notify again when replacing the same tag.

## API response checks and delayed alert testing · 31 December 2026

Existing JavaScript import paths re-export directory, trust, incident and provider TypeScript implementations. app/domain/community.ts provides shared records. operations.ts exposes the board validator from responses.ts. DeviceControls sends an optional delayed flag to the maps handler. The push adapter uses the existing post-response execution context and verification store.

## Typed board operations and active alert recovery · 31 December 2026

The board entry point type-checks its injected dependencies against the command, query and matching signatures. The D1 adapter calls d1-snapshot, d1-concurrency and d1-matches. Domain booking, progress, seats, segments and operations modules do not call storage or network providers. The route status endpoint calls recoverMatches after authorization and quota checks. The interaction tests use synthetic D1 and browser accounts.

## Booking and match delivery refactor · 30 December 2026

page.jsx composes AppNavigation, RideDetails, useTripSync and demo-board. model.js calls domain/booking.ts. private-board.js delegates to capacity.js and re-exports domain/matching.js for existing callers. execute.js passes new posts to repository.js and match-jobs.js. route-alerts.js supplies persistence and push adapters to domain/delivery.ts. The worker and verified session entry point share the same retry path. Board session, client and HTTP handler share domain/contract.ts.

## Driver and passenger match alerts · 30 December 2026

executeBoard calls notifyRoutes after a new post commits. route-alerts.js and private-board.js share the scheduled segment check. Verified routeStatus with posts enabled feeds usePostMatches. My rides and saved watches call reviewRoute with the appropriate search kind. The existing service worker opens My rides.

## Customer journey reliability · 30 December 2026

page.jsx manages booking freshness and invokes useTabAlerts from TripAlerts. TripHelp in Safety supports either a loaded booking or Profile. TripSharing links to the mounted pickup and chat controls. TripVoice offers a message fallback. The existing board, chat, verification and map capability checks remain authoritative.

## P2 customer experience · 30 December 2026

page.jsx owns map visibility, focus restoration, loading and the return search. StreetMap.jsx defers tiles in Data saver and uses a single set of address controls on Explore. Premium.jsx and journey.js provide the preference label. MatchCard.jsx consumes the projected leg. theme.css defines spacing, type, transitions and reduced motion.

## P1 customer usability · 30 December 2026

page.jsx uses ThemePicker from Premium, LanguagePicker and focus targets in TripAlerts and Safety. StreetMap uses journey translations. Favourites derives the editable name suggestion from commute.routeLabel. The server continues to enforce the saved name limit and approval deadline.

## P0 booking usability · 30 December 2026

Explore and Availability share the time controls. BookingHeader, JourneySummary, MatchCard, MyTrips, PickupUpdates and EndBooking consume journey translations. The trip progress model still determines who shows and enters the code.

## Customer interface · 30 December 2026

layout.tsx loads theme.css after component styles. Premium sets data-theme on the root. TripAlerts groups push and background controls separately. Shared contrast assertions live in tests/visual-checks.mjs.

## Customer P2 · 30 December 2026

Premium.jsx consumes commute.js, journey.js and the session-bound maps client. Maps personal operations use migration 0017, existing membership predicates and mobile verification. Repository removes favourites on membership loss and both personal tables on account erasure. Restore drills strip both tables. Native shortcuts use the existing My rides URL fragment.

## Customer P1 · 30 December 2026

Availability requests scoped alternatives after an empty exact search. page.jsx restores a permitted booking from its reference and supports consent for a replacement lookup. Maps drive requests use estimated congestion. DeviceControls → pushPreferences → trip_push and notification delivery filters. Reports searches only the already authorized incident projection.

## Customer P0 · 30 December 2026

Safety.TripHelp → device geolocation and local display. DeviceControls → browser notification list and deviceStatus → segment access. TripVoice → local microphone track enablement. Settlement → recover → provider lookup by existing reference. Route alerts → timetable offsets, segment capacity and privateBoard.

## Search recovery and trip notices · 30 December 2026

SearchDraft → draftRead, draftSave, draftClear → search_draft. Repeat and return reuse the passenger segment endpoints. TripNotice and TripChat → chatPeek. Accepted messages and call invitations → queueTripNotice → trip_push. The notification link contains only a generic My rides fragment.

## Device alerts and voice · 30 December 2026

TripVoice → authenticated maps route → voice → trip_call and a configured TURN relay. DeviceControls → pushTest → trip_push and mobile_verification → Web Push. A stale cleanup check revokes the presenting native session or pairing code.

## Trip chat and route matching · 30 December 2026

TripChat → mapsCall → authenticated chatRead/chatSend → shared segment access SQL → trip_message. Both cleanup paths and restore sanitization include this table. Route claims use current records and route_watch, then enqueue existing opt-in subscriptions.

## Route alerts and trip recovery

Explore and My rides use the authenticated maps route for routeOn, routeStatus and routeOff. New offer commits call notifyRoutes. The ordinary board projection verifies eligibility. Expiry runs in the scheduled worker and foreground fallback. Erasure and recovery remove watch rows. Apply migration 0012 before the new worker.

## First visit and repeat journeys

The sign-in and Explore labels use the journey dictionary. The trip shortcuts reuse the existing recent trip projection, search form and board read. No additional storage, telemetry or provider dependency.

## Customer experience · Search and pickup

Explore and RideEditor share departure and route inputs. Bookings uses the existing private update allowlist and cooldown. The model enforces pickupDeadline and canReportAbsence from trip-progress.js. No database migration is needed.

The booking watch depends on migration 0011 (wf_trip_watch), mobile verification and community records. Apply the index before the Worker. The native clients use the existing expires value returned by a successful fix. Server checks and the cleanup heartbeat remain authoritative.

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

## New paths

| Entry | Authority or dependency | Verification |
| --- | --- | --- |
| app/trip-watch.js | Existing authenticated board session, waitForTrip and periodic read fallback | platform.test.mjs |
| app/api/board/region.js | Community-scoped partial index, exact nearby filter and original authorization | platform.test.mjs, privacy-d1.mjs |
| app/api/events.js | Booking and ledger triggers, guarded lease, daily totals and scheduled review | platform.test.mjs, scheduled-drill.mjs, restore-drill.mjs |
| cloud/google/publish.mjs | Optional short-lived token source and Pub/Sub | consumer/consumer.test.mjs |
| cloud/google/consumer/server.mjs | IAM-gated push endpoint and create-only Firestore access | consumer/consumer.test.mjs, controls.tftest.hcl |

| Booking continuity component | Depends on | Regression coverage |
| --- | --- | --- |
| ResumeTrip.jsx | next-trip.js, booking-status.js, journey.js and the current board projection | next-trip.test.mjs, community-booking.browser.mjs |
| Pending sheet | Controlled board refresh, account-bound watch and existing approval command | community-booking.browser.mjs |
| Location availability retry | Verified maps API and scheduler heartbeat | maps.test.mjs |
| Request-driven expiry | D1 receipt reservation and expired-only predicates | scheduled-drill.mjs |
