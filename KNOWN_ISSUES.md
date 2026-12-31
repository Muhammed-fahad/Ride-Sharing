# Release risks

## Background maintenance · 31 December 2026

The host has not demonstrated minute triggers. Service calls, manual drills and foreground access cannot certify native scheduling. ChatGPT monitoring samples hourly. Silent outages need independent, faster detection before launch. No support resolution was verified.

## Isolated hosted QA · 31 December 2026

The managed worker timer still lacks an observed run on both private sites. The QA suite simulates the push provider and account verification. Device tests remain separate. A small bounded hosted workload passed with browser p95 over four seconds. This cannot establish production capacity or attribute the delay to a particular network hop.

## Recovery during scheduler outages · 31 December 2026

The managed site exposes no timer provisioning control in this workspace. The built worker declares a one-minute trigger. Without a scheduled invocation, progress after request termination still depends on later verified activity. The five-minute notification cutoff remains. Physical generic test pushes are separate from two-account ride matching. Local stress measurements cannot establish hosted capacity.

## Physical alert verification · 31 December 2026

A physical Android Chrome retest on the revised build confirmed receipt after closing. An earlier iPhone test also passed while closed. These are separate single-device checks of generic push delivery. They do not prove end-to-end matching or simultaneous delivery. Hosted cleanup still has no observed heartbeat. Tracking stays gated.

## Closed-app alert diagnostics · 31 December 2026

An initial Android delayed test did not produce a visible notification. The follow-up passed. Prior behavior silenced and replaced updates. The new behavior respects the device alert settings. Provider acceptance alone cannot establish receipt. Hosted cleanup still showed no heartbeat over two consecutive one-minute intervals.

## API response checks and delayed alert testing · 31 December 2026

No scheduled heartbeat was observed on hosted Dev during the pre-release check. A delayed push test uses a short-lived background task that the host may interrupt. The test shares the immediate test cooldown and the last enabled device wins. An open-tab alert cannot confirm closed-app delivery.

## Typed board operations and active alert recovery · 31 December 2026

The hosted trip_cleanup table was empty at preflight. Local scheduler drills and verified foreground retries cannot prove unattended delivery. Closed-app push receipt on physical Android and iPhone and sustained hosted latency remain unverified. JavaScript still implements parts of the board model, directory, trust, incidents, and non-board providers. The strict board check does not cover every legacy module. The v1 envelope guard does not validate every nested response field. The page still coordinates shared state and several components accept many props.

## Booking and match delivery refactor · 30 December 2026

Recovery requires an immediate callback, scheduled tick or verified session startup within five minutes. A busy board can repeatedly invalidate a matching snapshot. Scheduler health and physical lock-screen delivery still need hosted evidence. A retry evaluates current watches and posts. End-to-end delivery is best effort. The page still owns search, composition and shared state. Strict compilation currently covers the new domain TypeScript files. Existing JavaScript persistence adapters and payloads remain partially typed.

## Driver and passenger match alerts · 30 December 2026

Match cards show up to 20 current results, refreshed about every 30 seconds while visible. Prices still need review. The optional saved search is limited to one watch per account, until the pickup window, verification expiry or 24 hours, whichever comes first. Push is best effort. No real second user or physical delivery was tested.

## Customer journey reliability · 30 December 2026

The hosted trip_cleanup table was empty at the v36 preflight. No live GPS release, monitored emergency service, production checkout, or live voice relay is provided by this change. Browser alerts depend on browser execution and expire with the tab session. Real lock-screen and push behavior still need physical evidence. Profile emergency details require a loaded signed-in app, but no longer require an open booking.

## P2 customer experience · 30 December 2026

The on-device map and keyboard experience still needs physical testing. Browser checks intercept external tile requests and simulate both working and unavailable location services. Some optional map controls remain in English.

## P1 customer usability · 30 December 2026

The narrow header uses a theme icon. The full label is in Profile. Some account, map and safety text remains English. Browser simulations cannot establish actual device keyboard, system picker or notification behavior.

## P0 booking usability · 30 December 2026

Browser viewport tests cannot reproduce all native keyboard, font and safe-area behaviour. Additional language work remains outside the primary booking flow, including some maps, service errors and support messages.

## Customer interface · 30 December 2026

The visual checks cover selected solid surfaces in simulated browsers. They do not certify every state, map, device, text scaling or screen reader.

## Customer P2 · 30 December 2026

Native apps are location companions with browser shortcuts. No standalone native booking or store distribution. Device checks, accessibility and linguistic review remain open. Cost history covers available completed bookings only. No live payment receipts, automated punctuality score, measured battery savings or representative satisfaction data.

