# Wayfolk architecture · Dev

## Background maintenance · 31 December 2026

Worker maintenance uses one D1 receipt per scheduler, shared across native and service calls. A newer minute can take over a dead lease after 55 seconds. The expiry batch includes its completion timestamp. Row 1 is native only, row 2 is private service cleanup only. Delivery has separate failure signals and leases. Ambiguous network acknowledgement still allows redelivery.

## Isolated hosted QA · 31 December 2026

The QA dashboard calls a fixed set of checks against an isolated QA_DB. The checks call serveBoard after the identity boundary with synthetic principals. A mock push transport counts generic alerts. Results and step leases are isolated from the application database.

## Recovery during scheduler outages · 31 December 2026

The matching job is committed with the post. If its board snapshot is superseded, the handler reloads the pending job and recomputes eligibility once. A stale or completed job cannot claim a second notification. Device sends lease rows before network access and conditionally settle by account, endpoint, pending time and lease. Only a request with background lifetime may initiate a short retry for an explicit server error. The second pass rechecks expiry, opt-out and quiet hours. A provider timeout leaves the full lease in place. Provider acceptance followed by a lost acknowledgement can still yield duplicate delivery.

## Closed-app alert diagnostics · 31 December 2026

Tests reuse the per-account cooldown receipt. A delayed test stores an endpoint digest and attempt time. The result update checks the start time to prevent an earlier response overwriting the next probe. Reads require the active endpoint and a matching digest. The result expires from view after ten minutes and a new test supersedes it.

## API response checks and delayed alert testing · 31 December 2026

The board projection still determines viewer access. The response validators in app/domain/responses.ts check allowed keys, field types, coordinates, selected bounds and pickup-code visibility before successful responses are serialized. Search can return three pickup suggestions, two time shifts and three weekly dates. Map, tracker, mobile and settlement responses have separate checks. An invalid result fails closed. These checks do not establish business authorization.

## Typed board operations and active alert recovery · 31 December 2026

### Board boundary

The v1 gateway applies the existing user, request size and session controls. operations.ts describes required input fields. Unrecognized operations, wrong field types and contradictory read modes return 400 before routing or persistence. Optional fields remain subject to feature rules. Read results are checked as activity IDs, alternative routes, a booking receipt plus board, or a board. Mutations return the current viewer projection. The response guard checks the envelope. Field-level disclosure remains the responsibility of privateBoard.

### Dependency direction

store.js binds a viewer to BoardReader and BookingRepository and supplies quota and post-commit functions. prepare.ts checks the quota before invoking the routing provider. query.ts handles reads and command.ts orchestrates writes. The D1 adapter owns snapshot loading, author and ride concurrency checks, receipts, guarded writes and the optional fresh view. The caller cannot pass another viewer into individual repository operations. The existing JavaScript export paths remain available to old consumers.

seats.ts manages half-open leg capacity and occupancy. progress.ts validates trip participants, revision, driver role and time before applying arrival, pickup, missed pickup or completion. Failed code attempts advance the revision without a boarding notice. The model still owns coordinating notifications and other board policies.

### UI and delivery

Search state belongs to useRideSearch and creation state to useRideDraft. The page still coordinates navigation, session and cross-feature changes. SearchHeading, SearchForm, SearchFilters, SearchShortcuts and RideResults render the discovery journey. Shared palette, sizes and corner radii live in tokens.css.

An authorized match refresh schedules a background check for live jobs or retryable pending device deliveries. A conditional 15-second lease reduces duplicate scans. Existing job and push guards remain authoritative. No additional client timer is required and this work never updates the scheduled cleanup heartbeat.

## Booking and match delivery refactor · 30 December 2026

### Booking and seat ownership

The private board validates membership, eligibility, schedule, actor and conflicts. The booking module owns holds, confirmation and release. The capacity module checks overlapping half-open legs before confirmation, then applies occupancy only if confirmation succeeds. The write batch guards the board version, idempotency receipt and deadline. For a recurring post the earliest departure bounds the whole transaction. Trip progress, eligibility and overlapping post cancellation remain in their existing modules.

### Matching and delivery

A successful hosted post writes one receipt/match- key per newly created ride in its guarded transaction. The key contains the opaque ride ID. The payload contains only a five-minute expiry. The existing primary key supports immediate and prefix reads. No new schema, credentials or provider are required.

