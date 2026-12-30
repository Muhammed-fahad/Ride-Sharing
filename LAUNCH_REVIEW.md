# Wayfolk rollout review

**Current decision is hold.** No pilot results, budget or expansion approvals have been supplied. This is an offline review tool. It cannot invite anyone, promote a build, charge a fee or open a region.

## Rollout sequence

1. **Closed pilot.** Follow BETA_REVIEW.md before enrollment. Ask a participating community manager to identify commute windows with willing, independently reviewed drivers. Confirm support coverage and test withdrawal before inviting passengers. Use the minimum cohort needed to check the two-sided journey. Collect feedback privately and let participants leave.
2. **Single community.** Require release sign-off for the candidate and inspect the closed pilot report. If approved, open only the reviewed group and time window. Check unmet seat demand by window privately. If matches are low, recruit eligible drivers for those hours before adding more riders. Inspect cancellations and missed pickups with both sides. Review low retention with voluntary feedback.
3. **Additional community.** Compare equal, consecutive windows for the existing group. Confirm a named support contact and independent membership process for the proposed partner. Obtain a separate expansion decision for each new group. Never pool unrelated groups to hide a failing cohort.

Pause invitations and follow OPERATIONS.md after a safety, privacy, duplicate booking or payment incident. Revoke unused invitations in Directory → My groups. A replacement invalidates the previous code. Revocation cannot remove existing members or cancel applications already submitted. Community invites are for one adult applicant and require independent review. No contact upload, automatic outreach, referral payment or implied partner endorsement is involved.

## Private reporting

Run one report per approved scope and window. Store counts and evidence privately outside the repository. Agree on targets before examining the results. Do not publish small cohort results or include names, emails, location traces, invite codes or account identifiers. The tool does not collect live telemetry. A reviewer must reconcile counts against authorized records, verify consent and check evidence references.

Run from the reviewed checkout with the full candidate GitHub revision and a private JSON file.

```sh
npm run --silent review:launch -- "$CANDIDATE_SHA" < "$PRIVATE_SUMMARY"
```

Use exactly four top-level keys. The stage is the current scope, one of closedPilot, singleCommunity or additionalCommunity. The pilot object is the complete release input from BETA_REVIEW.md. The remaining two objects are measures and limits. See tests/launch-review.test.mjs for a synthetic format example. Its thresholds are illustrative only.

| Measures | Counting rule |
|---|---|
| drivers, riders | Unique active participants per role. A participant can have both roles. |
| seatsOffered, seatsRequested, seatsMatched | Count available seat units once per departure, distinct requested seats and confirmed matched seats on the same basis. Exclude retries. Do not count the same through-seat again at an intermediate stop. |
| priorDrivers, repeatDrivers, priorRiders, repeatRiders | Compare the previous equal window to this one. Count returning participants in the same role. Missing prior cohorts block a retention decision. |
| referrals, activations | Unique referred applicants and those who first participated in the window. Exclude replaced invites, duplicates and self-referrals. |
| partners, activePartners | Approved organizations and those with at least one completed trip. |
| supportCases, overdueCases, openSafety | Cases in scope including unresolved carryover, outstanding cases past the agreed response window and unresolved safety incidents. |
| satisfied | Unique satisfied respondents among pilot feedback respondents. Use one pre-agreed question and cutoff. |
| revenuePaise, costPaise, acquisitionPaise, newParticipants | Platform revenue net of reversals, attributable costs including acquisition, acquisition spend alone and first-time active participants. Exclude rider-to-driver contributions and sandbox payments. Use integer paise and count costs once. |

Limits are nonnegative integers. Set minCompleted above zero. Provide minMatchPct, maxCancellationPct, minSatisfactionPct, minDriverRetentionPct and minRiderRetentionPct from 0 through 100. Set maxLossPerTripPaise to the approved loss budget per completed booking. Use zero if no loss is permitted.

A match rate uses requested seats. Utilization uses offered seats. Cancellations use confirmed bookings. Retention uses the preceding cohort. Financial results use completed bookings. A null result means there was no denominator. Review customer acquisition cost, referral conversion and partner participation separately before funding outreach.

Exit 2 means invalid input. Exit 1 means a hold. Exit 0 means ready for human review only. The tool cannot authenticate approval records, confirm a geography, prove consent or assess reporting bias. Require an explicit decision and a rollback owner before each expansion.
