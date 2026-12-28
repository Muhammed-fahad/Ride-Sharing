# Wayfolk private pilot

Use Node 24 and npm in this folder. Run npm ci once on a fresh copy. Run npm run verify after changes. It stops on the first failing stage.

1. npm test runs the original community scenarios plus regression tests using Node and a fresh in-memory SQLite database. This works without installing web dependencies on Node 24.
2. npm run test:d1 runs migrations and concurrent requests in a temporary local Miniflare D1 database using the locked Wrangler installation.
3. npm run test:load checks local D1 under concurrent demand.
4. npm run build compiles the application for deployment.
5. node tests/restore-drill.mjs restores a disposable SQLite snapshot and checks that confirmed rides survive while old verification and location records are removed.
6. node tests/scheduled-drill.mjs invokes the built Worker twice in Miniflare and checks that only expired locations are deleted.

Both drills run in npm run verify. Hosted backup restoration and the hosted cleanup schedule require separate verification.

Run npm run dev and choose Explore sample rides for the local demo. A previously selected sample board can reopen within the same browser tab. The demo stores fictional members and rides in the current browser. It cannot sync across devices. The hosted Community board requires trusted sign-in, D1 and personal mobile verification. Keep the local server private. Editing this copy has no effect on the hosted app.

## Current ride privacy

Search one approved community at a time with exact ordered stops, a date and a pickup time within 30 minutes. Matching members see an anonymous leg. Names, meeting points and pins are shared after approval. A pending response does not reserve a seat. Overlapping bookings share the car’s declared capacity. Nearby and road matching require separate passenger permission for the selected community. Earlier walkthroughs describe historical behaviour.
If no matches appear, confirm any suggested spelling before searching again. Suggestions come from locally available names and saved places. Drive remembers the alert toggle separately for each community during this page session. Only the group selected in Explore can generate live request alerts while Drive is active. Booking updates still appear under My rides.

## What to review

- app/page.jsx and app/RideEditor.jsx handle posting, search filters, membership choice, booking actions and updates.
- app/feed.js scores place names and checks intermediate stops in travel order. The active board applies app/private-board.js before results reach the browser.
- app/model.js applies ride permissions, validates dates in IST, checks booking revisions and records private updates. Confirmation closes overlapping posts and withdraws competing responses for both participants. The full estimated trip counts even for intermediate pickups. Adjacent rides are allowed. No transfer time is added.
- app/directory.js manages membership, moderation, merges and invitations.
- app/api/board/store.js reads the board and writes changed records together. Apply drizzle migrations in sequence before serving the new code. The first successful mutation imports the old board. The old row stays as a snapshot and does not receive later updates. Back up the current database before rollout or rollback. An older server would read obsolete data.
- test-communities.mjs, tests/wayfolk.test.mjs and tests/d1.mjs cover permissions, search, booking, failures and persistence. Browser checks are separate.

## Sprint 2 walkthrough

1. In the demo, open an offer and request a seat. Check My rides for the pending response. Its deadline is 15 minutes after the request or departure, whichever comes first. Legacy requests without a known start time retain their departure deadline.
2. Before departure, an expired hold reopens the seat and invalidates the old approval. Reads show the change immediately. The next successful write saves it. The board refreshes periodically and on focus when no dialog is open. Refresh an expired dialog before acting.
3. Post a trip with a duration of 1 to 1,440 whole minutes. Older rides default to 60 minutes. A confirmed 11.30 pm trip of 90 minutes blocks a 12.30 am trip the next day. A 1 am departure is allowed. Times use IST.
4. On the shared board, a failed connection or server error triggers one automatic retry for writes. A new post also retries once after a revision race. For uncertain outcomes check My rides before making changes. A same-tab retry with identical details can reuse the original key for 23 hours. Closing the tab or changing the details can create a fresh attempt.

## Pilot limits

A busy board can reject simultaneous edits even on different trips. Refresh and retry after checking My rides. Ordinary posts and seat requests now load selected records. Other mutations still load the full board. Independent posts and seat requests can share a validation epoch after migration. Approvals, moderation, conflicting edits and expiry sweeps still require the exact board revision. The automated tests use simulated identities. Validate hosted multi-account access, recovery from backups, privacy, abuse handling and device compatibility before wider use. Adults self-declare their age. Membership review does not verify identity or driver credentials. Distances use community coordinates or demo examples. Updates appear inside the app.

Keep this export private. It contains project configuration and a hashed owner identifier. For independent hosting replace the identity integration and owner authorization, configure your own project and database, and prevent untrusted identity headers. No live board data or credentials are included.

## Sprint 3 walkthrough

1. On a fresh demo board, search tomorrow from Marathahalli to Bellandur. The pickup estimate uses the driver's minutes from origin and includes the calendar date in IST. The large departure time is still the time at origin. Search by origin departure date. Confirm arrangements directly with the driver.
2. Open Filters. Full route only requires the search to match the first and last stops. Max extra minutes caps the driver's total detour estimate for the whole trip. A cap excludes multi-stop offers without a known estimate. The app does not calculate routes from GPS or propose unlisted pickups.
3. Offer a ride and add up to two stops. Enter each stop's elapsed minutes from departure in strictly increasing order. Total duration includes the detour. On review check the times before publishing.
4. Open another member's visible ride and choose Report this ride. Select a category. Find the status under My rides. An independent board administrator can start review and mark it resolved. Group stewards cannot handle ride reports solely because of that role. The demo uses one browser and simulated identities. Switch to a non-admin member to submit and back to an uninvolved demo admin to review. No external alerts are sent.
5. Run npm run verify on Node 24. This includes tests/pilot.mjs with a temporary D1 restore. For a search comparison run node tests/benchmark.mjs /path/to/sprint2/app/feed.js with the trusted prior release.

