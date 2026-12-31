# Private hosted reliability checks

Run `node tests/hosted-qa/local.mjs` on Node 24 with installed project dependencies. The suite provisions a disposable Miniflare database and is also part of `npm run verify`.

## Isolation

The dashboard belongs to a dedicated owner-only QA site. Never add the QA endpoint or fixture data to the customer deployment. Use a separate empty database bound only as QA_DB, no application DB binding, no connected services, no real notification settings and no SMS or payment credentials. The fixture runner fails closed if the app DB is supplied. The booking code sees synthetic principals after the authentication boundary. The service transport is intercepted before any external request. This exercises match selection and notification intent without proving device delivery or OTP login.

The private site uses a separate copy of the application build and migrations. Replace its customer pages with site/layout.tsx, site/page.jsx and site/qa.css at the app root. Remove the customer API route files and use site/route.js only as app/api/check/route.js. Keep the board dependencies and tests/hosted-qa/checks.mjs at their original relative paths. Use QA_DB for the worker's scheduled binding and deployment manifest. Retain the separate site identity outside this repository.

## Evidence

The fixed suite runs in order, keeps its result across reloads and refuses to reseed a nonempty database. Results are historical. Reproduce from scratch on a new isolated database. There is no destructive reset endpoint. Fixture rides use the day two days after seeding. A later load run may stop when the rides expire.

The bounded search check sends 13 waves of four HTTP requests with ten seconds between waves. It checks that each account sees exactly the expected public match without private stop details. Browser latency includes transport and the host. Compare worker timings for the same request window. Treat this as a small concurrency check. It cannot establish production traffic capacity.

The scheduled cleanup field reads the independent worker heartbeat. No browser action in this suite advances it.

## Phase 01

In the isolated site only, copy site/maintenance-worker.ts.txt to worker/index.ts and retain maintenance.mjs beside checks.mjs. Run node tests/hosted-qa/worker.mjs against the QA build. Use the service procedure from OPERATIONS.md with X-QA-Fixtures set to seed once, then read. Without this header the worker runs maintenance. Compare counts before and after and repeat after the retry timestamp. The first fixture send simulates 503. No external provider is contacted. Never run the QA handler on Dev. The seven count pairs follow the order in maintenance.mjs.
