# Wayfolk development incident guide

## Background maintenance · 31 December 2026

The linked backup runs hourly. Check each status against the matching row. The independent hourly incident monitor checks for missing or stale native cleanup and separately for a missing backup or one older than 90 minutes during native outages. These checks cannot promise immediate incident response.

Keep the Site owner-only. Disable /internal/maintenance before widening access. The handler relies on private Sites dispatch. Obtain service access afresh via get_site only for this Site. Send an empty POST to /internal/maintenance with X-Wayfolk-Maintenance set to 1 and the platform service header, without redirects, browser headers or visitor identity. Never persist credentials. Require JSON and check trip_cleanup row 2 against completed. A duplicate response alone proves no success. A native response requires fresh row 1. Check queue age, retries and deferred delivery separately. Stop on access changes.

A gap of 150 seconds on row 1 blocks tracking. Investigate cleanup failures, gap logs and wayfolk.delivery deferrals. A slower fallback cannot guarantee retries inside the five-minute notification lifetime. If native scheduling remains unavailable, consider a dedicated minute timer invoking only a narrowly authenticated route. Require approval for infrastructure, cost, service identity, region and retention first. Keep D1 in place, avoid exporting records, require independent 150-second monitoring, and rollback by disabling the timer and revoking its service access. The private fallback changes no hosting provider or database. Roll back the worker to the previous private version and pause the fallback if needed.

## Isolated hosted QA · 31 December 2026

Review the isolated dashboard and compare the scheduled cleanup field with independent hosted records. A passed ride suite cannot override a missing heartbeat. Compare browser response time against worker wall time before tuning queries. The one-time suite persists its result and the bounded search test runs against time-limited fixtures.

## Recovery during scheduler outages · 31 December 2026

Use WAYFOLK_PROJECTED_BURST=1 node tests/scale.mjs for a local burst through serveBoard and WAYFOLK_SOAK_MINUTES=3 node tests/scale.mjs for sustained search and activity checks. Avoid overlapping runs for latency comparisons. During a scheduler outage, verified board requests can flush eligible pending notifications. Foreground cleanup never enables tracking. Investigate a missing heartbeat through the hosting provider.

## Closed-app alert diagnostics · 31 December 2026

On reopening within ten minutes, My rides can show the delayed test result. If accepted but unseen, check the site's notification permission and the phone's notification settings. If no result was recorded after a minute, compare with an immediate test. One active device per account. No endpoint or personal details are shown.

## API response checks and delayed alert testing · 31 December 2026

In My rides enable alerts on the intended device. Select Test after closing and close the app as soon as the prompt appears. Check the notification centre after 30 seconds. Allow a minute between tests. The server waits 15 seconds and rechecks the active endpoint and verification before sending. A scheduled response confirms only that the test was queued. Enabling a different device replaces the first one.

## Typed board operations and active alert recovery · 31 December 2026

Run WAYFOLK_SOAK_MINUTES=2 node tests/scale.mjs on Node 24 to exercise extended local traffic. The duration accepts 1 to 30 whole minutes. Each round issues 36 searches and 36 activity checks across rotating accounts, with a minimum eight seconds between round starts. Compare successful counts, p50 and p95 separately. An activity check reads event IDs and does not measure push delivery. Record hosted user journey timings independently.

For delayed alerts, inspect scheduler health and watch for deferred job warnings. Active clients can now retry delivery via their normal authorized match refresh. The recovery lease lasts 15 seconds. Existing device retries use a separate lease. A successful retry during an active session says nothing about the host timer. Keep location sharing gated by the independent cleanup heartbeat.

## Booking and match delivery refactor · 30 December 2026

Over a 28-day pilot window, at least 99% of committed match jobs should finish evaluation within 60 seconds. Count expired or lost jobs as failures. Count evaluation separately from push acceptance and phone display. This target needs hosted instrumentation before it can be reported. Continue using the existing discovery and booking objectives.

To diagnose delays, count live and expired receipt/match- rows without selecting identifiers or payloads. For live jobs, age in milliseconds is 300000 plus the current timestamp minus the expiry. Investigate oldest age above 60 seconds and any expiry. Check the cleanup heartbeat, board contention and generic deferred warnings, then device leases. Avoid replaying the ride command. A successful local scheduler drill does not establish hosted scheduler health.

This guide describes local drills. No paging service, staffing commitment or customer SLA is implied. Before a pilot, assign a primary and backup responder, agree on service objectives and run a witnessed handover and recovery exercise.

## Observe