The post callback processes those jobs. Scheduled maintenance and verified session startup can retry the oldest eight. Each worker loads the job, ride and board head together. The normal scoped projection computes eligible opposite posts. A single batch fences watch updates, pending device flags and acknowledgement against the same head, live job and expiry. A changed head leaves work for retry. A concurrent winner removes the job and a failed batch rolls back all three writes. Existing device leases handle the separate provider call. A crash at the provider boundary can still produce duplicate device delivery. The board remains authoritative.

### Compatibility

X-Wayfolk-API-Version defaults to 1. Unsupported versions return HTTP 400 and UNSUPPORTED_VERSION before dispatch. Version 1 preserves session checks, request limits, existing responses and idempotency. Keep the default while older clients remain in use.

## Driver and passenger match alerts · 30 December 2026

A committed post checks saved route fingerprints by listing kind and eligible opposite posts from a scoped board read. Both sources feed one generic push per recipient through the existing opt-in category and quiet hours. Match cards are recomputed from current authorized listings. Device notifications carry no ride details. No additional stored route history or schema change.

## Customer journey reliability · 30 December 2026

A background or offline transition invalidates reads started before the interruption. A fresh read clears the action lock. Page restoration and network recovery request authoritative state, never a replay of a booking write. Activity-only alerts are bound to the in-memory board session and carry no trip details. Browser location still stops when hidden. Neither scheduled cleanup nor payment controls changed.

## P2 customer experience · 30 December 2026

Map selection reuses PlaceSearch, the existing coarse pins and the same search form. GPS remains a separate action. The loading state suppresses old match cards. The personal shortcut reads existing account and community scoped history. No new persistence, network services, booking writes or ranking changes.

## P1 customer usability · 30 December 2026

Header and Profile share usePreferences. A settings link dismisses the sheet and navigates to the existing screen before focusing the destination. The alerts and safety controls retain their existing state owners. PlaceSearch starts with the map closed. The countdown uses the existing booking deadline. No schema, permission or service changes.

## P0 booking usability · 30 December 2026

The optional shortcuts panel keeps the existing form state and account-bound components mounted. Availability still checks alternatives on an empty result. The expandable time and alert controls require explicit actions. Localized display strings leave place names, option values, signal messages on the wire and booking authorization unchanged.

## Customer interface · 30 December 2026

Customer surfaces use paired text and background variables for light and dark themes. Native form controls inherit the active color scheme. Map imagery keeps its source palette.

## Customer P2 · 30 December 2026

The client derives one recurring passenger route per selected community from available completed segments on distinct days during the past eight weeks. A suggestion uses an hour bucket and never writes a booking. Authenticated maps operations store up to three explicitly named routes with rounded stop pins per member and community. Feedback keeps the latest score and topic per verified account. Device appearance preferences contain no routes or identity. Monthly summaries use the current authorized board in memory.

## Customer P1 · 30 December 2026

Migration 0016 adds category bits and quiet start/end minutes to each trip_push subscription. Booking, route, message and call producers check bits 1, 2, 4 and 8 respectively. Leases check both queued time and current time against the IST interval. Equal bounds disable quiet hours. Explicit device tests bypass the automatic queue. Saving preferences clears queued hints. The tab stores only a booking reference for reopening. A verified fresh board must contain an eligible trip before restoration. Reopening never submits a booking, restarts GPS or requests microphone access.

## Customer P0 · 30 December 2026

Route watches compare digests for each available forward pair of explicitly timed stops, with the same pickup offsets used by search. One set-based write claims matches and the passenger projection rechecks availability before returning only the requested leg. Sandbox recovery uses provider read requests only. Device status joins the live segment access query, returns no point and drops pairing when maintenance is unhealthy. The emergency display uses one local browser location request with no app upload or route call.

## Search recovery and trip notices · 30 December 2026

Migration 0015 adds search_draft. One explicit save replaces the account’s previous draft. Read and save verify current membership, community approval and mobile verification. Writes that revoke membership and account deletion purge drafts. Expiry is enforced on read, with scheduled, foreground and restore cleanup. Saving excludes location fixes, provider replies and consent flags. Message and voice notices use the current segment access check, existing opt-in push queue and a generic payload. Chat peeks return the newest incoming timestamp and a call flag without message text. Seen timestamps are session memory only.