Reports do not provide emergency response, block users, cancel rides or guarantee action. Configure independent safety reviewers before any hosted trial. Do not roll back to the Sprint 2 reader on a database with ride reports. It cannot separate them from directory reports.


## Sprint 4 walkthrough

1. Use a fresh demo browser profile. Select Try demo location and change the radius. Demo pins and distances are simulated. Older demo boards may have no pins. Open a matched offer to see the north-up stop map.
2. On a shared board, Use my location requests one browser fix. The app rounds the fix on device and discards it after five minutes, when the tab is hidden or when you clear it. This replaces the pickup text filter temporarily. The selected destination, origin departure date and community filters still apply. Type a pickup to include rides without pins. The nearest eligible pickup must precede the selected destination. Distances are approximate straight lines. No directions, road traffic or continuous tracking.
3. To publish an offer, expand Add public stop pins and paste latitude and longitude for each public landmark. Empty pins are allowed. Changing a stop clears its pin. The server rounds pins to three decimal places. They are visible to the ride audience. Never enter a private address or a rider's current position. Check the review map before posting.
4. On the demo board, report an offer from another member. Demo members 1, 6 and 7 can review if independent. Switch to an eligible member, open My rides and expand Ride reports. Start review, escalate, then switch to another eligible reviewer to claim and resolve. The reporter can check status or request escalation. Reassignment excludes the previous reviewer. No messages leave the app.
5. Hosted operators can set the server-only WAYFOLK_REVIEWER_IDS binding to comma-separated trusted authenticated user IDs. An empty binding enables no additional reviewers. This role grants no directory administration. Check access with separate signed-in test accounts. An uninvolved board admin also has review privileges. If a reviewer loses their role mid-case, the reporter can escalate for reassignment. Without another eligible reviewer the case waits. These files do not provision accounts or change a deployment.

Run npm run verify to include the new D1 reviewer race and load test. Run npm run test:load to repeat the burst test. It retries failed posts sequentially to check recovery. This is a test procedure. The browser retries a post race automatically only once. Inspect My rides before retrying a failed post manually.


## Sprint 5 · Road estimates and concurrent bookings

To try an estimate on the demo board, open an offer with pins. In a new car offer, add one stop. Use these fictional pins in order.

| Stop | Demo pin |
|---|---|
| Origin | 0.018, 0.010 |
| Extra stop | 0.002, 0.001 |
| Destination | 0.024, 0.015 |

On Details, compare Car and Bike. Choose Use estimated times to fill the total, elapsed stop time and extra minutes. Review before publishing. The schedule remains editable. Changing vehicles or pins requires checking the times again. The road estimate is for the full trip. The driver’s published duration and detour still govern conflicts and filters.

### Shared board coverage

The shared board ships with an empty app/local-roads.json. It never uses demo streets. To enable estimates, an operator can replace the JSON before building with a verified public road network suitable for redistribution. It is bundled into the browser. Never include private locations or credentials.

- nodes is an array of unique [latitude, longitude] pairs matching public stop pins at three decimal places. Maximum 10,000 nodes.
- edges is an array of [fromIndex, toIndex, metres, carSeconds, bikeSeconds]. Maximum 50,000 edges. Indices start at zero. Add reverse edges only where travel in that direction is allowed. Use positive whole units or null for a prohibited vehicle.
- The app chooses fastest paths, breaking time ties by shorter distance. It compares all legs in order with a direct endpoint trip. Minutes round up. Missing coverage, missing pins or inaccessible paths leave manual scheduling available. Timings exclude traffic and waiting. This offline estimator does not send pins to a provider. The optional street map preview below uses a separate provider.

### Verification

Run npm run verify with Node 24 after installing the locked dependencies. This runs the unit suite, five local D1 scripts, both load scenarios and the build. For load checks alone use npm run test:load. The separate team archive includes the Playwright scripts. tests/browser-fixtures.mjs accepts synthetic requests on standard input for those local tests only. It does not listen on a network port.

## Sprint 6 · Database reads and booking reliability

Before rollout, back up the database, rehearse the restore and apply 0002_wayfolk_indexes.sql after 0001 through the normal migration runner. The eight indexes use existing JSON fields. Check index storage and write cost on a private staging copy. Sprint 5 code can run with these indexes. To revert, restore the Sprint 5 application first and remove the indexes through a new tracked migration if needed. Preserve current bookings and migration history.

The board query selects candidate rides by membership, participation and sharing settings. Server authorization still filters the response. Ordinary post and join commands load related rows in one statement, then return the authorized view in the guarded write batch. A retry reads current permissions. Initial migration and expired holds that require notifications use the full board. Shared rides, directory data and long posting histories can still increase read cost.

Run npm run verify for the query plans, migration, concurrency, permission, expiry and load checks and build. For the optional paired comparison, install dependencies in a trusted sibling Sprint 5 checkout, then run node tests/performance.mjs ../Wayfolk-sprint5 from this folder, adjusting the path to that checkout. This synthetic SQLite benchmark measures local operations only. Verify hosted latency and retry behaviour before inviting riders.

## Sprint 7 · Customer experience and mobile verification