Run npm run monitor:dev with the authorized sanitized event stream on standard input in a private interactive terminal. Keep the generated local password private. The dashboard is local. It cannot notify anyone on its own. Check collector health and trace completeness before drawing conclusions. Avoid account identifiers, phone numbers, routes, payment references, locations, raw bodies and secrets in tickets or exports.

Use the existing dashboard thresholds as investigation prompts. At 100 or more requests per endpoint the dashboard flags server errors at 1%, conflicts at 10%, board p95 above 1.5 seconds and other measured endpoint p95 above 5 seconds. Tracker and payment notification server errors require review even at low traffic. A clean window with missing events cannot prove availability. Client errors require device reproduction.

## Respond

1. Record the time window, affected capability, revision and aggregate counts. Check a synthetic account in the same environment. If membership boundaries fail, stop expansion and isolate access immediately. Never widen access to improve matching.
2. For missing alerts, check pending bookings and compare activity IDs with the authorized account view. Check device authorization and expiry. Do not send personal trip text in notifications.
3. For a tracker failure, treat stale fixes as unavailable. Verify withdrawal, revocation and scheduled cleanup with synthetic data. Escalate any position visible after revocation as a privacy incident.
4. For failed payment callbacks, compare provider status with the test ledger using PAYMENT_SANDBOX.md. Keep uncertain refunds on hold. An HTTP failure does not prove a write failed. Reuse the original booking request key when checking an ambiguous booking.
5. Freeze promotions during investigation. Reproduce the last good revision and candidate against isolated copies. If the candidate fails, restore the previous application revision in the isolated environment and verify schema compatibility. Production changes require separate authorization. No force pushes or destructive schema downgrade.
6. Confirm recovery with two isolated accounts, the original failing action, cross-account denials and a fresh telemetry window. Document impact, detection delay, restoration time, data loss, unresolved risks and follow-up owner.

## Recovery and operating costs

Run node tests/restore-drill.mjs to exercise SQLite backup, isolated restore, removal of transient access and sandbox checkouts, and transaction rollback. Run node tests/scheduled-drill.mjs after the build for expiry checks. Real recovery also requires protected backup storage, an independent deletion record to reconcile restored accounts, credential rotation, validation of provider references and measured recovery time and data loss. Neither local test authorizes restoration into a live environment.

For capacity planning record active accounts, per-route request volume, D1 rows read and written, retained bytes, map requests, messaging attempts and gateway calls per completed trip. Obtain provider rates and budget approval before estimating launch cost. Do not infer cloud capacity from local handler timings.

## Cleanup and recovery verification

Before updating private Dev, verify the pinned build, protected recovery point and migration order. Run node tests/upgrade-d1.mjs against disposable data. It checks journal coverage, legacy records, default-off route consent and rollback of a failed D1 batch. Hosted migrations may commit separately. On failure freeze writes, inspect the applied journal and restore compatible code. Never replay applied SQL or blindly drop new tables.

Feed sanitized wayfolk.cleanup events into the operator stream. A failed sweep is critical. A missing success or 150 seconds of silence requires investigation even if HTTP remains healthy. The dashboard measures reception time only. Inspect the actual trip_cleanup row for id 1 twice across distinct minute boundaries and confirm increasing, nonfuture completed values less than 150 seconds old. Confirm an expired synthetic fix disappears and a current one survives. Keep sharing off until the scheduler and revocation checks pass. A manual invocation cannot establish recurring coverage.

Before beta assign primary and backup responders, route a synthetic failure through the real paging channel and record acknowledgement, escalation, recovery time and data loss against approved targets. Verify retained deletion requests on an isolated restore. Store evidence privately without locations or account identifiers.

## Native timer evidence and recovery · 2 January 2027

Use `node scripts/heartbeat-review.mjs < events.ndjson` with only sanitized wayfolk.cleanup, wayfolk.fallback and wayfolk.delivery JSON lines from a single deployment, oldest first. Exclude request data and credentials. The offline check requires 24 hours of strictly increasing native completion times and minute slots, gaps below 150 seconds and a fresh final sample. Missing timestamps, failed sweeps, delivery deferrals or malformed evidence block the check. Preserve the original incident record and start a fresh observation window after recovery. Backup events cannot extend coverage.

The worker reports aggregate expired fix and message counts. Compare them with independent before and after counts on isolated synthetic fixtures. Confirm native row 1 advances with all clients closed, and separately rehearse an outage, recovery and delivery retries. A passing file does not establish deployment identity, prove a timer exists or authorize sharing. Use the previous compatible worker for rollback with tracking disabled. On an isolated restore clear stale maintenance leases, pending match work, transient search counters and both heartbeat rows before observing fresh ticks. Preserve booking receipts and reconcile deletion evidence before reopening.