## Customer P1 · 30 December 2026

Automatic replacement is limited to a detected loss of an unboarded passenger booking in the current community with per-trip consent. No seat is automatically requested. Tab reload recovery needs session storage, an authenticated board and an eligible booking. Quiet hours affect this device’s closed-app push subscription. Background-tab notices have a separate control. Estimated congestion is not real-time traffic. Support cases still need an available reviewer. Screen reader and full language coverage remain unverified.

## Customer P0 · 30 December 2026

Active notification inspection cannot prove the user saw a particular test. The emergency panel requires an already loaded trip and location permission for coordinates. Emergency responses are not monitored by Wayfolk. No live relay or healthy hosted cleanup heartbeat was found. Sandbox payment tests do not move funds. Physical pilot and real driver supply remain unverified.

## Search recovery and trip notices · 30 December 2026

A saved draft is opt-in, lasts 30 minutes and replaces any previous saved draft. Expired data may await maintenance for physical deletion. Unread indicators are per session and can reappear after reload. Device delivery is best effort. A live relay, scheduler heartbeat, physical-device validation, broader translation and independent accessibility review remain open.

## Device alerts and voice · 30 December 2026

Voice requires configured TURN and both participants in foreground Trip chat. There is no telephone bridge or background ringing. Physical receipt of Web Push is distinct from push provider acceptance. GPS remains gated on independent cleanup ticks. Real-device and relay verification are outstanding.

## Trip chat and route matching · 30 December 2026

Chat polls every four seconds only while open and visible. Closed-app chat notices require device opt-in. Text screening cannot detect all disclosures. Reads expire within 15 minutes or by trip end. Physical deletion may lag while the scheduler is unavailable. The hosted cleanup heartbeat was absent at preflight.

## Route alerts and trip recovery

Route alerts cover new full routes and scheduled intermediate legs in one community with exact normalized endpoints and a 30-minute tolerance. One watch lasts until the earliest of the pickup window end, verification expiry and 24 hours. A match may be missed after a worker interruption. Hosted push credentials were present at this preflight. The GPS cleanup heartbeat was absent. Verify actual device delivery, expiry while idle and locked-screen use independently.

## First visit and repeat journeys

Repeat searches reuse available public stop pins. Availability alerts are also accessible from My rides. Full translation, signed-in phone testing and real rider feedback remain open.

## Customer experience · Search and pickup

Unsaved search drafts last only in memory. Route alerts can also be reviewed in My rides. Pickup presets retain their 30-second cooldown. Real-device validation of the changed flows remains open.

Dev still had no hosted cleanup heartbeat at the pre-release check. The first verified board load and map capabilities can claim one expiry sweep per minute and process up to 50 local events. With no traffic this path is idle. Only a scheduled sweep updates trip_cleanup. Verify actual idle operation and event retention before enabling sharing.

- The hosted one-minute cleanup schedule still needs evidence. Never substitute request-driven activity for a scheduler heartbeat. Keep live sharing gated. Confirm removal of synthetic expired fixes and retention of unexpired ones.
- Device pairing, locked-screen GPS, battery usage, background notifications and loss of connectivity need two consenting testers and real Android and iOS devices. The previous map centering check covers location acquisition only.
- Push delivery depends on runtime lifetime extension and healthy retries. Failure cannot invalidate the booking. Delayed delivery and lost signals remain possible. Clients must refresh the authoritative view.
- Commands including private joins can still load the full board. Load and profile each command before introducing narrower snapshots. Never use a partial read that misses blocks, conflicts or revocations.
- No distributed dispatch, managed event relay, independent regional failover, full mobile client or production settlement was provisioned. No public capacity or availability claim is warranted.
- See REQUIREMENTS_TRACEABILITY.md for outstanding accessibility, independent QA, incident response and operational release evidence.

The Google Cloud deployment is intentionally disconnected. The event consumer requires a future authorized identity and separate project. Cloud configuration validation cannot prove IAM behavior in a live account. A cancelled iPhone job on the preceding revision supplied no build evidence. Check the current workflow. The geographic experiment measures SQLite and distance checks only. It cannot establish a city-scale availability or latency guarantee.

The hosted trip_cleanup table was empty at the start of the booking continuity change. Request-driven expiry provides no deletion guarantee during long gaps in usage. Do not infer scheduler health from successful request-driven cleanup. The iPhone simulator build now uses a separate hosted macOS runner pool. A successful simulator build cannot certify locked-screen GPS.