Start on Demo board. Use the board picker for language and account options. Tamil and Kannada cover the search heading, pickup and drop labels, ride types and several main actions. The remaining interface uses English. The language preference stays in this browser. Location is optional. If a request fails, choose Type a pickup to focus the field. At booking, check the segment and pickup time. Intermediate stops may require a separate meeting point.

The hosted board now requires the existing trusted account and an account-bound mobile check. All hosted board requests, including reviewer and administrator reads, require an unexpired verification. A user who cannot receive SMS can still explore the local demo. New members still choose a display name, attest that they are adults and request group membership. Verification proves temporary phone access only. It does not verify age, employment, driving credentials or unique ownership of a number.

### Private staging setup

1. Use Node 24, install the locked dependencies, run npm run verify and test a restored database. Apply 0003_mobile.sql after 0002. Existing hosted users must verify before their next board request. Ensure the host authenticates incoming requests and strips client-supplied identity headers.
2. Configure DB and an independent high-entropy WAYFOLK_PHONE_KEY of at least 32 characters. For Twilio set WAYFOLK_VERIFY_PROVIDER to twilio and supply TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID through server secrets. Use a dedicated Verify service with six-digit SMS codes, provider abuse controls and spending limits. Never expose credentials to the client or logs. The app accepts a verification for five minutes and remembers a verified account for 24 hours. A send only confirms provider acceptance. Verify delivery separately on a consenting test device. See [Twilio Verify checks](https://www.twilio.com/docs/verify/api/verification-check). Changing providers invalidates pending checks. For the original adapter, omit the provider selector or select adapter and configure WAYFOLK_VERIFY_URL and WAYFOLK_VERIFY_TOKEN.
3. For the adapter only, the app sends the adapter JSON via POST. For send, accept {op:"send",phone,challenge} and return {sent:true,challenge}. For verify, accept {op:"verify",phone,challenge,code} and return {verified:boolean,challenge}. Echo the exact challenge. The provider must generate and deliver six-digit codes, bind them to the challenge and +91 number, expire them within five minutes, enforce single use and apply abuse and spending limits. Do not log the payloads. No live SMS is sent by tests.
4. Test the provider in a private sandbox before opening access. Verify failed delivery, slow responses, resend, wrong code, account switch, expiry, recovery, billing limits and deletion. Review translations with native speakers and test physical phones and screen readers.
5. For emergency rollback restrict hosted traffic first. Sprint 6 lacks the mobile gate. Keep access restricted until equivalent controls are active. The separate table can stay in place. Do not restore an old board over current bookings or restore expired credentials into an active session.

The POST /api/mobile endpoint accepts status, send and verify operations as JSON with x-wayfolk set to 1. The server derives the account from the host. Send and verify use an Indian mobile number in +91 format. Verify also takes the six-digit code as a string. Codes allow five attempts, with one send per minute per account and number, including failed delivery. Verification lasts 24 hours across sessions of that account. This adds a database lookup to each hosted request. Rechecking a session never repeats a booking automatically.

D1 stores the account ID, a keyed phone tag, an opaque challenge, attempt count and timestamps. Raw numbers and codes are excluded from board and verification records. A tag is personal data. Arrange periodic deletion of expired rows and align backup and provider retention before launch. The team archive includes a maintenance query. Do not include mobile verification records in a board export.

## Sprint 8 · Historical Open Ride and Route Ride

The shared board now follows [Sprint 14](#sprint-14). Earlier examples below describe the original prototypes.

In Demo board choose Drive, keep Car and choose Go online. Demo fixtures use a simulated point and a two-day departure window so tomorrow's requests appear. Ignore hides a request only in this session. Show ignored requests restores it. Review request stops availability. Choose Offer a lift to respond. Check My rides for Pending. Switch to the passenger's demo profile to approve it. Until the passenger accepts, the trip is not confirmed. Changing boards or leaving Drive ends availability.

In Route Ride enter distinct stops in travel order, optionally including one via stop. Matching ignores letter case and repeated whitespace. Both requested stops must be on the route in order. This works without GPS or a passenger pin. The entered route stays on the device. This is the default exact-stop mode. See Sprint 10 for opt-in detours.

For passengers, choose Request a ride. Set the origin, destination, public meeting point, time, vehicle and audience. An optional public pickup pin enables Open Ride. Use a public landmark only. Check the rounded coordinates and audience before publishing. Editing the pickup clears the pin. Requests without a pin still work for Route Ride and regular discovery. Posting a pin does not increase the audience.

### Boundaries of the private build

- Live Open Ride asks for location only after Go online. The driver selects a radius between 500 metres and 5 km. Approximate straight-line distances use rounded on-device positions. Fixes over 250 metres in reported uncertainty or older than 15 seconds on arrival are rejected. A missing update expires a fix after 50 seconds. The next GPS request starts after at most 12 seconds while moving and 25 seconds when stationary. Older readings shorten the delay to reserve time for acquisition and delivery.
- Choose a 30-minute, one-hour or three-hour departure window on the shared board. Availability lasts up to 30 minutes per foreground session. Only interact while parked. Leaving Drive, going offline, hiding the page or reviewing a request stops matching. A browser may finish a pending location lookup after cancellation. Its callback is discarded.
- Requests appear on the Drive screen after the first successful board refresh and subsequent reads about ten seconds apart. A failed read stops availability. This is in-app matching. There is no background tracking, server driver registry, push delivery or availability guarantee. Device location, driver preferences and ignores are not sent to the board. Passenger pickup pins remain visible to the selected audience.
- Existing group and range choices apply. Change them in Explore. Matches exclude confirmed schedule conflicts, self-posts, closed requests and incompatible vehicle types. Drivers must still check their route and timing before responding. The server enforces booking permissions, revisions and exclusivity, not physical proximity.
- Run npm run verify on Node 24. The hosted identity and verification setup from Sprint 7 still applies. No new database migration or service secret is required. Roll back to Sprint 7 code if needed. Its board supports the existing pins format. Preserve all live bookings.

## Sprint 9 · Passenger pickup and interrupted bookings

1. In Explore, type a stop. Use the arrow keys and Enter to select a suggestion. Escape closes the list. Save place stores up to 12 stop names per profile. Remove them from Saved places. The list is private to the hosted account. Demo profiles share browser storage and should contain fictional details only. A saved name does not create a pin. Posting a ride publishes the chosen stop names to the selected audience, even if you picked a saved label.
2. Choose Request a ride, select your approved group and expand Choose on map. Try Campus gate in the demo. Tap the map, choose a numbered landmark or use arrows to adjust the pin. Shift plus arrows pans. Zoom and re-centre controls change the view. Use pickup pin applies a rounded selection to the form. Changing pickup clears its pin. Check the public meeting point and audience before posting.
3. Offline landmark maps use the selected group's coordinates and up to 24 total local landmarks. If none are available, start with a manually entered public landmark pin. The map is a north-up coordinate grid, without external street tiles, live geocoding or traffic. The optional app/public-landmarks.json catalogue ships empty. Each row uses group (approved group ID), name (public stop label of at most 50 characters) and point (latitude and longitude). All entries ship with the public client bundle. Include only vetted, redistributable public data. Never embed member details, homes or private group data. No external map credentials are required.
4. Review the journey summary for the intended stops and estimated pickup and arrival in IST. A passenger's budget and a driver's requested contribution are proposals. Confirm the amount before travelling. A partial trip shows the full-trip price caveat. Straight-line distance, when available, is separate from the existing road estimate.
5. If an update is interrupted, use Check booking status. It checks a receipt for the current signed-in account and refreshes My rides without submitting a second booking. Recorded means the update went through. The current ride may still be pending, expired or cancelled. An absent receipt is inconclusive. Check your account and refresh before retrying. Dismiss reminder never changes a booking.

### Recovery and release limits

The browser retains at most eight opaque, unconfirmed booking references for up to 23 hours in the current tab. The server retains account-bound receipts for 24 hours. No draft, route or raw booking body is in the reminder. With blocked storage the in-memory fallback cannot survive reload. Closing a tab or changing device may lose reminders. A refresh never sends a queued command. Unsubmitted forms are not restored. Use My rides to recover posted bookings across devices.

Run npm run verify on Node 24. The release check covers selected credential patterns, map module data access and unit-suite inclusion. API handlers emit structured wayfolk.http events with an opaque request ID, status, endpoint, elapsed milliseconds and a bounded outcome. Unexpected UI rendering failures show a reload prompt and emit a generic browser event. External monitoring, remote crash collection and paging remain unconfigured.

Sprint 9 needs no new package, database migration or secret. Back up current data before any private rollout. To revert, restore the Sprint 8 app, retain the mobile verification gate and preserve live ride data. Older clients cannot check interruption reminders, and older profile edits can discard saved labels. Protect those records during rollback.

## Sprint 10 · Nearby pickups and detour limits

In Drive, choose Open Ride. Select the earliest departure and the upper time limit. These move with the current time. Select nearest pickup or soonest arrival. Road times require exact covered points. Reachable pickups rank first by travel time, then unknown times by distance, then potentially late arrivals with a warning. All times exclude traffic and waiting. Without coverage the list uses straight-line proximity. Only the first 20 results appear initially. Choose Show more requests for the next 20.

If the current search is empty, you can expand by one step up to 5 km. Undo expansion restores the starting radius. Going offline resets it. This changes neither membership nor passenger visibility. A passenger can also include a public destination pin. Editing that destination clears the pin. Check the rounded coordinates and selected audience before posting.

On the demo board, choose Drive → Route Ride → Try demo route → Go online. The fictional network lets you try 5, 10 or 15 extra minutes of driving. Exact ordered names remain the default with no pins required. Extra stops need compatible public pins, a forward path through the original stops and sufficient time allowance. On the way means zero additional modeled driving time. Verify meeting points directly before agreeing to travel.

The hosted road file ships empty. Hosted matching therefore uses nearest pickups and exact route stops until a vetted network is configured. No background notification, external location service, new secret, database migration or dependency is included. Roll back with the Sprint 9 source while retaining D1 records, settings and verification. Recheck visibility and bookings after rollback.

Run npm run verify with Node 24. To repeat the isolated matching comparison, run node tests/matching-performance.mjs /path/to/extracted/sprint9/Wayfolk with a trusted Sprint 9 source directory. It imports the reference matcher and checks ordered IDs for each query before reporting local timings.

## Sprint 11 · Foreground dispatch and recovery

In Drive, select the vehicle, route or radius and departure window. Turn on **Request alerts** if desired, then choose Go online. Review only when parked. The app groups new matches and flags previously seen requests that reopen after a hold ends. The passenger must still approve a driver's offer. A match is never a reservation.

The active screen refreshes the board about every 10 seconds, plus focus and relevant storage events. Location, filters and ignored requests remain on the device. Browser notices are optional, silent and generic. They contain no passenger, route, price or pickup information. Demo mode and browsers without notification support use in-app notices. Uncheck Request alerts to stop notices. A new Drive session or another tab may alert again. A session tracks at most 4,096 unexpired request IDs. Extra matches remain visible without additional alerts.

A temporary read failure hides results. The app retries after 2, 4 and 8 seconds. A network disconnect pauses GPS and matching. Returning within 30 seconds while Drive stays visible requires a successful board read and, for Open Ride, a fresh location. After a longer disconnect choose Go online again. Hiding the page, leaving Drive, going offline or reaching the 30-minute limit ends availability. There is no background push delivery.

The hosted API checks account continuity on marked requests and checks offer deadlines against database time at write reservation. Passenger confirmation, permission checks and idempotent booking retries still apply. A changed account must reopen the board. No schema migration, provider key or additional dependency is required.

### Monitoring and rollback

The browser emits local JSON events named wayfolk.dispatch with a fixed signal. A browser signal means the notification constructor succeeded. It cannot prove that the driver saw it. Save only the relevant JSON lines in a private file and run Node 24 with `node scripts/dispatch-report.mjs < events.jsonl` in a shell supporting redirection. This reports batch counts and flags stopped sessions or ten or more retry events in the selected window. These are local investigation cues. No central collection or paging is enabled.

For a UI regression, disable alerts and restore the previous client while retaining server deadline and identity checks. Preserve D1 data and booking receipts. Recheck visibility, expiration and account switching before resuming. Use the dev branch for verification and obtain separate approval for each promotion.

## Sprint 12 · Try the driver flow and inspect diagnostics

Use the Demo board for testing. Select Drive → Route Ride → Try demo route. Turn on Request alerts and choose Go online. Expand Demo session stats. A fresh default demo should show two matches in one alert. Ignore one request, then select Show ignored requests. Matches should return to two without another alert. Review a request and choose Offer a lift. Check Pending in My rides. Switch to the passenger through Demo board → Demo member to approve the offer. These fictional bookings remain in this browser. Earlier bookings can change availability.

The demo counters reset when you go online. They count current matches, grouped alert attempts and previously seen requests that reopened. Demo notifications stay in the app. Early versions' two original sample requests regain missing fictional pins without replacing custom rides or existing pins.

### Local operations

Run `node scripts/metrics.mjs < window.jsonl` on a restricted workstation using a sanitized JSON event per line. Combine only Wayfolk HTTP, span, client and dispatch events. Do not export complete browser or host logs. Input is capped at 512 characters per line and 8,192 distinct trace IDs per window. The collector reports invalid, orphaned, duplicate and overflow events. Split incomplete windows before comparing percentiles.

A server-generated trace ID connects identity, mobile verification and handler timing to the HTTP result. A successful stage can still return a refusal. Check the response status separately. Client signals cover render failures, uncaught errors, rejected promises and navigation load times of at least four seconds. Repeated client signals are limited to once per category per ten seconds. No raw stack, message, location or account identifier belongs in these events. Timing, logging and trace generator failures must leave application outcomes intact.

The command retains its working data only in process memory. Browser signals stay local. There is no browser event upload, external monitoring vendor, continuous central dashboard or pager. Limit source access to authorized operators, discard temporary event files after review and verify platform log retention before enabling a production collector.

## Sprint 13 operator checks

Use Node 24 in an access-controlled local directory. Keep generated reports outside the repository. The commands below write only the redirected output. The HTML contains no scripts and makes no network requests.

```sh
node scripts/dashboard.mjs --drills > ../drills.html
node scripts/dashboard.mjs --window < ../sanitized.jsonl > ../snapshot.html
node scripts/dashboard.mjs --check < ../sanitized.jsonl
```

Open the synthetic exercises and compare Baseline, Slow board, Failure burst and Recovery. Expand each operator check before acting. Treat an empty endpoint or missing spans as an evidence gap. Confirm expected traffic and reproduce with a synthetic account. Never widen the community audience to address empty results.

Use one bounded collection interval per input. The report cannot infer timestamps or detect a stale file. The check command prints fixed findings ordered by severity. Exit codes are 2 for critical, 1 for warning, 3 for suppressed, 0 for within thresholds and 64 for invalid usage. No notification or rollback happens automatically.

At 100 or more requests per endpoint, review 5xx at 1%, conflicts at 10%, total 4xx at 50% or p95 above 1,500 ms for board and 5,000 ms for mobile. A 409 also counts as a 4xx. Missing HTTP is critical for telemetry. A missing sample is never evidence of a service outage. Validate a second complete window after mitigation and check booking receipts before retrying writes.

For a synthetic search drill, enable the current browser tab with `sessionStorage.setItem("wayfolk-search-diagnostics","on")`. Submit searches manually. Only the fixed matched_search or empty_search signal goes to the browser console. Counts reflect eligible matches before local vehicle and detour filters. Refreshes and failed submissions are excluded. Disable with `sessionStorage.removeItem("wayfolk-search-diagnostics")`. At least 100 empty searches with no match trigger a coverage warning. These counts cannot measure fleet-wide demand.

### Access and retention

Today the operator uses their local workstation account. A generated file has no separate login. Keep source events in memory where possible, delete temporary inputs and reports after review and do not upload them. Before any shared collector, require organization sign-in with MFA, a separate read-only operations role, audited access and a tested revocation process. Proposed maximum retention is 24 hours for sanitized events and 30 days for daily anonymous aggregates. Verify automated deletion, backups and vendor terms before activation. These shared controls are release gates and have not been deployed.

For a faulty report, stop the local command and disable the tab flag. For a client regression, restore the verified pre-dashboard dev revision with current privacy protections. Keep D1 and its receipts intact. Check anonymous search, pending responses and mobile verification again before resuming.

## Development stream

For one developer on a trusted workstation, pipe newline-delimited Wayfolk events to the operator process. This example generates a real instrumentation event with a simulated board response on Node 24.

```sh
node --input-type=module -e 'import {observe} from "./app/api/telemetry.js"; await observe("board",span=>span("board",()=>new Response()))' | npm run --silent monitor:dev
```

Open the printed loopback URL in a private browser window. Use the displayed temporary password and username ops. The example closes its input after one request, so expect **Stream closed** and one board request. For continuous use replace the example producer with a trusted local stream of sanitized JSON lines from the dev process. Framework log prefixes and non-JSON output count as invalid. Browser events remain opt-in and are not forwarded by the app.

The view refreshes every 15 seconds. It summarizes up to 8,192 lines received over five minutes. A warning indicates dropped input. Missing HTTP for 90 seconds changes the stream status even if spans continue. Counts use arrival time, so replayed logs cannot establish current service health. Inspect stream status before interpreting thresholds. Invalid lines retain only a counter placeholder. Accepted events, including opaque correlation IDs, stay in process memory until expiry or shutdown. Only aggregates reach the page.

Run only in a private terminal without recording or log forwarding. Access decisions print a timestamp and outcome. Stop with Ctrl+C, close the private window and discard terminal scrollback to revoke the session. Restarting generates a new password. Do not expose the port through a tunnel or proxy. This local process has no organizational identity or durable audit trail. Shared hosting still requires the access and retention controls above. Roll back by stopping the monitor. Rider traffic, booking receipts and schema are unaffected.

## Street maps and trip sharing

Sprint 13.2 adds an optional Leaflet street map alongside the local landmark picker. In Request a ride or Offer a ride, open the street map, choose a stop and tap or drag the orange pin. Confirm the rounded pin for each stop. Check the names and meeting point before posting. GPS centres the map without selecting a stop. Changing a name clears its old pin. In the demo, use the street map independently of the synthetic landmark grid.

Opening a street map requests OpenStreetMap tiles for the viewed area. Leave it closed to use manual entry. The tile server can infer the area from those requests. Follow the [tile policy](https://operations.osmfoundation.org/policies/tiles/) for light development use. Before larger pilots choose a capacity-backed tile provider, review attribution and caching, verify the deployed referrer policy and test failure recovery. Do not prefetch tiles.

### Hosted address lookup and route preview

On a verified community session, the optional server secret WAYFOLK_GEOAPIFY_KEY enables India autocomplete and driving previews. Never put it in the client or repository. Use a restricted dev key with budget alerts and disable upstream URL logging. Verify provider terms, retention, coverage, billing and data processing before activation. The combined allowance is 24 calls per verified account per minute, separate from board searches. Review [autocomplete](https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/) and [routing](https://apidocs.geoapify.com/docs/routing/).

Only the dedicated lookup field sends typed searches after three characters. Selecting a result supplies a stop name. On the map, confirm it to apply the rounded pin. Private matching still requires exact names. Preview driving route sends two to four public pins in order. It displays distance and estimated driving time without live traffic. It does not change the driver's timetable, use a motorcycle model or run automatically on ride discovery. A confirmed participant can explicitly open Google Maps directions for one public pin. This external handoff can show a route preview or navigation depending on device and coverage.

### Trip location release gate

Sharing is disabled by default. Before enabling it on an authorized dev environment, restore-test a database backup, apply 0004_trip_fix.sql then 0005_trip_cleanup.sql after 0003, confirm the host registered the one-minute trigger declared in the Worker build, verify cleanup after an idle period and review D1 backups, retention, access logs and consent. Validate the scheduled export on the actual host. If scheduling is unavailable, leave WAYFOLK_TRIP_SHARING unset. Set it to enabled only after those checks.

The scheduled worker deletes expired locations and updates a single completion timestamp in one database batch. Check for wayfolk.cleanup events and verify that trip_cleanup.completed advances even without traffic. A missing, future or 150-second-old timestamp disables new sharing, updates and viewing. This allows one missed minute and 30 seconds of jitter. Verified drivers can still stop their own session. A stale timestamp prevents access but cannot delete data during a scheduler outage. Clear trip_cleanup, trip_fix and mobile_verification on restore before serving traffic. Preserve ride records and keep sharing off until fresh scheduled sweeps are confirmed.

For an approved synthetic pilot use two verified test accounts on the same confirmed segment. Open My rides and start sharing while parked. The passenger chooses Watch driver and opens the map. Verify GPS denial, loss of connectivity, a third account, revocation, cancellation, stop, tab hiding, stale updates and scheduled arrival. A driver on a ride request is the joining account. An offer's driver is the posting account. Nearby Drive is separate. It sends a rounded search area to the server while Drive is visible after explicit opt-in.

Only the latest rounded fix is kept per segment. Availability starts 15 minutes before the booked pickup. Server reads end at the scheduled arrival or after 45 seconds without a fresh fix, whichever comes first. A passenger polls every ten seconds. A previously displayed fix can remain until its expiry. Drivers should explicitly stop on early arrival. Leaving the view stops sampling and attempts to delete the fix. Expiry blocks further reads even if deletion is delayed. Successful full board updates delete stored fixes for cancelled or removed segments, terminated memberships and suspended communities in the same transaction. Cleanup also runs on new sharing sessions. There is no background tracking, off-app notification or automatic detection of early arrivals.

For rollback, disable sharing and remove the provider key. Keep cleanup running until the table is empty. Restore the previous client and API together if required. Preserve booking records. Monitor aggregate HTTP failures under other and avoid retaining searches, coordinates or provider URLs. Recheck private discovery and manual booking.

Local checks used simulated provider responses and tile fixtures. Private Dev separately demonstrated tiles, address lookup, road preview and phone centring. Travel accuracy, hosted deletion, navigation and a two-device pilot remain unverified.

### Checking a confirmed trip

Use separate driver and passenger accounts. Open the confirmed booking in My rides. From 15 minutes before departure until the scheduled end, the driver can mark arrival. Once aboard, the passenger confirms boarding. The driver completes the trip and both participants can check history. Repeat with a passenger request so that the driver is the responding member. The passenger must enter the driver’s current pickup code to board.

Check migration 0004 even with sharing disabled. Completion removes the booking’s last location in the same database transaction. Confirm that a delayed update cannot restore it. Leave sharing disabled until the hosting checks above pass.


## Sprint 14

Apply migrations through 0006_route_consent.sql before testing. Existing location sessions default to no routing permission. Use a disposable board with two verified test accounts. Only search in one approved community at a time. No deployment is part of this revision.

1. Post an offer or request. Choose Leave in 15 minutes or a future date and time in India. Repeat creates one to four separate weekly departures. If a date conflicts, none should publish. Manage each trip separately. For a car offer, choose one to four available belted seats. Bikes carry one passenger. A party can reserve up to the fewest available seats across its entire leg. Compare the per-seat contribution with the party total. One passenger manages that party’s pickup code and cancellation.
2. For a request with a public pickup pin, explicitly enable nearby discovery. Request now selects immediate matching with a pickup deadline of up to ten minutes. Publish after review. Eligible online drivers refresh roughly every five seconds and you choose which response to accept. During the last hour before pickup, opted-in drivers in the same community can see public stop names, the time and budget. Choose public landmarks. Drivers could infer an area from searches. Pin coordinates, meeting notes and passenger identity stay hidden until confirmation.
3. In Drive, enter an ordered route with an optional via stop or select Nearby without a destination. When parked, go online and allow location. Nearby sends a rounded search area to Wayfolk and uses an approximate 1, 2 or 5 km radius. The location is a search input and cannot prove physical presence. A fix expires after 45 seconds. Leaving the foreground, disconnecting or reviewing a request stops nearby matching. Reopen Drive to refresh an expired match. An offer still needs passenger approval.
4. In Explore, filter returned offers by price or driver-declared folding wheelchair space. Confirm fit and transfer needs with the driver before travel. Recent trips lets you reuse stops from completed trips in the selected community. Check the date and time again before searching.
5. At pickup the driver marks arrival and shows the passenger a six-digit code in person. Enter it only once aboard. Never share the SMS login code. Five mistakes or ten minutes invalidate the pickup code. The driver can renew it before the scheduled end. A waiting passenger can report a missing driver five minutes after departure. A driver must also have waited five minutes after marking arrival. A missed pickup ends the trip without boarding.
6. With tracking enabled in local tests, a car driver sharing a fresh position can request a one-time road estimate while parked. This sends a rounded fix and the relevant pin to Geoapify. The estimate disappears on a new fix, stop or expiry. Keep hosted tracking disabled until deletion and device checks pass.

7. For road comparisons, a passenger with two public pins can enable Match car routes with detours. In Drive choose Car route with detours, select both endpoints via the map or lookup and set a 5, 10 or 15 minute limit. Geoapify receives rounded stops. The server compares the first three eligible forward requests within 5 km of the route and within 30 minutes of the requested pickup. It checks again when the driver responds. Comparisons exclude live traffic and cannot guarantee pickup timing. Use planned stops if routing is unavailable.
8. Before sharing, a car driver can allow ETA for the current session. The passenger selects Watch driver. When a fresh position and relevant pin are available, the app reroutes on movement and after 30 seconds without movement. Boarding switches the target from pickup to destination. Stop sharing to end permission. A previous fix can remain until the next poll or its 45-second expiry.
9. On My rides, opt into trip alerts and allow browser notifications. A running hidden tab checks for event IDs about every 15 seconds. The notice contains no trip details. Leaving My rides ends polling. Background tabs may be suspended. Do not rely on notifications while locked or after closing the browser. Hiding the page ends GPS sharing.

### Sprint 14 phone companions and Web Push

The source builds deliberately point at example.invalid. No signing credentials, site identifiers or push keys belong in the repository. Apply migrations through 0007_trip_devices.sql before updating the worker. Purge trip_push, trip_fix, trip_cleanup and mobile_verification after any restore.

**Phone sharing.** The Android and iPhone companions only send positions for one confirmed driver booking. The passenger still uses Watch driver on the web. The host must allow a native HTTPS POST to /api/tracker without an interactive login redirect. Never disable the site's login protection to test this. The endpoint accepts only the one-use claim, fresh fixes and stop. Verify request-body redaction and edge rate limits before enabling it.

- Keep WAYFOLK_TRIP_SHARING and WAYFOLK_PHONE_TRACKING off until the scheduled cleanup, private host and authorized test devices are ready. Both flags must be set to enabled, and a recent successful cleanup tick must exist. New access stops when the cleanup heartbeat expires.
- Build Android with JDK 17, Android SDK 35 and Gradle 8.10.2. In native/android set wayfolkOrigin in local gradle.properties to the approved HTTPS origin without a trailing slash. Run gradle assembleDebug. Never include a token or user information in the origin.
- Open native/ios/Wayfolk.xcodeproj in Xcode. Set WAYFOLK_HOST to the approved hostname only. Configure the signing team and unique bundle identifier locally for an authorized test device. The simulator build needs no signing.
- While parked, open the confirmed trip in the browser. Choose ETA consent before pairing. Select Share while the phone is locked, then Pair phone. Enter the 16-character code directly into the companion within two minutes. Keep the app visible while granting location permission and starting. On Android grant notifications too. Wait for a fresh fix before locking. A new pairing replaces the previous session. The code is separate from login and boarding.
- End sharing in the companion or choose Disconnect phone on the web. The browser tab can close without ending native sharing. Fixes expire after 45 seconds at most. Network loss or missing reliable GPS stops the companion. Pair again after recovery. Test trip completion, cancellation, membership removal, permission loss and stale updates. Confirm database deletion and the passenger's empty state without capturing coordinates.

**Closed-app booking alerts.** The worker accepts a server-only P-256 private signing JWK in WAYFOLK_PUSH_JWK and a mailto contact in WAYFOLK_PUSH_CONTACT. Use a dedicated Web Push key and the host's secret manager. Disable by removing these settings. Ensure trip_push expiry cleanup runs on the minute schedule. No message body is sent to the push service. One subscription per verified account expires within 24 hours. The service worker displays a generic notice only. Pending notifications coalesce and are retried for up to five minutes.

In My rides select Enable closed-app alerts on a personal device. On iPhone use a Home Screen installation with Web Push support. Close Wayfolk, have the second tester approve the trip, check for one generic alert and reopen My rides. Verify opting out and account changes. Hidden-tab alerts are a separate option. Do not rely on either notification channel for emergencies.

**Field acceptance.** Run both phone platforms with the driver and passenger roles reversed. Record OS and build, pickup accuracy, intercity detour timing, ETA accuracy, battery impact, locked-screen behaviour, delayed recovery, notification receipt and deletion timing. Use non-identifying evidence. Compilation and local simulations cannot close these checks.

## Sprint 15

These controls apply to the authenticated community board. Use synthetic accounts for development. A clean installation has no driver approvals.

1. A different administrator publishes a community after duplicate review. A reviewer must check that an applicant is an adult and currently belongs to that group. This includes school groups. Never use a child’s details. Existing memberships are not retrospectively checked. Reassess them before a pilot.
2. Optional workplace matching uses the email returned by the authenticated host. Configure WAYFOLK_WORK_DOMAINS as a JSON object mapping a workplace ID to its exact domain, for example `{"example-group":"example.org"}`. An applicant can opt in. The reviewer sees a match indicator. No domain grants automatic entry. Use manual review when unavailable.
3. Open **My rides → Safety & driver checks** to request a Car or Bike review. An independent safety reviewer configured through WAYFOLK_REVIEWER_IDS or a site administrator checks the applicant’s live reference and original documents in person. Check adult ID, licence class, registration and insurance. Use the earliest expiration or reassess within a year, whichever is sooner. Approval ends at the start of that day in India. The service records a decision, vehicle type, reviewer, times and revision. Do not enter document numbers, scans or photos. The system cannot detect vehicle substitution. A revocation closes outstanding bookings for that type. A declined application can be retried after 24 hours.
4. In a ride, report concerns before blocking. Blocking cancels shared bookings and hides future direct matches. Unblocking does not restore bookings. Confirmed participants can send preset updates at most once per 30 seconds. Each participant can rate a boarded and completed trip once. Only an aggregate from at least three distinct raters appears. Each rater contributes their latest score.
5. A signed-in contact gets a one-use code in Safety & driver checks. Exchange it privately within ten minutes. Enter it on the confirmed booking. The contact can see the public stops, scheduled time and stage. The grant ends at scheduled arrival or after 24 hours, whichever is sooner. Either party can stop it. Cancellation and completion also end access. Changes reach other open screens on refresh. No driver GPS, pickup secret or participant names are included.
6. During a boarded car trip with both stop pins and driver routing consent, a passenger watching live can get a route warning. Two different rounded positions more than 750 m from a suggested road route trigger it. Returning within 300 m clears it. This is an advisory only. Alternate roads, missing GPS, closed screens or an unavailable provider can cause false or missed warnings. No automatic dispatch. The [India emergency dialler](https://www.india.gov.in/directory/helpline) requires the user to call. Check the link target without placing a test call.
7. Under **Your profile → Delete Wayfolk account**, type DELETE after completing any active trip. This removes active Wayfolk account data, bookings, verification, push subscriptions and location records. It does not delete the external sign-in account. Moderation reports, operational receipts, other members’ activity and backups may persist. Check retention and deletion handling before enabling a real pilot.

On recovery, follow tests/restore-drill.mjs and remove contact codes, sharing grants and temporary message limits from restored community_records along with the existing session cleanup. Reconcile post-backup deletions, blocks and revocations before enabling traffic. Scheduled maintenance removes expired contact, share and signal records. Driver reviews retain their expired status.
