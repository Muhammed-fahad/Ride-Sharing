# Phase 05 · Booking lifecycle

1 January 2027 · Development evidence · Synthetic accounts only

The authoritative record is the server booking revision and the occupied intervals on the listing. A response awaiting approval holds no seat. The poster approves, including when a passenger posts a request. Only the driver marks arrival, only the passenger can verify boarding, and only the driver can finish a boarded trip. A pickup code is never a sign-in code.

## Reproduce

Run on Node 24 from the repository root. Use `npm run verify` for the project checks. Run `node tests/booking-orders.mjs` and `node tests/lifecycle-d1.mjs` for the focused evidence. The second test uses a temporary local database, disposable synthetic profiles and a controlled clock. It intentionally drops a successful response, retries with the same key, races two approvals and restarts the database runtime after boarding.

## Observations

The counts below are cumulative in-app notices for this booking. They exclude push, SMS and unrelated listing notices. The state columns come from separate authenticated projections. A closed booking has no live trip card. The two users retain the same closure outcome after dismissing updates. A completed seat is historical usage, never an invitation to board a departed ride.

| Event | Driver | Passenger | Seats recorded | Notices driver / passenger |
| --- | --- | --- | ---: | ---: |
| Approval after lost response | Confirmed | Confirmed | 1 | 1 / 1 |
| Arrival | At pickup | At pickup | 1 | 1 / 2 |
| Incorrect code | At pickup | At pickup | 1 | 1 / 2 |
| Boarding | In progress | In progress | 1 | 2 / 2 |
| Database runtime restarted | In progress | In progress | 1 | 2 / 2 |
| Finish and duplicate callback | Completed | Completed | 1 | 2 / 3 |
| Rating and private resolution | Completed | Completed | 1 | 2 / 3 |
| Driver cancels after arrival, either posting role | Closed | Closed | 0 | 2 / 3 |
| Passenger misses pickup | Pickup missed | Pickup missed | 0 | 1 / 3 |
| Driver misses pickup | Pickup missed | Pickup missed | 0 | 2 / 1 |
| Approval expires or driver declines | Closed | Closed | 0 | 2 / 1 |

Both posting orders for direct, intermediate, second weekly occurrence, return, nearby and detour bookings produced twelve confirmations across twelve isolated fixtures. Each pair saw one confirmed booking with one seat and one notice each. Nearby uses a synthetic location. Detour uses a supplied route result in this matrix. The D1 road test independently checks route recalculation. The matrix does not assess live traffic or GPS accuracy.

A losing approval cannot claim the last seat. The loser has no active booking. Overlapping travel fails while confirmed. A missed pickup releases the schedule for an explicit new request and separate approval. Searching alone creates no replacement. Closing a booking before boarding is available through the scheduled trip window. After boarding, use trip support. Closing an incorrect-completion report records a review outcome and does not rewrite the trip or transfer money.

## Remaining acceptance

- Verify on independently signed-in physical devices with a real connection change, app termination, expired login, revocation and reconnect. Repeat slow and out-of-order notifications. Compare actual delivery receipts separately from in-app updates.
- Exercise the hosted QA database separately with a private audience. Record alerts, timings and the authoritative outcome on the same revision. Do not use customer rides for write tests.
- Exercise emergency handling, incorrect completion, disputed facts, correction authority and appeals with staffed support. No emergency service was contacted. Phase 04 remains open.
- Recent closure history covers up to 30 new cancellation, expiry, conflict, withdrawal or decline receipts across the account. Existing deleted records cannot be reconstructed. Review retention and translated copy before release.
