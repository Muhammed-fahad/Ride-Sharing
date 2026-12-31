# Wayfolk · 29 December 2026

## Background maintenance · 31 December 2026

Dev v43 and QA v3 are private. The backup is enabled hourly. Keep Phase 01 open until unattended runs, notifications and continuous native timing are proven.

Phase 01 remains open. The private maintenance fallback passed hosted synthetic deletion and provider recovery by service request. No customer session was used. Native scheduling and automatic alert delivery still require evidence.

## Isolated hosted QA · 31 December 2026

Seven isolated hosted checks passed for synthetic accounts. Four concurrent posts, four retries and a two-way race for one seat produced the expected records. The separate private dashboard uses its own database. No customer routes or account access changed.

## Recovery during scheduler outages · 31 December 2026

Board access can recover pending notifications even without a new match. Device delivery handles up to three batches of six claims and can retry a temporary provider error during background execution. The one-minute hosted scheduler still needs independent evidence.

## Physical alert verification · 31 December 2026

A physical Android Chrome retest on the revised build confirmed receipt after closing. An earlier iPhone test also passed while closed. These are separate single-device checks of generic push delivery. They do not prove end-to-end matching or simultaneous delivery. Hosted cleanup still has no observed heartbeat. Tracking stays gated.

## Closed-app alert diagnostics · 31 December 2026

Repeated closed-app updates can alert again under device settings. My rides shows the latest delayed test outcome on the device that requested it. The first Android test missed the alert. The follow-up passed.

## API response checks and delayed alert testing · 31 December 2026

Community directory, trust, incident handling, maps, voice, verification, push and sandbox settlement now use strict TypeScript modules. API responses have nested field checks. My rides offers an optional delayed alert test. Hosted cleanup and physical delivery require independent evidence.

## Typed board operations and active alert recovery · 31 December 2026

Board v1 now checks required fields for 42 operations. The application binds each verified viewer to read and write interfaces. Commands, queries, routing preparation, transaction persistence, concurrency, seat allocation, trip progress and matching use strict TypeScript. Search components and a separate ride editor hook share design tokens across themes. Match refreshes can recover deferred work during active use. No database migration or new external service is required.

## Booking and match delivery refactor · 30 December 2026

The first low-level design migration keeps the current modular application. Booking mutations, match strategies, notification delivery and board API negotiation now have dedicated modules. Navigation, the ride dialog, trip synchronization and demo fixtures moved out of the main page. Existing D1 records require no conversion.

## Driver and passenger match alerts · 30 December 2026

Open offers and passenger requests automatically surface compatible posts in My rides. Optional closed-app notifications use the Route matches category. Customers can also watch a search for either type without posting. Reviewing a match reruns a search and never books a seat.

## Customer journey reliability · 30 December 2026

Open bookings recheck on entry and on return. My rides checks pending and near-pickup trips every six seconds while visible and connected. Tab alerts stay active across screens for the opted-in authenticated session. Profile now offers emergency details even without a booking. Pickup and message shortcuts work when live location and voice are unavailable.

## P2 customer experience · 30 December 2026

Explore opens the map above the planner on request. Review stops returns to the populated form. Data saver defers tiles until an extra tap. Returning members can repeat or reverse the last completed trip in this community when suggestions are enabled. Ride cards group the cost, seats, duration and timetable.

## P1 customer usability · 30 December 2026

The header provides System, Light and Dark. Profile now contains language and appearance, account details, links to trip alerts and safety, and travel preferences. Explore has a compact Shortcuts menu and one Map & places entry. Booking details explain whose turn it is to act.

## P0 booking usability · 30 December 2026

The booking screen prioritizes stops, date, time and the search action. Saved and repeated trips are under Time shortcuts and saved trips. Empty results guide riders to correct a stop, remove blocking filters or post a request. Driver and passenger pickup guidance is consistent.

## Customer interface · 30 December 2026

