# Wayfolk payment sandbox

This integration is disabled by default. It handles synthetic development trips only. It has no live mode or payout rail. No real bank, tax, customer or identity data belongs in this exercise.

## Enable in an isolated development environment

1. Use a disposable development database with migrations through 0008. Keep the database separate from real accounts. Confirm the worker environment is dev using WAYFOLK_ENV.
2. Configure WAYFOLK_TEST_MEMBERS with the two comma-separated synthetic account IDs. Both must have verified sessions. Set WAYFOLK_TEST_KEY_ID and WAYFOLK_TEST_KEY_SECRET from the same Razorpay test account using the worker secret store. The server accepts only the test prefix. Set a separate random WAYFOLK_TEST_WEBHOOK_SECRET in the worker and test webhook settings. Never paste secret values in chat, source, logs or screenshots.
3. On an approved HTTPS development host, subscribe /api/payment-events to payment_link.paid, payment_link.cancelled, payment_link.expired and refund.processed. Verify delivery in the provider dashboard. Signed events prompt a fresh server lookup. Incoming payment amounts, redirects and browser results never establish payment.
4. Complete a nonzero synthetic trip. Each person opens My rides, the completed booking and Cost breakdown and support. Compare the amount before both agree. A request uses the passenger budget once. An offer multiplies the listed share by booked seats. Decline by leaving the amount unconfirmed. There is no automatic segment proration. Cancelled, missed and unboarded rides cannot start checkout.
5. Use passenger checkout and provider test instruments only. Exercise a failed attempt, a successful payment, event replay, driver refund and final reversal. Compare both receipts with the provider amount, currency, reference and final state. Record redacted outcomes. No real UPI or bank payout is established by this test.
6. Remove test secrets, disable the test webhook and destroy the disposable dataset after the exercise. Never restore a test snapshot into a live database.

## Reconcile and recover

Query the private development database with the following read-only statement. Amounts are in paise.

```sql
SELECT state, bookings, passenger_debit, driver_earnings, held, reversed,
       passenger_debit - driver_earnings - held AS difference, oldest_update
FROM test_settlement_summary;
```

Investigate any nonzero difference. Compare the provider export separately since internally balanced totals alone cannot establish settlement. Use test_settlement_event for transition history. No account or payment IDs are required in an incident report.

If checkout times out, refresh status to look up the existing reference. If a refund times out, check the original payment in the provider dashboard. Never repeat an ambiguous transfer. Investigate stalled checking or refunding rows, expired links, partial refunds, missing references and mismatches manually. Stop the exercise if a terminal result cannot be reconciled. A resolved support report does not change a payment.

## Remaining decisions

The sandbox assumes full post-trip contributions, no platform fee and full reversals initiated by the driver. Before any paid rollout, review operating areas, vehicle and driver eligibility, insurance, cost limits, commercial terms, tax treatment, onboarding and payout responsibilities, consent, records retention, cancellation disputes and escalation. Separately verify payouts and statement reconciliation with the selected provider. A test receipt is not a tax invoice or proof of a bank transfer.