## Device alerts and voice · 30 December 2026

Migration 0014 adds trip_call. Voice requests reuse confirmed segment, block, verification and time checks on every poll. Only one offer can ring per segment for 45 seconds. The other participant can answer once for up to two minutes. WebRTC uses relay-only ICE with temporary coturn credentials issued after authorization. The application stores signaling descriptions, never audio. Treat descriptions as sensitive network metadata. The client ends calls on loss of authorization, timeout or leaving chat. Server-side expiry gates signaling, not an independent media cutoff. Expired rows are deleted by maintenance or on foreground cleanup. The device test uses an authenticated, unexpired endpoint with a separate notification topic and one-minute account cooldown.

## Trip chat and route matching · 30 December 2026

Migration 0013 adds trip_message, separate from the board and notifications. Each read and send checks the confirmed segment, both verified memberships, blocks and the server clock from 15 minutes before pickup through scheduled arrival. Chat requires no GPS. The API returns the last 30 unexpired messages with relative expiry and authorship. The sender supplies a random retry token. Messages are stored as plain text. Guarded board writes purge revoked trips. Scheduled and foreground maintenance remove expired rows.

## Route alerts and trip recovery

Migration 0012 adds route_watch. One opt-in row stores the account, a digest of community and normalized public endpoints, target pickup time, expiry and an optional matched offer ID. The digest is pseudonymous and should be treated as sensitive. An after-commit task for new offers claims eligible route watches in one conditional update per occurrence. My rides rechecks current visibility before displaying it. Push uses the existing payload-free channel only if configured and subscribed. There is no automatic seat reservation. An interrupted after-commit task can lose an alert.

## First visit and repeat journeys

The welcome guide requires no data request. Repeat and return shortcuts use the last completed, boarded ride in the active group and send the normal read query. They reuse the selected date and time, clear prior pins and never post a ride. Saved destination buttons change only the local form.

## Customer experience · Search and pickup

The search draft map belongs to the current page. Restoring it requires a current membership and explicit community selection. Drafts exclude search results, live location samples, provider consent and booking credentials. New early pickup codes carry a grace flag. Previous codes keep their original expiry. Both projection and boarding use the same deadline.