UI pass for Explore, My rides, shared navigation, forms, ride cards and settings. Booking operations and permissions are unchanged.

## Customer P2 · 30 December 2026

Explore supports private favourites, reverse searches and optional repeat suggestions. Profile includes device preferences and editable app feedback. My rides offers downloadable cost summaries. Native companions still hand booking to the web.

## Customer P1 · 30 December 2026

Customer P1 work covers faster alternatives, interruption recovery, opt-in rebooking searches, pickup guidance, price clarity, alert controls and case tracking. Live traffic, physical accessibility assessment, complete translation review and staffed support remain outside the evidence of automated tests.

## Customer P0 · 30 December 2026

Customer P0 changes cover intermediate pickup alerts, one-time emergency location display, microphone mute, device alert diagnostics, native pairing state and read-only checkout recovery. Owner-only Dev continues. Do not infer real driver supply, operational emergency dispatch, charged payments or device delivery from fixtures.

## Search recovery and trip notices · 30 December 2026

Explore can save one private search for 30 minutes and restore its rounded public pins. Recent trips reuse pins in either direction. My rides and booking details show private chat activity. A generic notification opens My rides after verification.

## Device alerts and voice · 30 December 2026

Dev now supports an opt-in Web Push test and optional, relay-only in-app voice. A missing relay hides voice controls. No phone calls through the SMS provider. Closed-app delivery, live relay audio and locked-screen GPS need physical validation.

## Trip chat and route matching · 30 December 2026

Confirmed passengers and drivers can exchange short private messages while their trip is active. New offers now match eligible route watches in one database write. Dev only.

## Route alerts and trip recovery

This owner-only Dev change adds direct map selection, driver shortcuts, pickup replies, replacement suggestions, server-confirmed location expiry and one persistent route alert per verified account. The in-app alert works independently of device push. Live GPS remains gated on a healthy scheduler and runtime settings.

## First visit and repeat journeys

The first visit now explains verification, community membership and approval in three languages. Explore offers scoped repeat and reverse searches, saved destinations and a route-specific recovery panel. The current target remains owner-only Dev.

## Customer experience · Search and pickup

The current customer experience changes preserve unfinished searches per community in the open tab, request an explicit time when departure has passed, and add approval timing and missed-meetup recovery. Owner-only Dev remains the target.

## Booking updates and trip privacy

Dev now includes migration 0011, a bounded booking stream, additional departure choices, server-confirmed location expiry on both companion apps and sandbox checkout recovery on return. Keep owner-only access. No paid resources, production payment gateway or promotion were introduced. See the current acceptance matrix for deployment gates.

The Sprint 29 feature set remains in place. The architecture change separates query, command, matching, notification and storage decisions. See [the architecture](ARCHITECTURE.md), [dependency map](DEPENDENCY_MAP.md), [verification](TEST_STATUS.md) and [open risks](KNOWN_ISSUES.md).

The release boundary remains Dev. Public launch, paid cloud provisioning, real settlement, expanded audiences and promotion are outside this change. The architecture diagram distinguishes running code from proposed services.

The owner selected owner-only Dev and preparation of Google Cloud files with no spend. The live application target remains Worker and D1. The current change adds the 0010 migration, per-trip long polling, indexed search, operational event processing and the Google Cloud event configuration. Check the current published version separately from the Dev branch.

## Dev · booking continuity

The Explore shortcut prioritizes an ongoing trip, a pickup within 15 minutes, the nearest pending approval deadline and then a confirmed trip within 24 hours. It is limited to the current community and participant. Explore returns to the existing booking sheet. Pending approvals now expose refresh failure and require recovery before acceptance. The app can retry a failed location capability check without starting GPS.

Scheduled cleanup has no verified hosted heartbeat. While it is stale, an authenticated capability check can initiate a separate rate-limited removal of expired location, subscription and temporary trust records. This provides partial retention coverage during traffic only. It never unlocks location sharing.
