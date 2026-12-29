# Architecture verification · 29 December 2026

Node 24, synthetic accounts and local Miniflare D1. No live personal records, SMS, charges or remote location collection.

- 273 unit tests passed. The new cases cover independent background contexts, one-time fallback delivery, multibyte and oversized streams, source boundaries, session continuity and correlated spans.
- D1 checks passed for migration and rollback, community isolation, signed empty push, delayed delivery, stale lease invalidation, conflict handling, concurrent joins and approval, recovery, revocation, location expiry and simulated settlements.
- Load scenarios preserved expected visible results and final booking counts. Build and isolated restore passed.
- Local preview failed to start within the managed preview deadline twice. Check the remote workflow for browser and native verification. Local scheduled invocation and actual hosted scheduling are separate checks.

## Local D1 measurements

| Workload | Accounts | Starting rides | Attempts | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Burst read | 12 | 120 | 48 | 932 |
| Burst write | 12 | 120 | 24 | 1717 |
| Replay | 12 | 120 | 24 | 4216 |
| Search | 36 | 720 | 100 | 415 |
| Alert read | 36 | 720 | 100 | 304 |
| Burst read | 36 | 720 | 12 | 2525 |
| Burst write | 36 | 720 | 12 | 6494 |
| Replay | 36 | 720 | 12 | 3379 |

All listed attempts completed without conflicts. The larger scenario used 36 fixtures and a single mixed burst of 12 reads and 12 writes. The p95 of 12 samples is the maximum. Results include emulator and response decoding overhead. They establish neither a production SLO nor a before-and-after speedup. Profile full-board hydration, write contention and response projections before expanding traffic. Repeat on comparable hardware with multiple sustained windows.