Decision record, 29 December 2026. This design applies public [Google Cloud Well-Architected Framework](https://cloud.google.com/architecture/framework) and [SRE](https://sre.google/sre-book/service-level-objectives/) principles to Wayfolk's pilot. The goals are privacy across communities, one durable booking per intent and fast feedback during unreliable travel connectivity.

## Running system

```mermaid
flowchart TD
  Web[React web client] --> Board[Verified board API]
  Web --> Maps[Maps and sharing API]
  Device[Native tracker companions] --> Tracker[Device session API]
  Board --> Match[Scoped matching and quotas]
  Match --> Query[Discovery and receipt queries]
  Match --> Command[Booking and trust commands]
  Query --> Store[D1 board repository]
  Command --> Store
  Store --> DB[(D1)]
  Command --> Notify[After commit delivery]
  Cron[Scheduled maintenance] --> Notify
  Notify --> DB
  Notify --> Push[Web Push]
  Maps --> Geo[Geoapify]
  Match --> Geo
  Maps --> DB
  Tracker --> DB
  Board --> Settlement[Test settlements]
  Settlement --> DB
  Settlement --> Gateway[Razorpay test]
```

One Worker and one transactional database remain the deployment boundary. Modules separate decisions and failure handling. D1 transactions cover the board, membership changes, location revocation, receipts and pending notification markers. Splitting those writes across independent services today would require a new consistency and recovery protocol.

## Trust and ownership

| Boundary | Responsibility | Failure contract |
| --- | --- | --- |
| Hosted identity and mobile verification | Establish the account. Board and maps use a common tab/account digest for continuity. | A digest alone grants no access. Reject a missing binding where required and reject a mismatched account. |
| Matching | Restrict road candidates to the requested scope. Check consent, direction, capacity and time before presenting options. | Reject unavailable road estimates. Offer planned stops explicitly. Never silently widen a community. |
| Queries | Return a current authorized projection, alert IDs or booking receipt status. | A receipt proves only a previous commit. Redo membership and visibility checks on every retry. |
| Commands | Apply domain policy and expiry checks, then commit guarded changes. | A lost race returns conflict or replays the same intent. Reuse the original key on uncertain outcomes. |
| Delivery | Coalesce generic pending signals for verified subscribers. Extend Worker lifetime after commit. | Lease up to six at once. Retry after 60 seconds inside the five-minute window. Clear only the matching lease. Poll authoritative state after reconnect. |
| Tracking | Accept a paired session and rounded fixes with explicit sharing consent. | Keep sharing unavailable when scheduled cleanup evidence is absent or 150 seconds old. A page visit must never certify the scheduler. |
| Settlement | Verify test gateway callbacks and reconcile receipts separately from booking state. | Keep real collection disabled until reconciliation, refunds, disputes and payout ownership are proven. |

The push marker is a short-lived wake-up hint. Multiple changes can coalesce. An outage can exhaust the delivery window. Durable business events for payments or safety require their own audited event history. Neither push nor polling constitutes emergency response.

## Target topology and migration order

```mermaid
flowchart TD
  Clients[Web and mobile clients] --> Edge[Regional authenticated gateway]
  Edge --> Core[Booking and community authority]
  Edge --> Live[Real-time sessions]
  Live --> Presence[Expiring location index]
  Presence --> Dispatch[Route and eligibility ranking]
  Dispatch --> Core
  Core --> SQL[(Booking records and event outbox)]
  SQL --> Relay[Replayable event relay]
  Relay --> Delivery[Device delivery]
  Relay --> Ledger[Settlement reconciliation]
  Relay --> Stats[Aggregated operations metrics]
```

These are proposed service boundaries. No cloud resources were provisioned.

1. Establish measured baselines. Collect sanitized server timings by stage, active drivers, peak updates per second, contention and provider costs. Validate foreground, screen lock, offline recovery and account change on Android and iOS. Test with two consenting accounts in an approved cohort. Include low-end devices, accessibility, Tamil labels and poor networks.
2. Isolate location ingestion when measurements warrant it. Keep one short-lived rounded fix per session with monotonic sequence, sample time and expiry. Partition by region and geographic cell, checking neighbors. Invalidate on block, revocation or cancellation. Cache only candidate IDs. Reauthorize before disclosure. Size writes as online drivers divided by seconds per update. At 100,000 drivers and five seconds this is 20,000 writes/s, a planning example only.
3. Introduce dispatch in shadow mode. Compare eligibility and pickup ETA with existing results on synthetic traffic. Reject any unauthorized candidate. Use short offer deadlines, deduplicate by request and driver, bound fan-out and revalidate seats atomically on acceptance. Reconnect by cursor with a fresh authorized snapshot on gaps. Keep polling available during rollout.
4. Add a transactional outbox for durable business events before splitting consumers. Require event ID, aggregate version, timestamp and schema version. Avoid coordinates, phone numbers and OTPs. Apply per-aggregate ordering, idempotent consumption, bounded retries, quarantine and replay drills. Compare old and new paths without sending duplicate external effects.
5. Select storage after benchmark and restore trials. Evaluate PostgreSQL with geographic indexing or distributed SQL only if observed contention or regional objectives require it. Backfill with checksums, mirror reads and reconcile authorized results. Keep a single write authority. Require a rollback window before schema contraction.
6. Progress through isolated Dev, Test and production deployments with explicit promotion approval. Use least-privilege workload identities, independent secrets, infrastructure review, dependency scans and staged releases. Rehearse regional failover, fencing stale writers and replaying revocations after restore. Review Indian privacy, transport, insurance and payment obligations with qualified owners before launch.

## Operations and acceptance

Proposed pilot objectives, subject to baseline review. Count eligible authenticated requests over 28 days, track throttling and conflicts separately, and include provider failures in customer-facing availability. Target 99.9% successful service responses, p95 under 500 ms for local discovery and under two seconds for booking confirmation. Measure end-to-end phone latency separately. Record distributions, sample counts and environment. Never infer nationwide capacity from local tests.

| Signal | Response and owner |
| --- | --- |
| Any unauthorized trip exposure or duplicate confirmed seat | Incident lead pauses affected flow immediately, preserves sanitized evidence and reconciles bookings before reopening. |
| Stale cleanup heartbeat | Platform owner checks scheduler registration and expiry removal. Keep sharing closed until multiple real ticks and a deletion are observed. |
| Sustained server errors or budget burn | On-call reviews query, matching and command spans. Reduce optional provider fan-out first. Keep cancellation and safety actions available. |
| Delayed notifications | Check subscription expiry, provider response and lease backlog. Refresh from board. Never repeat a booking to force a notification. |
| Payment mismatch | Freeze affected settlement, reconcile signed gateway status and review before any refund or payout. |

Assign named on-call coverage, verify alert delivery, define recovery time and data-loss limits, and measure restoration before public traffic. Review SMS, maps, database operations, compute, egress and device battery per completed ride. No paid expansion without explicit budget approval.

## Release and reversal

Run Node 24 with npm run verify and the browser jobs in the Dev workflow. Require comparison against the pinned parent and explicit review of privacy and contention failures. No migration or new secret is needed here. To reverse, redeploy the preceding verified Dev revision without resetting D1. Inspect pending signals, receipt replay and membership revocations. Keep Test and production unchanged.

## Dev implementation update · live trips, indexed dispatch and operational events

The client requests a bounded binary stream over an authenticated POST for the selected or next trip. Each check verifies participant identity, current mobile verification, community approval and membership. The D1 index in migration 0011 stores the active subset in the same transaction as each write. This avoids a separate cache invalidation protocol. Personalized board responses and GPS remain uncached.

A zero byte is a pulse. One ends the stream and requests a fresh authorized view. A revoked or removed record and a changed revision cause the same refresh. At most 13 checks run per stream, spaced 1.4 seconds apart. Hidden tabs cancel the stream. Full reads continue every six seconds on an open trip. The Explore shortcut can skip two reads while pulses arrive, with a full read by the third interval. Older clients retain the four-check long poll. A proxy that buffers responses loses the latency benefit. Verify this on the host before making latency claims.

For a nearby request, the database selects a conservative latitude band in the requested community, accounts for longitude wrap and poles, and retains participant and reservation records. The exact distance, consent, driver eligibility, time, blocking and seat checks remain authoritative. The index contains only user-supplied public stop pins. A new index does not authorize passive collection of driver coordinates.

Hosted duplicate joins first look up the account-bound receipt. A hit rechecks the intent digest and reads a fresh authorized view. A miss proceeds through the guarded snapshot and commit. The performance suite's bulk post replay is a different path and cannot measure the speedup of a duplicate join.

Migration 0010 adds transactional operational events for pending and changed reservations and sandbox settlement transitions. The one-minute consumer and selected foreground completions lease batches of at most 50. Counters and acknowledgements commit in one guarded database batch. Five unsuccessful claims put an item into quarantine after the final lease expires. The scheduled job retains quarantined rows for seven days and daily totals for roughly 30 days. A stopped scheduler can delay retention and alert processing. The trip sharing heartbeat is written only by scheduled cleanup.

The scheduled review reports delayed events, quarantined work, expired notification hints and suspicious or stale sandbox settlement state. These signals require operator review. They never authorize a payment, identify a person or certify an emergency response. The [Google Cloud package](cloud/google/README.md) is a separate deployment target. No Google infrastructure or billing is enabled by this change.

## Booking continuity and expiry fallback

The Explore summary uses only the existing participant projection. The client derives a trip ID, public stop labels, state and timing from the active community. It stores no extra location or booking information. An open sheet takes precedence over the home watch. Only one trip is watched at a time. A response only invalidates the current projection. Account, community, navigation and connectivity changes must not redirect actions to another booking.

A verified map capability check reads the scheduler heartbeat. When stale, a separate foreground expiry operation competes for a single one-minute D1 receipt. It deletes only expired fixes, push subscriptions and temporary trust grants of known types. Renewed records are evaluated at deletion. The receipt contains no account identity or coordinates. A failure can delay this fallback until a subsequent request. Only the scheduled Worker can advance trip_cleanup. Without traffic the fallback has no execution guarantee. Hosting support and evidence of regular independent sweeps remain necessary.
