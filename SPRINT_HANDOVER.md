# Engineering handover

Start with PROJECT_STATE.md. Check the current Dev head, latest private site source and live version independently. The architecture revision has no migration. Preserve the existing Worker bindings and all notification receipts.

1. Verify the Dev workflow on the exact revision. Check Chromium booking, ride planning, mobile sign-in and WebKit sign-in results, dependency audit and native builds individually.
2. In an approved isolated environment verify Worker lifetime extension with delayed delivery, monitor timing for query, matching and command stages, and inspect heartbeat freshness. Do not include location, phone or notification endpoints in logs.
3. Before splitting dispatch, compare proposed candidates against the existing eligibility decisions. Require zero unauthorized results across the five-group fixture and zero duplicate reservations during cancel, retry and last-seat races. Test provider timeouts and loss of connectivity.
4. Keep device, privacy, payment, operational and scale gates open until their own evidence is captured. See ARCHITECTURE.md for release reversal and the migration sequence.
